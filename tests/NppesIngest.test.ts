import fs from 'fs';
import os from 'os';
import path from 'path';
import { BusinessStatus, Registry } from '../src/config/constants';
import { Business } from '../src/models/Business.model';
import { NppesIngestService } from '../src/services/ingest/NppesIngestService';
import { clearDb, closeMemoryDb, connectMemoryDb } from './helpers/db';

const SAMPLE = path.resolve(__dirname, '../data/nppes/sample_dentists.csv');

const SLUG_HEADER =
  'NPI,Entity Type Code,Provider Last Name (Legal Name),Provider First Name,' +
  'Provider Business Practice Location Address City Name,Healthcare Provider Taxonomy Code_1,' +
  'Healthcare Provider Primary Taxonomy Switch_1';

// Writes a temp NPPES CSV and returns its path.
function writeCsv(rows: string[]): string {
  const file = path.join(os.tmpdir(), `nppes_${Date.now()}_${Math.random().toString(36).slice(2)}.csv`);
  fs.writeFileSync(file, [SLUG_HEADER, ...rows].join('\n'));
  return file;
}

describe('NppesIngestService', () => {
  beforeAll(async () => {
    await connectMemoryDb();
  });

  afterAll(async () => {
    await closeMemoryDb();
  });

  beforeEach(async () => {
    await clearDb();
  });

  it('ingests every vertical and tags each by its primary taxonomy', async () => {
    const counts = await new NppesIngestService(SAMPLE).run();

    // Sample: 3 dentists (2 individual + 1 org) + 1 family-medicine physician.
    expect(counts.matched).toBe(4);
    expect(counts.upserted).toBe(4);
    expect(await Business.countDocuments()).toBe(4);

    // The physician is now ingested (not filtered) and tagged family-medicine.
    const md = await Business.findOne({ 'credentials.value': '1112223339' }).lean();
    expect(md?.vertical).toBe('family-medicine');

    // Dentists are tagged dentist, with services from their specialization.
    const dentist = await Business.findOne({ 'credentials.value': '1234567893' }).lean();
    expect(dentist?.vertical).toBe('dentist');
    expect(dentist?.entity.kind).toBe('individual');
    expect(dentist?.team[0].name).toBe('Jane Doe');
    expect(dentist?.services).toContain('general-practice');

    // Self-reported state licence is seeded alongside the NPI.
    const license = dentist?.credentials.find((c) => c.registry === Registry.StateLicense);
    expect(license?.value).toBe('DEN12345');
    expect(license?.jurisdiction).toBe('NY');
    expect(license?.status).toBe('self_reported');

    // Everything lands unclaimed.
    for (const biz of await Business.find().lean()) {
      expect(biz.status).toBe(BusinessStatus.Unclaimed);
    }
  });

  it('honours a vertical allowlist (dentists only)', async () => {
    const counts = await new NppesIngestService(SAMPLE, { verticals: ['dentist'] }).run();

    expect(counts.matched).toBe(3);
    expect(await Business.countDocuments({ vertical: 'dentist' })).toBe(3);
    // The physician is excluded by the allowlist.
    expect(await Business.findOne({ 'credentials.value': '1112223339' })).toBeNull();
  });

  it('produces the same result across multiple bulkWrite flushes (batch size 1)', async () => {
    const counts = await new NppesIngestService(SAMPLE, { batchSize: 1 }).run();

    expect(counts.matched).toBe(4);
    expect(counts.upserted).toBe(4);
    expect(counts.failed).toBe(0);
    expect(await Business.countDocuments()).toBe(4);
  });

  it('builds NPI-free city+name slugs and resolves collisions with a suffix', async () => {
    // Two different dentists, same name + city → same base slug.
    const csv = writeCsv([
      '1234567893,1,Doe,Jane,New York,1223G0001X,Y',
      '1987654328,1,Doe,Jane,New York,1223G0001X,Y',
    ]);
    await new NppesIngestService(csv).run();
    fs.unlinkSync(csv);

    const slugs = (await Business.find().lean()).map((b) => b.slug).sort();
    expect(slugs).toEqual(['new-york-jane-doe', 'new-york-jane-doe-2']);
    // No NPI in the slug.
    for (const s of slugs) expect(s).not.toMatch(/\d{10}/);
  });

  it('is idempotent — re-running does not duplicate (FR-102)', async () => {
    await new NppesIngestService(SAMPLE).run();
    await new NppesIngestService(SAMPLE).run();

    expect(await Business.countDocuments()).toBe(4);

    const dupes = await Business.aggregate([
      { $match: { 'credentials.registry': Registry.Nppes } },
      { $unwind: '$credentials' },
      { $match: { 'credentials.registry': Registry.Nppes } },
      { $group: { _id: '$credentials.value', n: { $sum: 1 } } },
      { $match: { n: { $gt: 1 } } },
    ]);
    expect(dupes).toHaveLength(0);
  });
});
