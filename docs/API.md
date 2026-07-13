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
| GET | `/api/v1/businesses` | Filtered, paginated list of profiles |
| GET | `/api/v1/verticals` | All verticals with counts (hub pages) |
| GET | `/api/v1/sitemap/businesses` | Lean slug feed for XML sitemaps |

### Response envelopes
- Single business: `{ "data": <Business> }`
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

`{ url, source, caption }` — `source` is `owner_upload` or `gbp_import`.

### `interviews[]` — gated (verified only)

Withdrawn interviews are already filtered out server-side.

| Field | Type | Meaning |
|---|---|---|
| `id` | string | Interview id. |
| `title` | string | Interview title. |
| `description` | string | Summary/description. |
| `recorded_at` | ISO date | When recorded. |
| `published_at` | ISO date | When published. |
| `duration_sec` | number | Length in seconds. |
| `video` | object | `{ url, thumbnail_url, provider }` (provider e.g. `mux`, `s3`, `youtube`). |
| `transcript_url` | string | Link to transcript. |
| `interviewee` | object | `{ display_name, verified_patient: boolean }`. |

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
- **`link_outs.platform`**: `google`, `yelp`, `healthgrades`, `zocdoc`

## Errors

`{ "error": { "message": "Business not found: …" } }` with HTTP `404` (not found), `400` (bad input), `500` (server).
