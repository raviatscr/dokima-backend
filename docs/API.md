# Dokima API — Frontend Reference

Public, read-only JSON API. No auth. Base URL (dev): `http://localhost:4000`.

**Conventions**
- All dates are ISO-8601 strings (e.g. `"2026-06-08T00:00:00.000Z"`).
- **Absent vs null:** the API omits unavailable optional fields entirely (the key is not in the JSON). Treat "key missing" as "not available". Gated fields (see below) are *always* absent unless the profile is `verified`.
- Every response is a hand-built projection — never a raw database object. A field you don't see documented here is not exposed.

---

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Liveness check |
| GET | `/api/v1/businesses/:idOrSlug` | One business profile (by `id` or `slug`) |
| GET | `/api/v1/businesses/:idOrSlug/stories/:storyId` | One patient story (dedicated interview page) |
| GET | `/api/v1/businesses` | Filtered, paginated list of profiles |
| GET | `/api/v1/verticals` | All verticals with counts (hub pages) |
| GET | `/api/v1/sitemap/businesses` | Lean slug feed for XML sitemaps |

### Response envelopes
- Single business: `{ "data": <Business> }`
- Single story: `{ "data": <Story> }`
- List: `{ "items": [<Business>, …], "page": 1, "page_size": 20, "total": 4213 }`
- Verticals: `{ "items": [<Vertical>, …], "total": 245 }`
- Sitemap: `{ "items": [<SitemapEntry>, …], "page": 1, "page_size": 1000, "total": 201432 }`

### Query params
- **`/api/v1/businesses`**: `vertical`, `city_slug`, `service`, `page` (default 1), `page_size` (default 20, max 100)
- **`/api/v1/sitemap/businesses`**: `vertical`, `city_slug`, `page` (default 1), `page_size` (default 1000, max 50000)

---

## The `Business` object — field by field

### Top level

| Field | Type | Always present? | Meaning |
|---|---|---|---|
| `id` | string | yes | Internal stable id (Mongo ObjectId as string). Works in the `/:idOrSlug` route. Use when you need an id that never changes. |
| `slug` | string | yes | **URL key.** Form: `city-name` (e.g. `new-york-jane-doe`), with `-2`/`-3` on name+city collisions. Unique. Use for `/[vertical]/[slug]` routes. |
| `status` | enum | yes | Lifecycle: `unclaimed` \| `pending` \| `verified` \| `suspended`. **Drives gating** (see below). `unclaimed` = public-record only; `verified` = provider claimed & verified; `suspended` = deactivated/removed from active display. |
| `vertical` | string | yes | Profession slug (NUCC classification), e.g. `dentist`, `chiropractor`, `family-medicine`. 245 possible values. Use for routing/filtering. |
| `entity` | object | yes | The business/account identity. See below. |
| `location` | object | yes | Address + geo. See below. |
| `contact` | object | yes | Website / phone / socials (email gated). See below. |
| `credentials` | array | yes | Registry identifiers (NPI, licence). Public record. See below. |
| `team` | array | yes | The doctors running this business. See below. May be empty for org-type records. |
| `services` | string[] | yes | Service/specialization slugs, e.g. `["general-practice","orthodontics"]`. Derived from the provider's NUCC specializations. May be empty. |
| `badge` | object | yes | Trust badge. See below. **Read `badge.verified` — never infer from `label`.** |
| `link_outs` | array | yes | Links to external platforms (Google/Yelp/etc). **No ratings or counts.** See below. |
| `media` | array | **only if `verified`** | Provider photos. Gated. |
| `interviews` | array | **only if `verified`** | Verified patient interviews. Gated. |
| `reviews` | object | **only if `verified`** | Provider-connected Google reviews. Gated. |
| `trust_score` | object | **only if `verified`** | Dokima trust score. Gated. |
| `trust` | object | **only if `verified`** | Verified-profile trust row (verified-since, last interview, identity/licence checks). Gated. See below. |

> **Gating rule (important):** if `status !== "verified"`, the keys `media`, `interviews`, `reviews`, `trust_score`, `trust`, `contact.email`, and each `team[].photo` / `team[].bio` are **not in the JSON at all**. Don't render placeholders for them on unclaimed profiles — their absence is the "sparse profile" state by design.

### `entity`

