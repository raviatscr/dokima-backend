import fs from 'fs';
import { parse } from 'csv-parse';
import { AnyBulkWriteOperation } from 'mongoose';
import { BusinessStatus, Registry, Source } from '../../config/constants';
import { BaseService } from '../../core/BaseService';
import { Business, IBusiness } from '../../models/Business.model';

/** Default number of updates per bulkWrite batch. */
const DEFAULT_BATCH_SIZE = 1000;

export interface DeactivationCounts {
  scanned: number;
  matched: number;
  modified: number;
}

/**
 * Processes the NPPES deactivation report (NPI + deactivation date).
 *
 * A deactivated NPI must not display as active, so matching businesses are flipped
 * to `suspended` with the reason and date recorded. This never inserts — a
 * deactivation for an NPI we don't hold is simply ignored — and never touches the
 * `verified` gate logic. Complements the monthly/weekly upsert ingest to keep the
 * store current (CR-4 adjacent).
 *
 * The report is a two-column CSV (`NPI`, `NPPES Deactivation Date`), with or
 * without a header row; both are handled.
 */
export class DeactivationService extends BaseService {
  private readonly _filePath: string;
  private readonly _batchSize: number;

  constructor(filePath: string, batchSize: number = DEFAULT_BATCH_SIZE) {
    super('DeactivationService');
    this._filePath = filePath;
    this._batchSize = Math.max(1, batchSize);
  }

  /** Streams the report and suspends matching businesses. */
  public async run(): Promise<DeactivationCounts> {
    return this._guard('run', async () => {
      if (!fs.existsSync(this._filePath)) {
        throw new Error(`Deactivation file not found: ${this._filePath}`);
      }
      this.logger.info('run', `Streaming deactivation report: ${this._filePath}`);

      const counts: DeactivationCounts = { scanned: 0, matched: 0, modified: 0 };
      const parser = fs
        .createReadStream(this._filePath)
        .pipe(parse({ skip_empty_lines: true, trim: true, relax_column_count: true }));

      let batch: AnyBulkWriteOperation<IBusiness>[] = [];
      for await (const record of parser as AsyncIterable<string[]>) {
        const npi = (record[0] || '').replace(/"/g, '').trim();
        if (!npi || npi.toUpperCase() === 'NPI' || !/^\d{10}$/.test(npi)) continue; // header/blank
        counts.scanned += 1;

        batch.push(this._buildOp(npi, this._parseDate(record[1])));
        if (batch.length >= this._batchSize) {
          await this._flush(batch, counts);
          batch = [];
        }
      }
      if (batch.length) await this._flush(batch, counts);

      this.logger.info(
        'run',
        `Done. scanned=${counts.scanned} matched=${counts.matched} modified=${counts.modified}`,
      );
      return counts;
    });
  }

  // Suspends the business holding this NPI. No upsert — unknown NPIs are skipped.
  private _buildOp(npi: string, deactivatedAt?: Date): AnyBulkWriteOperation<IBusiness> {
    return {
      updateOne: {
        filter: { credentials: { $elemMatch: { registry: Registry.Nppes, value: npi } } },
        update: {
          $set: {
            status: BusinessStatus.Suspended,
            'attributes.suspension_reason': 'nppes_deactivated',
            'attributes.deactivated_at': deactivatedAt || new Date(),
            'attributes.deactivation_source': Source.Nppes,
          },
        },
      },
    };
  }

  private async _flush(batch: AnyBulkWriteOperation<IBusiness>[], counts: DeactivationCounts): Promise<void> {
    const res = await Business.bulkWrite(batch, { ordered: false });
    counts.matched += res.matchedCount || 0;
    counts.modified += res.modifiedCount || 0;
  }

  // NPPES dates are MM/DD/YYYY.
  private _parseDate(raw?: string): Date | undefined {
    if (!raw) return undefined;
    const parsed = new Date(raw.replace(/"/g, '').trim());
    return Number.isNaN(parsed.getTime()) ? undefined : parsed;
  }
}
