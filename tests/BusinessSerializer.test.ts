import { BusinessStatus, Registry, Source } from '../src/config/constants';
import {
  BusinessSerializer,
  IBusinessWithId,
} from '../src/services/business/BusinessSerializer';

/**
 * CR-1 render gate — the compliance-critical test. A fully-populated business
 * (with gated fields) must expose NOTHING gated while unclaimed, and everything
 * once verified.
 */
function makeBusiness(status: BusinessStatus): IBusinessWithId {
  return {
    _id: 'abc123',
    vertical: 'dentist',
    slug: 'smile-dental-nyc-123456',
    status,
    entity: { name: 'Smile Dental NYC', legal_name: 'Smile Dental PLLC', kind: 'practice' },
    location: { locality: 'New York', region: 'NY', city_slug: 'new-york' },
    contact: { website: 'https://smile.example', phone: '2125550100', email: 'hi@smile.example', socials: {} },
    credentials: [
      {
        registry: Registry.Nppes,
        kind: 'npi',
        value: '1234567893',
        status: 'active',
        disciplinary: [],
        verified_at: new Date('2024-01-01'),
        source: Source.Nppes,
        source_url: 'https://npiregistry.cms.hhs.gov/provider-view/1234567893',
      },
      {
        registry: Registry.Nysed,
        kind: 'license',
        value: 'NY-DDS-000111',
        jurisdiction: 'NY',
        status: 'active',
        disciplinary: [],
        verified_at: new Date('2024-01-15'),
        source: Source.Nysed,
        source_url: 'https://op.nysed.gov/verification',
      },
    ],
    claim: { verified_at: new Date('2023-05-10'), method: 'email' },
    team: [
      {
        _id: 'team1',
        name: 'Dr. Jane Doe',
        title: 'DDS',
        role: 'owner',
        credentials: [
          {
            registry: Registry.Nppes,
            kind: 'npi',
            value: '1234567893',
            disciplinary: [],
            source: Source.Nppes,
          },
        ],
        photo: { url: 'https://cdn/x.jpg', source: 'owner_upload' },
        bio: 'A great dentist.',
      },
    ],
    attributes: {},
    services: ['general-dentistry'],
    media: [{ url: 'https://cdn/m.jpg', source: 'owner_upload' }],
    interviews: [
      {
        _id: 'iv1',
        title: 'Patient story',
        provider: 'youtube',
        video_url: 'https://cdn/v.mp4',
        patient_name: 'Jane P.',
        quote: 'Great experience.',
        rating: 5,
        interview_date: new Date('2024-02-05'),
        interviewed_by: 'Dokima Team',
        status: 'verified',
        consent: true,
      },
    ],
    reviews: { google: { rating: 4.8, count: 120, via: 'gbp_oauth' } },
    external_refs: { google_place_id: 'PLACE123' },
    trust_score: { value: 87, computed_at: new Date('2024-03-01'), breakdown: {} },
    created_at: new Date(),
    updated_at: new Date(),
  } as unknown as IBusinessWithId;
}

describe('BusinessSerializer render gate (CR-1)', () => {
  it('hides every gated field on an unclaimed profile', () => {
    const out = BusinessSerializer.toPublic(makeBusiness(BusinessStatus.Unclaimed));

    // gated subtrees absent
    expect(out.media).toBeUndefined();
    expect(out.interviews).toBeUndefined();
    expect(out.reviews).toBeUndefined();
    expect(out.trust_score).toBeUndefined();
    expect(out.trust).toBeUndefined();

    // team public fields present, photo/bio gated
    const member = out.team[0] as Record<string, unknown>;
    expect(member.name).toBe('Dr. Jane Doe');
    expect((member.credentials as unknown[]).length).toBe(1);
    expect(member.photo).toBeUndefined();
    expect(member.bio).toBeUndefined();

    // email gated; badge unclaimed
    expect(out.contact.email).toBeUndefined();
    expect(out.badge.verified).toBe(false);
    expect(out.badge.label).toContain('Unclaimed');

    // link-outs present and figure-less
    expect(out.link_outs.length).toBeGreaterThan(0);
    for (const link of out.link_outs) {
      expect(JSON.stringify(link)).not.toMatch(/rating|count/i);
    }
  });

  it('exposes gated fields on a verified profile', () => {
    const out = BusinessSerializer.toPublic(makeBusiness(BusinessStatus.Verified));

    expect(out.media).toHaveLength(1);
    expect(out.interviews).toHaveLength(1);
    expect(out.reviews).toBeDefined();
    expect(out.trust_score).toBeDefined();

    const member = out.team[0] as Record<string, unknown>;
    expect(member.photo).toBeDefined();
    expect(member.bio).toBe('A great dentist.');

    expect(out.contact.email).toBe('hi@smile.example');
    expect(out.badge.verified).toBe(true);

    expect(out.trust).toEqual({
      verified_since: new Date('2023-05-10'),
      last_interview_at: new Date('2024-02-05'),
      identity_verified: true,
      license_verified: true,
    });
  });

  it('omits license_verified/identity_verified truths when the claim/board data is absent', () => {
    const business = makeBusiness(BusinessStatus.Verified);
    business.claim = undefined;
    business.credentials = business.credentials.filter((c) => c.kind !== 'license');

    const out = BusinessSerializer.toPublic(business);

    expect(out.trust).toEqual({
      verified_since: undefined,
      last_interview_at: new Date('2024-02-05'),
      identity_verified: false,
      license_verified: false,
    });
  });
});
