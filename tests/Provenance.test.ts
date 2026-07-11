import { BusinessStatus, Registry } from '../src/config/constants';
import { Business } from '../src/models/Business.model';
import { closeMemoryDb, connectMemoryDb } from './helpers/db';

describe('Provenance enforcement (CR-2)', () => {
  beforeAll(async () => {
    await connectMemoryDb();
  });

  afterAll(async () => {
    await closeMemoryDb();
  });

  const baseDoc = () => ({
    vertical: 'dentist',
    slug: `test-${Date.now()}`,
    status: BusinessStatus.Unclaimed,
    entity: { name: 'Test', kind: 'individual' },
  });

  it('rejects a credential with no source tag', async () => {
    const biz = new Business({
      ...baseDoc(),
      credentials: [{ registry: Registry.Nppes, kind: 'npi', value: '1234567893' }], // no source/verified_at
    });

    await expect(biz.save()).rejects.toThrow(/source tag/i);
  });

  it('accepts a credential carrying provenance', async () => {
    const biz = new Business({
      ...baseDoc(),
      credentials: [
        {
          registry: Registry.Nppes,
          kind: 'npi',
          value: '1234567893',
          source: 'nppes',
          verified_at: new Date(),
        },
      ],
    });

    await expect(biz.save()).resolves.toBeDefined();
  });
});
