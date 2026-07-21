import { HydratedDocument, model, Schema } from 'mongoose';
import { BusinessStatus } from '../config/constants';
import {
  ProvenanceCandidate,
  ProvenanceValidator,
} from '../services/provenance/ProvenanceValidator';

/**
 * `businesses` — the one collection for all verticals (§7.1).
 *
 * The full document shape (including the claim/media/interview/trust subtrees) is
 * declared here from day one so the claimed/verified half can be built later
 * without a schema migration. Ingest only writes the public-record fields;
 * everything gated is left empty until a claim is verified.
 *
 * Invariants held deliberately (see requirements §7.1):
 *  - No `npi` at root. All identifiers live in `credentials[]`, an array with a
 *    `registry` discriminator (a business/doctor may hold several).
 *  - `external_refs` holds join keys only — never third-party content.
 */

// ---------- Sub-schema interfaces ----------

export interface IDisciplinary {
  date?: Date;
  description?: string;
  source_url?: string;
}

export interface ICredential {
  registry: string; // discriminator: nppes | state_license | nysed | ...
  kind: string; // npi | license | ...
  value: string;
  jurisdiction?: string; // e.g. state code for a licence
  status?: string;
  issued?: Date;
  disciplinary: IDisciplinary[];
  verified_at?: Date;
  source_url?: string;
  source?: string;
}

export interface IPhoto {
  url: string;
  source: string; // owner_upload | gbp_import
  licensed_at?: Date;
  caption?: string;
}

export interface ITeamMember {
  name: string;
  title?: string;
  role?: string;
  credentials: ICredential[];
  photo?: IPhoto; // GATED to verified
  bio?: string; // GATED to verified
  source?: string;
  source_url?: string;
  verified_at?: Date;
}

/**
 * A gallery item on a verified profile — either a photo or a clinic video.
 * `media_type` discriminates; `url` is always the tile/poster image, and
 * `video_url` carries the playable file for video items.
 */
export interface IMedia {
  media_type?: 'image' | 'video'; // defaults to "image"
  url: string; // image, or poster frame for a video
  video_url?: string; // playable file URL (video only, e.g. R2 .mp4)
  provider?: string; // video only: "r2" | "youtube" | "mux"
  source: string; // owner_upload | gbp_import
  licensed_at?: Date;
  caption?: string;
}

/** A labelled photo in a story's gallery (e.g. "Before", "After", "During Treatment"). */
export interface IStoryGalleryItem {
  url: string;
  label?: string;
  caption?: string;
}

/** A timestamped chapter in the interview video, for the "Key moments" jump list. */
export interface IKeyMoment {
  time?: string; // display value, e.g. "1:52"
  seconds?: number; // seek target in seconds, e.g. 112
  label?: string;
}

/** A contextual pull-quote shown on the story page (e.g. "ON THE CONSULTATION"). */
export interface IPullQuote {
  text: string;
  label?: string;
}

/** A single Q&A turn in the interview transcript (e.g. "Dokima" asks, "Sarah" answers). */
export interface ITranscriptTurn {
  speaker: string; // who is talking, e.g. "Dokima" or the patient's name
  text: string; // what was said
}

/** The clinician credited with the treatment on the story's "Treated by" card. */
export interface ITreatedBy {
  name?: string;
  title?: string; // e.g. "Cosmetic Dentist"
  photo?: string;
}

export interface IInterview {
  // ---- video / media ----
  provider?: string; // e.g. "youtube"
  video_id?: string;
  video_url?: string;
  embed_url?: string;
  thumbnail?: string;
  duration?: string; // stored as a string ("", "12:30"); not a numeric seconds count
  // ---- content ----
  title: string;
  patient_name?: string;
  patient_photo?: string;
  treatment?: string;
  treatment_detail?: string;
  story?: string; // the long "About this story" narrative
  quote?: string; // hero pull-quote
  rating?: number;
  highlights?: string[]; // theme chips, e.g. "Honest communication"
  interview_date?: Date;
  interviewed_by?: string;
  business_present?: boolean;
  editing?: string;
  verification_id?: string;
  // ---- dedicated story page ----
  treated_by?: ITreatedBy;
  gallery?: IStoryGalleryItem[];
  key_moments?: IKeyMoment[];
  pull_quotes?: IPullQuote[];
  transcript?: ITranscriptTurn[]; // the full Q&A transcript, in order
  // ---- lifecycle ----
  status?: string; // "verified" | "withdrawn" | ...
  consent?: boolean;
  created_at?: Date;
  updated_at?: Date;
}

