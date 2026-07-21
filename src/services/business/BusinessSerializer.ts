import { BusinessStatus, LINK_OUT_PLATFORMS, Registry, Source } from '../../config/constants';
import { IBusiness, ICredential, IInterview } from '../../models/Business.model';

/** Max interviews surfaced on a public profile (latest first). */
const MAX_INTERVIEWS = 5;

/**
 * CR-1 — the render gate. THE single public code path for turning a stored
 * business into a render-ready payload for the frontend.
 *
 * Rule, enforced here and nowhere else: if `status !== "verified"`, nothing inside
 * the gated subtrees (`claim`, `media`, `interviews`, `reviews`, `trust_score`,
 * and each team member's `photo`/`bio`) is ever emitted. Public-record fields
 * (credentials, team names/titles/credentials) always render.
 *
 * All external link-outs carry no ratings/counts on unclaimed profiles (FR-205),
 * and any Google-derived value carries attribution (CR-7).
 */
export class BusinessSerializer {
  /** Serializes a business document (lean object or hydrated) for public render. */
  public static toPublic(business: IBusinessWithId): PublicBusiness {
    const isVerified = business.status === BusinessStatus.Verified;

    const payload: PublicBusiness = {
      id: String(business._id),
      slug: business.slug,
      status: business.status,
      vertical: business.vertical,
      entity: {
        name: business.entity?.name,
        legal_name: business.entity?.legal_name,
        kind: business.entity?.kind,
      },
      location: this._location(business),
      contact: {
        website: business.contact?.website,
        phone: business.contact?.phone,
        email: isVerified ? business.contact?.email : undefined, // email only when claimed
        socials: this._socials(business),
      },
      credentials: (business.credentials || []).map((c) => this._credential(c)),
      team: (business.team || []).map((m) => this._teamMember(m, isVerified)),
      services: business.services || [],
      badge: this._badge(business, isVerified),
      link_outs: this._linkOuts(business),
    };

    // ---- GATED (CR-1): only present on verified profiles ----
    if (isVerified) {
      payload.media = (business.media || []).map((m) => ({
        media_type: m.media_type || 'image',
        url: m.url,
        video_url: m.video_url,
        provider: m.provider,
        source: m.source,
        caption: m.caption,
      }));
      payload.interviews = (business.interviews || [])
        .filter((i) => i.status !== 'withdrawn')
        // Latest first by interview date, then cap to the 5 most recent.
        .sort((a, b) => this._interviewTime(b) - this._interviewTime(a))
        .slice(0, MAX_INTERVIEWS)
        .map((i) => this._interview(i));
      if (business.reviews?.google) {
        payload.reviews = {
          google: {
            rating: business.reviews.google.rating,
            count: business.reviews.google.count,
            via: business.reviews.google.via,
            attribution: 'Data from Google, connected by the provider.',
          },
        };
      }
      if (business.trust_score) {
        payload.trust_score = {
          value: business.trust_score.value,
          computed_at: business.trust_score.computed_at,
          breakdown: business.trust_score.breakdown,
        };
      }
      payload.trust = this._trust(business);
    }

    return payload;
  }

  /**
   * Builds the payload for the dedicated patient-story page (one interview,
   * plus the business context the page needs for its header, breadcrumb,
   * "Treated by" card and CTAs). Callers must only invoke this for a verified
   * business and a non-withdrawn interview — the gate lives in the service.
   */
  public static toStory(business: IBusinessWithId, interview: IInterviewWithId): PublicStory {
    return {
      // --- the story itself ---
      // Canonical id for the story URL: the Mongo sub-doc _id when present,
      // otherwise the stable verification_id (current data has no sub-doc _id).
      id: interview._id ? String(interview._id) : interview.verification_id,
      title: interview.title,
      // video / media
      provider: interview.provider,
      video_id: interview.video_id,
      video_url: interview.video_url,
      embed_url: interview.embed_url,
      thumbnail: interview.thumbnail,
      duration: interview.duration,
      // patient + content
      patient_name: interview.patient_name,
      patient_photo: interview.patient_photo,
      patient_verified: interview.status === BusinessStatus.Verified,
      treatment: interview.treatment,
      treatment_detail: interview.treatment_detail,
      story: interview.story,
      quote: interview.quote,
      rating: interview.rating,
      highlights: interview.highlights || [],
      // verification-details panel
      interview_date: interview.interview_date,
      interviewed_by: interview.interviewed_by,
      business_present: interview.business_present,
      editing: interview.editing,
      verification_id: interview.verification_id,
      // page sections
      treated_by: this._treatedBy(business, interview),
      gallery: (interview.gallery || []).map((g) => ({
        url: g.url,
        label: g.label,
        caption: g.caption,
      })),
      key_moments: (interview.key_moments || []).map((k) => ({
        time: k.time,
        seconds: k.seconds,
        label: k.label,
      })),
      pull_quotes: (interview.pull_quotes || []).map((p) => ({
        text: p.text,
        label: p.label,
      })),
      transcript: (interview.transcript || []).map((t) => ({
        speaker: t.speaker,
        text: t.text,
      })),
      // --- business context (breadcrumb, location, CTAs) ---
      business: {
        id: String(business._id),
        slug: business.slug,
        name: business.entity?.name,
        vertical: business.vertical,
        location: this._location(business),
        contact: {
          website: business.contact?.website,
          phone: business.contact?.phone,
        },
        verified: business.status === BusinessStatus.Verified,
      },
    };
  }

