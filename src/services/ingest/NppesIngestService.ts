import fs from 'fs';
import { parse } from 'csv-parse';
import { AnyBulkWriteOperation } from 'mongoose';
import { env } from '../../config/env';
import {
  BusinessStatus,
  NppesEntityType,
  Registry,
  Source,
  TeamRole,
} from '../../config/constants';
import { BaseService } from '../../core/BaseService';
import { slugify } from '../../core/slug';
import { Business, IBusiness, ICredential } from '../../models/Business.model';
import { ProvenanceValidator } from '../provenance/ProvenanceValidator';
import { TaxonomyResolver } from '../taxonomy/TaxonomyResolver';

/** Default number of upserts per bulkWrite batch. */
const DEFAULT_BATCH_SIZE = 1000;

type NppesRow = Record<string, string>;

export interface IngestOptions {
  /** Keep only these verticals (slugs). Empty/undefined = ingest every vertical. */
  verticals?: string[];
  /**
   * Ingest only these NPIs, then stop streaming once all are found. Used for
   * saving / re-testing specific providers without a full national scan. A single
   * pass handles any number of NPIs (no per-NPI re-read of the file).
   */
  npis?: string[];
  batchSize?: number;
}

export interface IngestCounts {
  scanned: number;
  matched: number;
  upserted: number;
  failed: number;
}

/**
 * FR-100 — ingests the NPPES bulk file (all US healthcare providers).
 *
 * Streams the CSV (the monthly file is multi-GB, so rows are processed one at a
 * time and never buffered). Each record's primary taxonomy is resolved to a
 * `vertical` via the NUCC map (TaxonomyResolver) — nothing is hardcoded to a
 * single vertical. Upserts key on `(credentials.registry, credentials.value)` so
 * re-runs are idempotent (FR-102). All rows land as `unclaimed` (FR-106).
 *
 * An optional vertical allowlist lets a run stay narrow (e.g. dentists only)
 * without touching the mapping. Board-level licence verification (FR-103) and
 * multi-NPI team aggregation remain out of scope; the self-reported NPPES licence
 * number/state is stored but labelled unverified.
 */
export class NppesIngestService extends BaseService {
  private readonly _filePath: string;
  private readonly _verticals: Set<string> | null;
  private readonly _npis: Set<string> | null;
  private readonly _batchSize: number;

  // NPPES exposes up to 15 taxonomy slots per record (code + primary switch + licence).
  private static readonly _TAXONOMY_SLOTS = Array.from({ length: 15 }, (_, i) => i + 1);

  constructor(filePath: string = env.nppesFile, options: IngestOptions = {}) {
    super('NppesIngestService');
    this._filePath = filePath;
    this._verticals = options.verticals?.length ? new Set(options.verticals) : null;
    const npis = options.npis?.map((n) => n.trim()).filter(Boolean);
    this._npis = npis?.length ? new Set(npis) : null;
    this._batchSize = Math.max(1, options.batchSize || DEFAULT_BATCH_SIZE);
  }

  /**
   * Runs the full ingest and returns counts.
   *
   * Rows are streamed and upserts are flushed in batches via `bulkWrite`, so a
   * ~200k-row national file is a few hundred round-trips instead of 200k. Memory
   * stays flat: only one batch is held at a time.
   */
  public async run(): Promise<IngestCounts> {
    return this._guard('run', async () => {
      if (!fs.existsSync(this._filePath)) {
        throw new Error(`NPPES file not found: ${this._filePath}`);
      }
      this.logger.info(
        'run',
        `Streaming NPPES file: ${this._filePath} (batch=${this._batchSize}${this._npis ? `, npis=${[...this._npis].join(',')}` : ''})`,
      );

      const counts: IngestCounts = { scanned: 0, matched: 0, upserted: 0, failed: 0 };
      const parser = fs
        .createReadStream(this._filePath)
        .pipe(parse({ columns: true, skip_empty_lines: true, trim: true, relax_column_count: true }));

      // NPI mode: track which requested NPIs are still unseen so we can stop the
      // stream the moment the last one is handled (unique NPIs, so one row each).
      const remaining = this._npis ? new Set(this._npis) : null;

      let batch: AnyBulkWriteOperation<IBusiness>[] = [];
      for await (const row of parser as AsyncIterable<NppesRow>) {
        // NPI mode: skip every row that isn't one of the requested NPIs so we
        // never build/upsert unrelated records.
        const npi = (row['NPI'] || '').trim();
        if (remaining && !remaining.has(npi)) continue;
        if (remaining) remaining.delete(npi); // this NPI is now accounted for.
        counts.scanned += 1;

        let op: AnyBulkWriteOperation<IBusiness> | null;
        try {
          op = this._buildUpsertOp(row);
        } catch (err) {
          counts.failed += 1;
          this.logger.error('run', `Skipped NPI ${npi}: ${(err as Error).message}`);
          if (remaining && remaining.size === 0) break; // all requested NPIs seen.
          continue;
        }
        if (!op) {
          // Filtered out by the vertical allowlist.
          this.logger.warn('run', `NPI ${npi} skipped: not in the requested vertical(s).`);
          if (remaining && remaining.size === 0) break;
          continue;
        }
        counts.matched += 1;
        batch.push(op);

        // NPI mode: once every requested NPI is handled, flush and stop streaming.
        if (remaining && remaining.size === 0) {
          await this._flush(batch, counts);
          batch = [];
          break;
        }

        if (batch.length >= this._batchSize) {
          await this._flush(batch, counts);
          batch = [];
          this.logger.info(
            'run',
            `Progress: scanned=${counts.scanned} matched=${counts.matched} upserted=${counts.upserted}`,
          );
        }
      }
      if (batch.length) await this._flush(batch, counts);

      this.logger.info(
        'run',
        `Done. scanned=${counts.scanned} matched=${counts.matched} upserted=${counts.upserted} failed=${counts.failed}`,
      );
      return counts;
    });
  }