export interface IBusiness {
  vertical: string;
  slug: string;
  status: BusinessStatus;
  entity: { name: string; legal_name?: string; kind: string };
  location: {
    address_line?: string;
    locality?: string;
    region?: string;
    postal_code?: string;
    country?: string;
    city_slug?: string;
    area_slug?: string;
    geo?: { type: 'Point'; coordinates: [number, number] };
  };
  contact: {
    website?: string;
    phone?: string;
    email?: string;
    socials?: Record<string, string>;
  };
  credentials: ICredential[];
  team: ITeamMember[];
  attributes: Record<string, unknown>;
  services: string[];
  // ---- gated on status === verified (CR-1) ----
  claim?: {
    owner_user_id?: string;
    verified_at?: Date;
    method?: string;
    oauth?: { google?: { connected?: boolean; scopes?: string[]; refreshed_at?: Date } };
  };
  media: IMedia[];
  interviews: IInterview[];
  reviews?: { google?: { rating?: number; count?: number; synced_at?: Date; via?: string } };
  external_refs: { google_place_id?: string; yelp_business_id?: string };
  trust_score?: { value?: number; computed_at?: Date; breakdown?: Record<string, unknown> };
  created_at: Date;
  updated_at: Date;
}

export type BusinessDocument = HydratedDocument<IBusiness>;

// ---------- Sub-schemas ----------

const disciplinarySchema = new Schema<IDisciplinary>(
  {
    date: Date,
    description: String,
    source_url: String,
  },
  { _id: false },
);

const credentialSchema = new Schema<ICredential>(
  {
    registry: { type: String, required: true },
    kind: { type: String, required: true },
    value: { type: String, required: true },
    jurisdiction: String,
    status: String,
    issued: Date,
    disciplinary: { type: [disciplinarySchema], default: [] },
    verified_at: Date,
    source_url: String,
    source: String,
  },
  { _id: false },
);

const photoSchema = new Schema<IPhoto>(
  {
    url: { type: String, required: true },
    source: { type: String, required: true }, // owner_upload | gbp_import (CR-6: no crawl path)
    licensed_at: Date,
    caption: String,
  },
  { _id: false },
);

const teamMemberSchema = new Schema<ITeamMember>({
  name: { type: String, required: true },
  title: String,
  role: String,
  credentials: { type: [credentialSchema], default: [] },
  photo: photoSchema, // GATED
  bio: String, // GATED
  source: String,
  source_url: String,
  verified_at: Date,
}); // keeps _id so each member is addressable (rendered as `id`)

const mediaSchema = new Schema<IMedia>(
  {
    media_type: { type: String, enum: ['image', 'video'], default: 'image' },
    url: { type: String, required: true },
    video_url: String,
    provider: String,
    source: { type: String, required: true },
    licensed_at: Date,
    caption: String,
  },
  { _id: false },
);

const storyGallerySchema = new Schema<IStoryGalleryItem>(
  {
    url: { type: String, required: true },
    label: String,
    caption: String,
  },
  { _id: false },
);

const keyMomentSchema = new Schema<IKeyMoment>(
  {
    time: String,
    seconds: Number,
    label: String,
  },
  { _id: false },
);

const pullQuoteSchema = new Schema<IPullQuote>(
  {
    text: { type: String, required: true },
    label: String,
  },
  { _id: false },
);

