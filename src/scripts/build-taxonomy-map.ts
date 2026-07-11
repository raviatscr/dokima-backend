import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse/sync';
import { slugify } from '../core/slug';
import { Logger } from '../core/logger';

const logger = Logger.for('BuildTaxonomyMap');

/**
 * Generates the committed taxonomy → vertical map from the NUCC provider
 * taxonomy code set.
 *
 *   npm run build:taxonomy-map
 *
 * Model: `vertical` = slugified Classification (Dentist → "dentist"), the
 * Specialization becomes a service, and the Grouping is a coarse browse facet.
 * The output (`src/config/taxonomyMap.json`) is version-controlled so the
 * resolver never depends on a runtime file download.
 */
const NUCC_DIR = path.resolve('./data/nucc');
const OUT_FILE = path.resolve('./src/config/taxonomyMap.json');

interface NuccRow {
  Code: string;
  Grouping: string;
  Classification: string;
  Specialization: string;
}

export interface TaxonomyEntry {
  vertical: string;
  grouping: string;
  classification: string;
  specialization: string;
  service?: string; // slugified specialization
}

// Picks the newest nucc_taxonomy_*.csv in the data dir.
function findLatestCsv(): string {
  const files = fs
    .readdirSync(NUCC_DIR)
    .filter((f) => /^nucc_taxonomy_\d+\.csv$/i.test(f))
    .sort((a, b) => {
      const va = Number(a.match(/\d+/)?.[0] || 0);
      const vb = Number(b.match(/\d+/)?.[0] || 0);
      return va - vb;
    });
  if (!files.length) throw new Error(`No nucc_taxonomy_*.csv in ${NUCC_DIR}`);
  return path.join(NUCC_DIR, files[files.length - 1]);
}

function main(): void {
  const csvPath = findLatestCsv();
  logger.info('main', `Reading ${csvPath}`);

  const rows: NuccRow[] = parse(fs.readFileSync(csvPath), {
    columns: true,
    skip_empty_lines: true,
    trim: true,
    relax_quotes: true,
  });

  const map: Record<string, TaxonomyEntry> = {};
  for (const row of rows) {
    const code = (row.Code || '').trim();
    if (!code) continue;
    // vertical from Classification; fall back to Grouping, then "other".
    const vertical = slugify(row.Classification) || slugify(row.Grouping) || 'other';
    const specialization = (row.Specialization || '').trim();
    map[code] = {
      vertical,
      grouping: (row.Grouping || '').trim(),
      classification: (row.Classification || '').trim(),
      specialization,
      service: specialization ? slugify(specialization) : undefined,
    };
  }

  fs.writeFileSync(OUT_FILE, JSON.stringify(map, null, 2));
  const verticals = new Set(Object.values(map).map((e) => e.vertical));
  logger.info('main', `Wrote ${Object.keys(map).length} codes → ${verticals.size} verticals to ${OUT_FILE}`);
}

main();