  // Resolves the treating clinician: prefer the interview's own `treated_by`,
  // otherwise fall back to the first team member as a best effort.
  private static _treatedBy(b: IBusinessWithId, i: IInterviewWithId): PublicStory['treated_by'] {
    if (i.treated_by?.name) {
      return { name: i.treated_by.name, title: i.treated_by.title, photo: i.treated_by.photo };
    }
    const member = (b.team || [])[0];
    if (!member) return undefined;
    return {
      name: member.name,
      title: member.title || member.role,
      photo: member.photo?.url,
    };
  }

  // ---- helpers ----

  private static _location(b: IBusinessWithId): PublicBusiness['location'] {
    const loc = b.location || {};
    return {
      address_line: loc.address_line,
      locality: loc.locality,
      region: loc.region,
      postal_code: loc.postal_code,
      country: loc.country,
      city_slug: loc.city_slug,
      geo: loc.geo,
      google_place_id: b.external_refs?.google_place_id, // join key, enables map embed (FR-207)
    };
  }

  // Socials may arrive as a Mongoose Map or a plain object depending on lean().
  private static _socials(b: IBusinessWithId): Record<string, string> {
    const raw = b.contact?.socials as unknown;
    if (!raw) return {};
    if (raw instanceof Map) return Object.fromEntries(raw);
    return raw as Record<string, string>;
  }

  private static _credential(c: ICredential) {
    return {
      registry: c.registry,
      kind: c.kind,
      value: c.value,
      jurisdiction: c.jurisdiction, // e.g. "NY" for a state licence
      status: c.status,
      issued_year: c.issued ? new Date(c.issued).getUTCFullYear() : undefined,
      disciplinary: c.disciplinary || [],
      verified_at: c.verified_at,
      source: c.source,
      source_url: c.source_url,
    };
  }

  // Public fields always; photo/bio gated to verified.
  private static _teamMember(m: IBusinessWithId['team'][number] & { _id?: unknown }, isVerified: boolean) {
    return {
      id: m._id ? String(m._id) : undefined,
      name: m.name,
      title: m.title,
      role: m.role,
      credentials: (m.credentials || []).map((c) => this._credential(c)),
      photo: isVerified ? m.photo : undefined, // GATED
      bio: isVerified ? m.bio : undefined, // GATED
    };
  }

  private static _interview(i: IBusinessWithId['interviews'][number] & { _id?: unknown }) {
    return {
      id: i._id ? String(i._id) : undefined,
      // video / media
      provider: i.provider,
      video_id: i.video_id,
      video_url: i.video_url,
      embed_url: i.embed_url,
      thumbnail: i.thumbnail,
      duration: i.duration,
      // content
      title: i.title,
      patient_name: i.patient_name,
      treatment: i.treatment,
      treatment_detail: i.treatment_detail,
      quote: i.quote,
      rating: i.rating,
      interview_date: i.interview_date,
      interviewed_by: i.interviewed_by,
      business_present: i.business_present,
      editing: i.editing,
      verification_id: i.verification_id,
      // lifecycle
      status: i.status,
      consent: i.consent,
      created_at: i.created_at,
      updated_at: i.updated_at,
    };
  }

  // Epoch millis for an interview's date, used for sorting; 0 when absent.
  private static _interviewTime(i: IBusinessWithId['interviews'][number]): number {
    return i.interview_date ? new Date(i.interview_date).getTime() : 0;
  }

  /**
   * FR-202/FR-402 — the badge states exactly what was checked, by whom, and when.
   * Unclaimed profiles source the NPPES credential; it never implies quality.
   */
  private static _badge(b: IBusinessWithId, isVerified: boolean) {
    const primary =
      (b.credentials || []).find((c) => c.registry === Registry.Nppes) || (b.credentials || [])[0];
    return {
      label: isVerified ? 'Verified practice' : 'Licence on file · Unclaimed',
      verified: isVerified,
      source: primary?.source || Source.Nppes,
      checked_at: primary?.verified_at,
    };
  }