const transcriptTurnSchema = new Schema<ITranscriptTurn>(
  {
    speaker: { type: String, required: true },
    text: { type: String, required: true },
  },
  { _id: false },
);

const interviewSchema = new Schema<IInterview>({
  // video / media
  provider: String,
  video_id: String,
  video_url: String,
  embed_url: String,
  thumbnail: String,
  duration: String,
  // content
  title: { type: String, required: true },
  patient_name: String,
  patient_photo: String,
  treatment: String,
  treatment_detail: String,
  story: String,
  quote: String,
  rating: Number,
  highlights: { type: [String], default: [] },
  interview_date: Date,
  interviewed_by: String,
  business_present: Boolean,
  editing: String,
  verification_id: String,
  // dedicated story page
  treated_by: {
    name: String,
    title: String,
    photo: String,
  },
  gallery: { type: [storyGallerySchema], default: [] },
  key_moments: { type: [keyMomentSchema], default: [] },
  pull_quotes: { type: [pullQuoteSchema], default: [] },
  transcript: { type: [transcriptTurnSchema], default: [] },
  // lifecycle
  status: { type: String, default: 'verified' },
  consent: Boolean,
  created_at: Date,
  updated_at: Date,
}); // keeps _id (rendered as `id`)

// ---------- Root schema ----------

const businessSchema = new Schema<IBusiness>(
  {
    vertical: { type: String, required: true, index: true },
    slug: { type: String, required: true, unique: true },
    status: {
      type: String,
      enum: Object.values(BusinessStatus),
      default: BusinessStatus.Unclaimed,
      required: true,
    },

    entity: {
      name: { type: String, required: true },
      legal_name: String,
      kind: { type: String, required: true }, // practice | firm | individual | business
    },

    location: {
      address_line: String,
      locality: String,
      region: String,
      postal_code: String,
      country: String,
      city_slug: String,
      area_slug: String,
      geo: {
        type: { type: String, enum: ['Point'] },
        coordinates: { type: [Number] }, // [lng, lat]
      },
    },

    contact: {
      website: String,
      phone: String,
      email: String,
      socials: { type: Map, of: String },
    },

    credentials: { type: [credentialSchema], default: [] },
    team: { type: [teamMemberSchema], default: [] },

    attributes: { type: Schema.Types.Mixed, default: {} },
    services: { type: [String], default: [] },

    // ---- gated on status === verified (CR-1); empty until claimed ----
    claim: {
      owner_user_id: String,
      verified_at: Date,
      method: String,
      oauth: {
        google: {
          connected: Boolean,
          scopes: [String],
          refreshed_at: Date,
        },
      },
    },
    media: { type: [mediaSchema], default: [] },
    interviews: { type: [interviewSchema], default: [] },
    reviews: {
      google: {
        rating: Number,
        count: Number,
        synced_at: Date,
        via: String,
      },
    },

    external_refs: {
      google_place_id: String,
      yelp_business_id: String,
    },

    trust_score: {
      value: Number,
      computed_at: Date,
      breakdown: { type: Schema.Types.Mixed },
    },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
    collection: 'businesses',
  },
);

// ---------- Indexes (§7.4) ----------
businessSchema.index({ vertical: 1, 'location.city_slug': 1, status: 1 }); // primary listing
businessSchema.index({ vertical: 1, services: 1, 'location.city_slug': 1 }); // faceted browse
businessSchema.index({ 'location.geo': '2dsphere' });
businessSchema.index({ 'credentials.registry': 1, 'credentials.value': 1 }); // FR-102 upsert key
businessSchema.index({ 'team.credentials.value': 1 }); // find a business by a doctor's NPI

// ---------- CR-2: provenance enforced at the model layer ----------
businessSchema.pre('validate', function (next) {
  const violations = ProvenanceValidator.findViolations(this as unknown as ProvenanceCandidate);
  if (violations.length) {
    this.invalidate('provenance', `Missing source tag on: ${violations.join(', ')}`);
  }
  next();
});

export const Business = model<IBusiness>('Business', businessSchema);