| Field | Type | Meaning |
|---|---|---|
| `name` | string | Display name. Individuals → `"First Last"`; organizations → legal business name. |
| `legal_name` | string | Registered legal name (orgs). Often same as `name`. |
| `kind` | enum | `individual` (solo practitioner) \| `practice` (organization) \| `firm` \| `business`. |

### `location`

| Field | Type | Meaning |
|---|---|---|
| `address_line` | string | Street address (practice location). |
| `locality` | string | City name (display). |
| `region` | string | State (2-letter, e.g. `NY`). |
| `postal_code` | string | ZIP. |
| `country` | string | Country code (`US`). |
| `city_slug` | string | Slugified city for filtering / location hub pages (e.g. `new-york`). |
| `geo` | GeoJSON \| null | `{ "type": "Point", "coordinates": [lng, lat] }` for maps. Often `null` until geocoded. |
| `google_place_id` | string \| null | Google Place id — **join key only** (no Places content stored). Use to build a Google Maps embed/link. |

### `contact`

| Field | Type | Meaning |
|---|---|---|
| `website` | string \| null | Provider's own website. |
| `phone` | string | Practice phone (as filed with NPPES; not formatted). |
| `email` | string | **Gated** — present only when `verified`. |
| `socials` | object | Map of network → URL, e.g. `{ "instagram": "https://…", "facebook": "https://…" }`. `{}` if none. Keys: `instagram`, `facebook`, `x`, `linkedin`, `youtube`, `tiktok`. |

### `credentials[]` (and `team[].credentials[]`)

| Field | Type | Meaning |
|---|---|---|
| `registry` | enum | `nppes` (the NPI) \| `state_license` (self-reported licence from NPPES) \| `nysed` (future board-verified). |
| `kind` | enum | `npi` \| `license`. |
| `value` | string | The identifier — the 10-digit NPI, or the licence number. |
| `status` | string | `active` (NPI) or `self_reported` (state licence, not yet board-verified). |
| `issued_year` | number | Year the credential was issued (e.g. `2008`). May be absent. |
| `jurisdiction` | string | State for a licence (e.g. `NY`). Present on `state_license` only. |
| `disciplinary` | array | Disciplinary records; currently `[]` (populated by future board enrichment). |
| `verified_at` | ISO date | When Dokima last checked this against the source. Show as the "verified on" date. |
| `source` | string | Provenance tag (`nppes`, …). |
| `source_url` | string | Link to the authoritative record (e.g. the NPI registry page). |

> **Note on the licence:** `state_license` with `status: "self_reported"` means the number came from NPPES self-report, **not** an independent board check. Don't present it as "verified licence" — that's a later step.

### `team[]`

Each entry is a doctor/staff member running the business.

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Stable id for the team member. |
| `name` | string | Person's name. |
| `title` | string | Credential text (e.g. `DDS`, `DMD`, `MD`). May be absent. |
| `role` | enum | `owner` \| `dentist` \| `hygienist` \| `staff`. |
| `credentials` | array | That person's NPI/licence — same shape as top-level `credentials`. |
| `photo` | object | **Gated** — `{ url, source, licensed_at, caption }`. Present only when `verified`. |
| `bio` | string | **Gated** — provider-supplied bio. Present only when `verified`. |

### `badge`

| Field | Type | Meaning |
|---|---|---|
| `verified` | boolean | **The authoritative flag.** `false` on unclaimed, `true` on verified. Drive the UI from this, not from `label`. |
| `label` | string | Human text: `"Licence on file · Unclaimed"` or `"Verified practice"`. |
| `source` | string | What was checked (`nppes`). |
| `checked_at` | ISO date | When it was checked. Show as e.g. "Checked Jun 8, 2026". |

> The badge **never implies quality or endorsement** — only that a licence is on file (unclaimed) or that licence + owner identity were verified (verified). Copy should reflect that.

### `link_outs[]`

Always four entries, in order: `google`, `yelp`, `healthgrades`, `zocdoc`.