  // Executes one bulkWrite batch, folding results into counts. Unordered so one
  // bad row never aborts the rest of the batch. Duplicate-slug failures (two
  // different NPIs resolving to the same city+name slug) are retried with a
  // numeric suffix so both get a unique, NPI-free URL.
  private async _flush(batch: AnyBulkWriteOperation<IBusiness>[], counts: IngestCounts): Promise<void> {
    try {
      const res = await Business.bulkWrite(batch, { ordered: false });
      counts.upserted += (res.upsertedCount || 0) + (res.matchedCount || 0);
    } catch (err) {
      const e = err as {
        result?: { upsertedCount?: number; matchedCount?: number };
        writeErrors?: Array<{ index: number; code: number; errmsg?: string }>;
      };
      const ok = e.result ? (e.result.upsertedCount || 0) + (e.result.matchedCount || 0) : 0;
      counts.upserted += ok;

      const writeErrors = e.writeErrors || [];
      for (const we of writeErrors) {
        if (we.code === 11000 && /slug/.test(we.errmsg || '')) {
          // Slug collision — resolve by appending -2, -3, … until unique.
          if (await this._insertWithSuffix(batch[we.index])) counts.upserted += 1;
          else counts.failed += 1;
        } else {
          counts.failed += 1;
          this.logger.error('_flush', `Write error (code ${we.code}): ${we.errmsg}`);
        }
      }
      // Account for any failures the driver didn't itemise.
      const unaccounted = batch.length - ok - writeErrors.length;
      if (unaccounted > 0) {
        counts.failed += unaccounted;
        this.logger.error('_flush', `${unaccounted} unaccounted failure(s): ${(err as Error).message}`);
      }
    }
  }

