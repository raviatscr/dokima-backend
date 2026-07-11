import fs from 'fs';
import os from 'os';
import path from 'path';
import { BusinessStatus, Registry, Source } from '../src/config/constants';
import { Business } from '../src/models/Business.model';
import { DeactivationService } from '../src/services/ingest/DeactivationService';
import { clearDb, closeMemoryDb, connectMemoryDb } from './helpers/db';

// Writes a temp deactivation report and returns its path.
function writeReport(lines: string[]): string {
  const file = path.join(os.tmpdir(), `deact_${Date.now()}_${Math.random().toString(36).slice(2)}.csv`);
  fs.writeFileSync(file, lines.join('\n'));
  return file;
}

async function seedBusiness(npi: string): Promise<void> {
  await Business.create({
    vertical: 'dentist',
    slug: `test-${npi}`,
    status: BusinessStatus.Unclaimed,
    entity: { name: 'Test', kind: 'individual' },
    credentials: [
      { registry: Registry.Nppes, kind: 'npi', value: npi, source: Source.Nppes, verified_at: new Date() },
    ],
  });
}

describe('DeactivationService', () => {
  beforeAll(async () => {
    await connectMemoryDb();
  });

  afterAll(async () => {
    await closeMemoryDb();
  });

  beforeEach(async () => {
    await clearDb();
  });

  it('suspends a business whose NPI appears in the report', async () => {
    await seedBusiness('1234567893');
    const report = writeReport(['NPI,NPPES Deactivation Date', '1234567893,06/08/2026']);

    const counts = await new DeactivationService(report).run();
    fs.unlinkSync(report);

    expect(counts.scanned).toBe(1);
    expect(counts.modified).toBe(1);

    const biz = await Business.findOne({ 'credentials.value': '1234567893' }).lean();
    expect(biz?.status).toBe(BusinessStatus.Suspended);
    expect((biz?.attributes as any)?.suspension_reason).toBe('nppes_deactivated');
    expect((biz?.attributes as any)?.deactivated_at).toBeDefined();
  });

  it('ignores NPIs we do not hold (no insert)', async () => {
    await seedBusiness('1234567893');
    const report = writeReport(['NPI,NPPES Deactivation Date', '9999999999,06/08/2026']);

    const counts = await new DeactivationService(report).run();
    fs.unlinkSync(report);

    expect(counts.scanned).toBe(1);
    expect(counts.matched).toBe(0);
    expect(await Business.countDocuments()).toBe(1);
    const biz = await Business.findOne().lean();
    expect(biz?.status).toBe(BusinessStatus.Unclaimed); // untouched
  });

  it('handles a headerless report', async () => {
    await seedBusiness('1234567893');
    const report = writeReport(['1234567893,06/08/2026']);

    const counts = await new DeactivationService(report).run();
    fs.unlinkSync(report);

    expect(counts.modified).toBe(1);
  });
});
