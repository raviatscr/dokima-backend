import { AnyBulkWriteOperation } from 'mongoose';
import taxonomyMap from '../config/taxonomyMap.json';
import { env } from '../config/env';
import { Database } from '../core/Database';
import { Logger } from '../core/logger';
import { IVertical, Vertical } from '../models/Vertical.model';

const logger = Logger.for('SeedVerticals');

interface TaxonomyEntry {
  vertical: string;
  grouping: string;
  classification: string;
  specialization: string;
  service?: string;
}

/** Default trust weights until a vertical is individually tuned (§7.2). */
const DEFAULT_TRUST_WEIGHTS = { credentials: 0.3, interviews: 0.5, reviews: 0.2 };

/**
 * Curated overrides for launch verticals. Everything else is generated from the
 * NUCC map so a new vertical is genuinely "config, not code".
 */
const CURATED: Record<string, Partial<IVertical>> = {
  dentist: {
    attribute_schema: {
      $schema: 'http://json-schema.org/draft-07/schema#',
      type: 'object',
      properties: {
        accepts_new_patients: { type: 'boolean' },
        languages: { type: 'array', items: { type: 'string' } },
      },
      additionalProperties: true,
    },
    display: {
      credential_fields: [
        { label: 'NPI', path: 'credentials.nppes.value' },
        { label: 'State licence', path: 'credentials.state_license.value' },
      ],
      hero: 'clinical',
    },
  },
};

/**
 * Builds one vertical document per distinct classification in the NUCC map.
 * `service_vocabulary` is the set of that classification's specializations, so
 * the scraper's service matching works for every vertical out of the box.
 */
function buildVerticals(): IVertical[] {
  const map = taxonomyMap as Record<string, TaxonomyEntry>;
  const grouped = new Map<string, { label: string; grouping: string; services: Set<string> }>();

  for (const entry of Object.values(map)) {
    const g = grouped.get(entry.vertical) || {
      label: entry.classification || entry.vertical,
      grouping: entry.grouping,
      services: new Set<string>(),
    };
    if (entry.service) g.services.add(entry.service);
    grouped.set(entry.vertical, g);
  }

  return Array.from(grouped.entries()).map(([slug, g]) => ({
    _id: slug,
    label: g.label,
    entity_kind: 'practice',
    registries: ['nppes'],
    attribute_schema: {},
    service_vocabulary: Array.from(g.services).sort(),
    display: { credential_fields: [{ label: 'NPI', path: 'credentials.nppes.value' }] },
    trust_weights: { ...DEFAULT_TRUST_WEIGHTS },
    ...CURATED[slug],
  }));
}

/** Upserts every vertical document. Idempotent. */
async function seed(): Promise<void> {
  const database = new Database(env.mongoUri);
  await database.connect();

  try {
    const verticals = buildVerticals();
    const ops: AnyBulkWriteOperation<IVertical>[] = verticals.map((v) => ({
      updateOne: { filter: { _id: v._id }, update: { $set: v }, upsert: true },
    }));
    await Vertical.bulkWrite(ops);
    logger.info('seed', `Seeded ${verticals.length} verticals (incl. curated: ${Object.keys(CURATED).join(', ')})`);
  } finally {
    await database.disconnect();
  }
}

seed().catch((err) => {
  logger.error('seed', `Seed failed: ${(err as Error).message}`, err);
  process.exit(1);
});