  // Retries a single upsert with an incrementing slug suffix until it inserts.
  private async _insertWithSuffix(op: AnyBulkWriteOperation<IBusiness>): Promise<boolean> {
    const one = (op as { updateOne?: { filter: Record<string, unknown>; update: Record<string, any> } }).updateOne;
    if (!one) return false;
    const base = one.update.$setOnInsert?.slug as string;

    for (let i = 2; i <= 100; i += 1) {
      one.update.$setOnInsert.slug = `${base}-${i}`;
      try {
        await Business.updateOne(one.filter, one.update, { upsert: true });
        return true;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) {
          this.logger.error('_insertWithSuffix', `Failed for ${base}: ${(err as Error).message}`);
          return false;
        }
        // else: this suffix is taken too — try the next.
      }
    }
    this.logger.warn('_insertWithSuffix', `Exhausted suffixes for slug base "${base}"`);
    return false;
  }

  /**
   * Builds one idempotent upsert op keyed on the NPPES credential. Returns null
   * when the resolved vertical is excluded by the allowlist.
   */
  private _buildUpsertOp(row: NppesRow): AnyBulkWriteOperation<IBusiness> | null {
    const npi = (row['NPI'] || '').trim();
    if (!npi) throw new Error('Row missing NPI');

    // Resolve vertical + services from the provider's taxonomies (NUCC map).
    const resolved = TaxonomyResolver.resolveProvider(this._collectTaxonomies(row));
    if (this._verticals && !this._verticals.has(resolved.vertical)) return null;

    const isIndividual = (row['Entity Type Code'] || '').trim() === NppesEntityType.Individual;
    const name = this._resolveName(row, isIndividual);

    // Credentials: the NPI plus any self-reported state licences carried in NPPES.
    const credentials = [this._buildNpiCredential(npi, row), ...this._buildLicenseCredentials(row)];
    const team = isIndividual ? [this._buildTeamMember(name, row, credentials)] : [];

    // CR-2: bulkWrite bypasses the model's pre('validate') hook, so provenance is
    // enforced explicitly here — an unattributed fact never reaches the batch.
    const violations = ProvenanceValidator.findViolations({ credentials, team });
    if (violations.length) throw new Error(`Missing provenance: ${violations.join(', ')}`);

    const set: Record<string, unknown> = {
      vertical: resolved.vertical,
      'entity.name': name,
      'entity.legal_name': (row['Provider Organization Name (Legal Business Name)'] || '').trim() || name,
      'entity.kind': isIndividual ? 'individual' : 'practice',
      location: this._buildLocation(row),
      'contact.phone': (row['Provider Business Practice Location Address Telephone Number'] || '').trim(),
      credentials,
      team,
      services: resolved.services,
      'attributes.provider_group': resolved.grouping,
      'attributes.primary_taxonomy': resolved.primaryCode,
    };

    return {
      updateOne: {
        // $elemMatch: registry + value must be the SAME credential element, so an
        // NPI can never false-match another provider's licence value (FR-102).
        filter: { credentials: { $elemMatch: { registry: Registry.Nppes, value: npi } } },
        update: {
          $set: set,
          $setOnInsert: {
            slug: this._buildSlug(name, row),
            status: BusinessStatus.Unclaimed,
          },
        },
        upsert: true,
      },
    };
  }

  // Reads the up-to-15 taxonomy slots, flagging the primary one.
  private _collectTaxonomies(row: NppesRow): Array<{ code: string; primary: boolean }> {
    return NppesIngestService._TAXONOMY_SLOTS.map((n) => ({
      code: (row[`Healthcare Provider Taxonomy Code_${n}`] || '').trim(),
      primary: (row[`Healthcare Provider Primary Taxonomy Switch_${n}`] || '').trim().toUpperCase() === 'Y',
    })).filter((t) => t.code);
  }

  // Self-reported state licences from NPPES (number + state), deduped. Not yet
  // board-verified — status "self_reported" until FR-103 enrichment runs.
  private _buildLicenseCredentials(row: NppesRow): ICredential[] {
    const creds: ICredential[] = [];
    const seen = new Set<string>();
    for (const n of NppesIngestService._TAXONOMY_SLOTS) {
      const value = (row[`Provider License Number_${n}`] || '').trim();
      if (!value) continue;
      const state = (row[`Provider License Number State Code_${n}`] || '').trim();
      const key = `${state}:${value}`;
      if (seen.has(key)) continue;
      seen.add(key);
      creds.push({
        registry: Registry.StateLicense,
        kind: 'license',
        value,
        jurisdiction: state || undefined,
        status: 'self_reported',
        disciplinary: [],
        source: Source.Nppes,
        source_url: `https://npiregistry.cms.hhs.gov/provider-view/${row['NPI']}`,
      });
    }
    return creds;
  }

  // Individual → "First Last"; organization → legal business name.
  private _resolveName(row: NppesRow, isIndividual: boolean): string {
    if (isIndividual) {
      const first = (row['Provider First Name'] || '').trim();
      const last = (row['Provider Last Name (Legal Name)'] || '').trim();
      const full = [first, last].filter(Boolean).join(' ');
      return full || (row['Provider Organization Name (Legal Business Name)'] || '').trim() || 'Unknown provider';
    }
    return (
      (row['Provider Organization Name (Legal Business Name)'] || '').trim() ||
      [row['Provider First Name'], row['Provider Last Name (Legal Name)']].filter(Boolean).join(' ') ||
      'Unknown practice'
    );
  }

  // Builds the NPPES credential with provenance (CR-2).
  private _buildNpiCredential(npi: string, row: NppesRow): ICredential {
    return {
      registry: Registry.Nppes,
      kind: 'npi',
      value: npi,
      status: 'active',
      issued: this._parseDate(row['Provider Enumeration Date']),
      disciplinary: [],
      verified_at: new Date(),
      source: Source.Nppes,
      source_url: `https://npiregistry.cms.hhs.gov/provider-view/${npi}`,
    };
  }

  // Seeds the single practising doctor for an individual-type record.
  private _buildTeamMember(name: string, row: NppesRow, credentials: ICredential[]) {
    return {
      name,
      title: (row['Provider Credential Text'] || '').trim() || undefined,
      role: TeamRole.Owner,
      credentials,
      source: Source.Nppes,
      verified_at: new Date(),
    };
  }

  private _buildLocation(row: NppesRow) {
    const city = (row['Provider Business Practice Location Address City Name'] || '').trim();
    const region = (row['Provider Business Practice Location Address State Name'] || '').trim();
    return {
      address_line: (row['Provider First Line Business Practice Location Address'] || '').trim(),
      locality: city,
      region,
      postal_code: (row['Provider Business Practice Location Address Postal Code'] || '').trim(),
      country: (row['Provider Business Practice Location Address Country Code (If outside U.S.)'] || 'US').trim(),
      city_slug: slugify(city),
      area_slug: slugify(region),
    };
  }

  // Keyword-rich, NPI-free slug: city + name (e.g. "new-york-jane-doe"). Collisions
  // are resolved at write time with a -2/-3 suffix (see _insertWithSuffix), so the
  // URL stays clean and SEO-friendly. Claimed owners can later override it.
  private _buildSlug(name: string, row: NppesRow): string {
    const city = row['Provider Business Practice Location Address City Name'] || '';
    return [slugify(city), slugify(name)].filter(Boolean).join('-') || 'provider';
  }

  // NPPES dates are MM/DD/YYYY.
  private _parseDate(raw?: string): Date | undefined {
    if (!raw) return undefined;
    const parsed = new Date(raw.trim());
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
}