  /**
   * FR-402 — the trust badge row (verified-since, last interview, identity and
   * licence checks). Callers must only invoke this once `isVerified` is true;
   * it is not gated internally so it stays a plain data mapper.
   */
  private static _trust(b: IBusinessWithId): PublicBusiness['trust'] {
    return {
      verified_since: b.claim?.verified_at,
      last_interview_at: this._lastInterviewAt(b),
      // FR-303: identity is checked as part of the claim flow, so a set
      // `claim.verified_at` implies the owner's identity was confirmed.
      identity_verified: Boolean(b.claim?.verified_at),
      // Board-verified licences carry `verified_at`; NPPES self-reported
      // licences (Registry.StateLicense pre-enrichment) do not.
      license_verified: (b.credentials || []).some((c) => c.kind === 'license' && Boolean(c.verified_at)),
    };
  }

  // Most recent published interview date, or undefined if none.
  private static _lastInterviewAt(b: IBusinessWithId): Date | undefined {
    const dates = (b.interviews || [])
      .filter((i) => i.status !== 'withdrawn' && i.interview_date)
      .map((i) => new Date(i.interview_date as Date).getTime());
    return dates.length ? new Date(Math.max(...dates)) : undefined;
  }

  /**
   * FR-205 — link-outs only, no ratings or counts on unclaimed profiles. Google
   * carries the required attribution (CR-7).
   */
  private static _linkOuts(b: IBusinessWithId) {
    const name = b.entity?.name || '';
    const city = b.location?.locality || '';
    const query = encodeURIComponent(`${name} ${city}`.trim());
    const placeId = b.external_refs?.google_place_id;

    return LINK_OUT_PLATFORMS.map((platform) => {
      switch (platform) {
        case 'google':
          return {
            platform,
            url: placeId
              ? `https://www.google.com/maps/place/?q=place_id:${placeId}`
              : `https://www.google.com/maps/search/?api=1&query=${query}`,
            attribution: 'Search results provided by Google.',
          };
        case 'yelp':
          return { platform, url: `https://www.yelp.com/search?find_desc=${query}` };
        case 'healthgrades':
          return { platform, url: `https://www.healthgrades.com/usearch?what=${query}` };
        case 'zocdoc':
          return { platform, url: `https://www.zocdoc.com/search?query=${query}` };
        default:
          return { platform, url: '' };
      }
    });
  }
}

// ---- output types ----

export type IBusinessWithId = IBusiness & { _id: unknown };
export type IInterviewWithId = IInterview & { _id?: unknown };

export interface PublicStory {
  id?: string;
  title: string;
  // video / media
  provider?: string;
  video_id?: string;
  video_url?: string;
  embed_url?: string;
  thumbnail?: string;
  duration?: string;
  // patient + content
  patient_name?: string;
  patient_photo?: string;
  patient_verified: boolean;
  treatment?: string;
  treatment_detail?: string;
  story?: string;
  quote?: string;
  rating?: number;
  highlights: string[];
  // verification-details panel
  interview_date?: Date;
  interviewed_by?: string;
  business_present?: boolean;
  editing?: string;
  verification_id?: string;
  // page sections
  treated_by?: { name?: string; title?: string; photo?: string };
  gallery: Array<{ url: string; label?: string; caption?: string }>;
  key_moments: Array<{ time?: string; seconds?: number; label?: string }>;
  pull_quotes: Array<{ text: string; label?: string }>;
  transcript: Array<{ speaker: string; text: string }>;
  // business context
  business: {
    id: string;
    slug: string;
    name?: string;
    vertical: string;
    location: PublicBusiness['location'];
    contact: { website?: string; phone?: string };
    verified: boolean;
  };
}

export interface PublicBusiness {
  id: string;
  slug: string;
  status: string;
  vertical: string;
  entity: { name?: string; legal_name?: string; kind?: string };
  location: {
    address_line?: string;
    locality?: string;
    region?: string;
    postal_code?: string;
    country?: string;
    city_slug?: string;
    geo?: unknown;
    google_place_id?: string;
  };
  contact: { website?: string; phone?: string; email?: string; socials: Record<string, string> };
  credentials: unknown[];
  team: unknown[];
  services: string[];
  badge: { label: string; verified: boolean; source?: string; checked_at?: Date };
  link_outs: Array<{ platform: string; url: string; attribution?: string }>;
  // gated
  media?: unknown[];
  interviews?: unknown[];
  reviews?: unknown;
  trust_score?: unknown;
  trust?: {
    verified_since?: Date;
    last_interview_at?: Date;
    identity_verified: boolean;
    license_verified: boolean;
  };
}