| Field | Type | Meaning |
|---|---|---|
| `platform` | enum | `google` \| `yelp` \| `healthgrades` \| `zocdoc`. |
| `url` | string | Deep/search link to that platform for this business. **Carries no rating or count.** |
| `attribution` | string | **Google only** — text you must display next to the Google link (required by Google's terms). |

### `media[]` — gated (verified only)

Gallery items — **photos and clinic videos in one array**, distinguished by `media_type`.

| Field | Type | Present on | Meaning |
|---|---|---|---|
| `media_type` | enum | all | `image` \| `video`. Defaults to `image` (legacy items without the field are images). |
| `url` | string | all | For an image, the image itself. For a video, the **poster/thumbnail** image (render this as the tile). |
| `video_url` | string | video only | The playable file (e.g. an R2 `.mp4`). Play this when the user clicks a `video` tile. |
| `provider` | string | video only | `r2` \| `youtube` \| `mux`. Tells you whether to use a `<video>` tag (`r2`) or an embed. |
| `source` | enum | all | `owner_upload` \| `gbp_import` (provenance). |
| `caption` | string | optional | Caption / alt text. |

> Rendering: iterate `media[]`, always show `url` as the tile image; if `media_type === "video"`, overlay a play control and use `video_url` on click.

### `interviews[]` — gated (verified only)

The **latest 5** non-withdrawn interviews, newest first by `interview_date`. Withdrawn ones are filtered out server-side. This is the *summary* shape shown on the profile; the full patient-story page uses the [`Story`](#the-story-object--dedicated-patient-story-page) object below.

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Interview id (Mongo sub-doc `_id` when present). |
| `provider` | string | Video host: `youtube` \| `r2` \| `mux`. |
| `video_id` | string | Provider video id (e.g. YouTube id). |
| `video_url` | string | Canonical video URL. |
| `embed_url` | string | Embeddable player URL (for iframe embeds). |
| `thumbnail` | string | Poster image URL. |
| `duration` | string | Display length, e.g. `"4:12"` (string, not seconds). |
| `title` | string | Interview title. |
| `patient_name` | string | Interviewee display name. |
| `treatment` | string | Treatment label, e.g. `Porcelain Veneers`. |
| `treatment_detail` | string | Longer treatment description. |
| `quote` | string | Hero pull-quote. |
| `rating` | number | Patient rating (1–5). |
| `interview_date` | ISO date | When the interview took place. |
| `interviewed_by` | string | Who conducted it, e.g. `Dokima Team`. |
| `business_present` | boolean | Whether the provider was present during the interview. |
| `editing` | string | Editing disclosure, e.g. `Minimal (filler words only)`. |
| `verification_id` | string | **Stable public id** for this interview — also the `:storyId` used by the story endpoint. |

### `reviews` — gated (verified only)

`{ "google": { "rating": 4.8, "count": 120, "via": "gbp_oauth", "attribution": "Data from Google, connected by the provider." } }`
Provider-connected Google data only (never a blended cross-platform rating). Display the `attribution`.

### `trust_score` — gated (verified only)

`{ "value": 87, "computed_at": "…", "breakdown": { … } }` — computed only from credentials, interviews, and provider-consented reviews.

### `trust` — gated (verified only)

The row of trust signals shown on a verified profile ("Verified since May 2023", "Last interview 12 days ago", "Identity verified", "License verified").

| Field | Type | Meaning |
|---|---|---|
| `verified_since` | ISO date \| null | `claim.verified_at` — when the claim was completed. `null` if a `verified` record has no claim date on file. |
| `last_interview_at` | ISO date \| null | `published_at` of the most recently published (non-withdrawn) interview. `null` if there are none. |
| `identity_verified` | boolean | `true` once the claim has been completed (`verified_since` is set) — identity is checked as part of that flow. |
| `license_verified` | boolean | `true` if any `license`-kind credential carries `verified_at` (an independent board check, not the NPPES self-report). |

> Nothing writes `verified_at` on a credential automatically today — it's set by ops once a licence is independently confirmed (e.g. against NYSED). Same for `claim.verified_at` on records without a claim/onboarding flow yet — both are direct data updates until that flow exists.

---

## The `Story` object — dedicated patient-story page

`GET /api/v1/businesses/:idOrSlug/stories/:storyId`

Everything one patient-story page needs: the interview itself **plus** the business context for the breadcrumb, location line, "Treated by" card, and the Book/Trust-Profile CTAs. Returns `{ "data": <Story> }`.

**Path params**
- `:idOrSlug` — business `slug` or `id` (e.g. `smiles-dental-nyc`).
- `:storyId` — the interview's **`verification_id`** (e.g. `DKM-9F7A-3821`). The Mongo sub-doc `_id` is also accepted when present. The `id` field in the response is the value to use here.

**Errors (all return `404 { "error": … }`)**
- Business not found.
- Business is not `verified` (stories are gated exactly like `interviews`).
- Story id doesn't match a non-withdrawn interview on that business.

**Absent-field rule** is the same as everywhere else: optional fields you don't see are simply not available. Array fields (`highlights`, `gallery`, `key_moments`, `pull_quotes`) are **always present** but may be empty `[]`.

### Example response (fully populated)

```json
{
  "data": {
    "id": "DKM-9F7A-3821",
    "title": "Sarah M.'s Porcelain Veneers Story",
    "provider": "youtube",
    "video_id": "q4HVO4yjaKg",
    "video_url": "https://www.youtube.com/watch?v=q4HVO4yjaKg",
    "embed_url": "https://www.youtube.com/embed/q4HVO4yjaKg",
    "thumbnail": "https://media.dokima.co/…/poster.jpg",
    "duration": "4:12",
    "patient_name": "Sarah M.",
    "patient_photo": "https://media.dokima.co/…/sarah.jpg",
    "patient_verified": true,
    "treatment": "Porcelain Veneers",
    "treatment_detail": "Cosmetic veneers on the upper front teeth.",
    "story": "Sarah spent months researching cosmetic dentists before committing to veneers…",
    "quote": "I visited three cosmetic dentists before choosing Smile Dental. I wanted to be sure.",
    "rating": 5,
    "highlights": ["Honest communication", "Natural-looking result", "No pressure to commit", "Comfortable experience"],
    "interview_date": "2026-06-24T00:00:00.000Z",
    "interviewed_by": "Dokima Team",
    "business_present": false,
    "editing": "Minimal (filler words only)",
    "verification_id": "DKM-9F7A-3821",
    "treated_by": { "name": "Dr. Sarah Williams, DDS", "title": "Cosmetic Dentist", "photo": "https://media.dokima.co/…/dr-williams.jpg" },
    "gallery": [
      { "url": "https://media.dokima.co/…/before.jpg", "label": "Before" },
      { "url": "https://media.dokima.co/…/after.jpg", "label": "After" }
    ],
    "key_moments": [
      { "time": "0:00", "seconds": 0, "label": "Why I was nervous about veneers" },
      { "time": "1:52", "seconds": 112, "label": "The consultation that won me over" }
    ],
    "pull_quotes": [
      { "text": "They walked me through every option before I committed. Nobody rushed me.", "label": "ON THE CONSULTATION" },
      { "text": "Six weeks later I still catch myself smiling in the mirror.", "label": "ON THE RESULT" }
    ],
    "business": {
      "id": "6a5a3294ee309169fa7f7353",
      "slug": "smiles-dental-nyc",
      "name": "Park Smiles Dental NYC",
      "vertical": "dentist",
      "location": { "address_line": "1175 Park Ave", "locality": "New York", "region": "NY", "postal_code": "10128", "country": "US", "city_slug": "new-york" },
      "contact": { "website": "https://…", "phone": "9292093936" },
      "verified": true
    }
  }
}
```

### Story — top level

| Field | Type | Always present? | Meaning / screenshot mapping |
|---|---|---|---|
| `id` | string | yes | The story's stable id (= `verification_id`). Use in the `:storyId` route and for `Share`/canonical URLs. |
| `title` | string | yes | Page H1, e.g. `Sarah M.'s Porcelain Veneers Story`. |
| `provider` | string | opt | Video host: `youtube` \| `r2` \| `mux`. Decides `<video>` vs embed. |
| `video_id` | string | opt | Provider video id. |
| `video_url` | string | opt | Canonical video URL. |
| `embed_url` | string | opt | Embeddable player URL (iframe). |
| `thumbnail` | string | opt | Poster frame for the player. |
| `duration` | string | opt | Player badge + "Interview Length", e.g. `"4:12"`. |
| `patient_name` | string | opt | Patient label under the player, e.g. `Sarah M.`. |
| `patient_photo` | string | opt | Patient avatar. |
| `patient_verified` | boolean | yes | Drives the "Verified Patient" tick. |
| `treatment` | string | opt | Treatment chip + "Treatment" row, e.g. `Porcelain Veneers`. |
| `treatment_detail` | string | opt | Longer treatment description. |
| `story` | string | opt | The "About this story" narrative paragraph. |
| `quote` | string | opt | The hero pull-quote under the title. |
| `rating` | number | opt | Patient rating (1–5). |
| `highlights` | string[] | yes (may be `[]`) | The theme chips, e.g. `["Honest communication", "Natural-looking result"]`. |
| `interview_date` | ISO date | opt | "Interviewed June 2026" + "Interview Date" row. |
| `interviewed_by` | string | opt | "Interviewed By" row, e.g. `Dokima Team`. |
| `business_present` | boolean | opt | "Business Present" row (render Yes/No). |
| `editing` | string | opt | "Editing" row, e.g. `Minimal (filler words only)`. |
| `verification_id` | string | opt | "Verification ID" row (same value as `id`). |
| `treated_by` | object | opt | "Treated by" card. See below. |
| `gallery` | array | yes (may be `[]`) | "Photo Gallery" items. See below. |
| `key_moments` | array | yes (may be `[]`) | "Key moments" jump list. See below. |
| `pull_quotes` | array | yes (may be `[]`) | The labelled quote cards at the bottom. See below. |
| `business` | object | yes | Context for breadcrumb, location, CTAs. See below. |

### `treated_by`

| Field | Type | Meaning |
|---|---|---|
| `name` | string | Clinician name, e.g. `Dr. Sarah Williams, DDS`. |
| `title` | string | Role, e.g. `Cosmetic Dentist`. |
| `photo` | string | Headshot URL. |

> Falls back to the business's first `team[]` member when the interview has no explicit `treated_by`. The card's "View provider profile" link should point at `business.slug`.

### `gallery[]`

| Field | Type | Meaning |
|---|---|---|
| `url` | string | Image URL. |
| `label` | string | Tile label, e.g. `Before`, `After`, `During Treatment`. |
| `caption` | string | Optional longer caption / alt text. |

### `key_moments[]`

| Field | Type | Meaning |
|---|---|---|
| `time` | string | Display timestamp, e.g. `"1:52"`. |
| `seconds` | number | Seek target in seconds (use to jump the player), e.g. `112`. |
| `label` | string | Moment title, e.g. `The consultation that won me over`. |

### `pull_quotes[]`

| Field | Type | Meaning |
|---|---|---|
| `text` | string | The quote. |
| `label` | string | Context label, e.g. `ON THE CONSULTATION`, `ON THE RESULT`. |

### `business` (context block)

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Business id. |
| `slug` | string | For the breadcrumb link + "View Trust Profile" / "View provider profile" CTAs. |
| `name` | string | Business name for the breadcrumb, e.g. `Park Smiles Dental NYC`. |
| `vertical` | string | Vertical slug. |
| `location` | object | Same shape as `Business.location` — use for the "Manhattan, New York, NY" line and map. |
| `contact` | object | `{ website, phone }` — for the "Book Consultation" / "Call Practice" CTAs. |
| `verified` | boolean | Always `true` here (stories only exist on verified profiles). |

> The "Why you can trust this" panel is static marketing copy — it is **not** returned by the API; hard-code it on the frontend.

---

## Other objects

### `Vertical` (from `/api/v1/verticals`)

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Vertical slug (use in `?vertical=` and routes). |
| `label` | string | Human label (e.g. `Dentist`). |
| `service_count` | number | How many services in this vertical's vocabulary. |
| `business_count` | number | Live businesses in this vertical. Sort hub pages by this. |

### `SitemapEntry` (from `/api/v1/sitemap/businesses`)

| Field | Type | Meaning |
|---|---|---|
| `slug` | string | Profile URL key. |
| `vertical` | string | Vertical slug. |
| `city_slug` | string | City slug. |
| `updated_at` | ISO date | Use as `<lastmod>` in the sitemap. |

---

## Enum quick reference

- **`status`**: `unclaimed`, `pending`, `verified`, `suspended`
- **`entity.kind`**: `individual`, `practice`, `firm`, `business`
- **`credentials.registry`**: `nppes`, `state_license`, `nysed`
- **`credentials.kind`**: `npi`, `license`
- **`team.role`**: `owner`, `dentist`, `hygienist`, `staff`
- **`media.source` / `photo.source`**: `owner_upload`, `gbp_import`
- **`media.media_type`**: `image`, `video`
- **`media.provider` / `interviews.provider` / `Story.provider`**: `r2`, `youtube`, `mux`
- **`link_outs.platform`**: `google`, `yelp`, `healthgrades`, `zocdoc`

## Errors

`{ "error": { "message": "Business not found: …" } }` with HTTP `404` (not found), `400` (bad input), `500` (server).
