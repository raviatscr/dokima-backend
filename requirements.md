# Dokima — Requirements Specification

**Version:** 0.1 (draft)
**Owner:** Ravi / Score Digital LLC
**Date:** 11 July 2026
**Status:** Pre-build. For internal alignment and YC F26 application (deadline 27 July 2026).

---

## 1. Overview

Dokima is a permissioned trust layer for licensed service providers. It publishes a verified profile for each provider, built from three inputs: public credential records, provider-consented platform data, and Dokima's own first-party patient/client interviews.

**Launch vertical:** dentists, New York City (in future it will be for other professions like lawyers, doctors, plumbers etc.).
**Architecture requirement:** vertical-agnostic from day one. Adding a vertical must cost one config document plus one registry adapter — no schema migration.

### 1.1 The core distinction

Every profile exists in one of two states. The boundary between them is consent, and it is also the boundary of what Dokima may legally store and display.

|                   | **Unclaimed**                    | **Claimed / Verified**                  |
| ----------------- | -------------------------------- | --------------------------------------- |
| Data basis        | Public record only               | Public record + provider-consented data |
| Credentials       | Yes                              | Yes                                     |
| Contact, services | Yes                              | Yes                                     |
| Photos            | **No**                           | Yes (provider-supplied)                 |
| Review data       | Link-out only, no figures stored | Yes, via provider OAuth                 |
| Interviews        | No                               | Yes                                     |
| Trust score       | No                               | Yes                                     |

The gap between these two states is the product's growth loop: a provider landing on their sparse unclaimed profile has a direct incentive to claim it.

### 1.2 Non-goals for v1

- Not a review aggregator. Dokima does not compute or display a blended star rating across third-party platforms.
- Not a booking or scheduling product.
- Not a consumer marketplace with transactions.
- Not multi-vertical at launch (multi-vertical _ready_, single-vertical _live_).

---

## 2. Product principles

**P1 — Consent is the architecture, not a policy.** Rich data exists only where a provider granted it. This is enforced in the render layer, not by convention.

**P2 — Every claim on a profile must be traceable to a source.** Provenance is a field-level property, stored, and surfaceable to the user.

**P3 — "Verified" means something specific and stated.** The badge names exactly what was checked, by whom, and when. It never implies quality, endorsement, or a judgement Dokima did not make.

**P4 — Photos trace to "the provider gave it to us" or "we paid for it."** No other origin ships.

**P5 — The interviews are the moat.** Credentials are commoditisable; consented reviews are replicable; first-party verified interviews are not.

---

## 3. Data sources and their constraints

These are hard requirements, not guidance. Each maps to an enforcement mechanism in §6.

### 3.1 Permanent, storable, ownable

| Source                                       | Content                                                 | Basis                                                   |
| -------------------------------------------- | ------------------------------------------------------- | ------------------------------------------------------- |
| NPPES NPI Registry                           | Name, address, phone, taxonomy, NPI                     | Public domain, bulk download                            |
| NYSED Office of the Professions              | Licence number, status, issue date, disciplinary record | Public record / FOIL                                    |
| Provider's own website (crawl)               | Website URL, socials, service list                      | Facts, not expression. No images, no verbatim bio text. |
| Provider uploads                             | Photos, media                                           | Licence granted in Dokima ToS at upload                 |
| Google Business Profile API (provider OAuth) | Reviews, ratings, media owned by the provider           | Provider-authorised access to their own data            |
| Dokima interviews                            | Video, transcript, consent record                       | First-party                                             |

### 3.2 Display-only — must never persist

| Source                 | Constraint                                                                                                                                                                                                                                                      | Enforcement                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| Google Places API      | Content may not be cached or stored. `place_id` is the only exempt field. Attribution (Google logo + author attributions) required on display. Public ToU/privacy policy must incorporate Google's. Places content must not be used alongside a non-Google map. | TTL collection, §7.3                 |
| Yelp Places/Fusion API | Content may not be stored beyond 24h (business IDs exempt, back-end matching only). May **not** be blended with other sources into an aggregate rating. Must link directly back to the Yelp business page whenever ratings or counts are shown.                 | TTL collection + no-blend rule, §6.5 |

### 3.3 No path without a partnership

Healthgrades, Zocdoc — no public API, ToS prohibits scraping. **v1 treatment: link-out only, no figures displayed or stored.** Revisit via BD.

### 3.4 Open item

Yelp's API restrictions list bars use "in connection with … professional services regulated by state licensing regimes." Dentistry is state-licensed. Interpretation is ambiguous. **Requirement: obtain written clarification from api@yelp.com before any Yelp integration ships.** Until then, Yelp is link-out only with no API dependency.

---

## 4. Personas

**Provider (dentist / practice owner).** Wants control of how their practice appears, and a credible differentiator against competitors. Motivated by: an unflattering-because-empty unclaimed profile, and a badge worth displaying.

**Consumer (prospective patient).** Wants a signal that isn't gameable. Star ratings are noise; a verified licence plus real patient interviews is signal.

**Dokima operator.** Runs ingest, verification, interview capture, disputes. v1 is manual-heavy by design.

---

## 5. Functional requirements

### 5.1 Ingest — FR-100

- **FR-101** System ingests the NPPES bulk file, filters by dentist taxonomy codes (`1223*`) and NYC ZIP codes, and creates one `provider` document per NPI.
- **FR-102** Ingest is idempotent. Re-running upserts on `(credentials.registry, credentials.value)` without duplicating.
- **FR-103** System enriches each provider with NYSED licence status, issue date, and disciplinary record.
- **FR-104** System resolves each provider's website URL and stores it. Resolution may use Google Places (`place_id` retained; nothing else).
- **FR-105** System crawls the provider's own site for services and social links. Respects `robots.txt`. Never authenticates, never bypasses a paywall or login. Extracts facts only — no images, no verbatim prose.
- **FR-106** All ingested providers are created with `status: "unclaimed"`.

### 5.2 Unclaimed profile — FR-200

- **FR-201** Renders: name, address, phone, specialty, NPI, licence status, licence issue year, disciplinary record, website, socials, services.
- **FR-202** Renders a "Licence verified · Unclaimed" badge, with the checking source and date stated.
- **FR-203** Renders **no** photos. Empty state reads as an invitation to claim.
- **FR-204** Renders **no** review figures, no star ratings, no trust score.
- **FR-205** Renders link-outs to Google, Yelp, Healthgrades, Zocdoc. Links carry no ratings or counts.
- **FR-206** Renders a prominent "Claim this profile" CTA.
- **FR-207** May render a Google Maps embed for location. May not render a photo from any external source.
- **FR-208** Is publicly indexable (this is the SEO/AEO surface).

### 5.3 Claim and verification flow — FR-300

- **FR-301** Provider initiates a claim from the unclaimed profile.
- **FR-302** System verifies the claimant controls the practice. Method: email at practice domain, or phone callback to the NPPES-listed number. (v1 may run this manually.)
- **FR-303** System verifies the claimant's identity against the credential on file.
- **FR-304** Provider may connect Google Business Profile via OAuth. On connect, system imports their reviews and their GBP media. Both are provider-owned and provider-authorised — storable.
- **FR-305** Provider may upload photos directly. Upload flow presents and records acceptance of a licence grant (§8.2).
- **FR-306** On successful verification, `status` transitions to `verified` and `claim.verified_at` is set.
- **FR-307** Verification is time-bound. Credentials are re-checked against the registry on a schedule (§6.4).

### 5.4 Verified profile — FR-400

- **FR-401** Renders everything in FR-201, plus: photos, Dokima trust score, verified interviews, provider-connected Google review data.
- **FR-402** The "Verified practice" badge states precisely what was verified: licence status, issuing registry, years licensed, owner identity confirmation, and the verification date.
- **FR-403** Google review data is labelled as connected by the provider via Google Business Profile, with a link out to Google.
- **FR-404** Yelp, Healthgrades, Zocdoc appear as link-outs only, with a stated reason (data hosted on those platforms; not stored or blended).
- **FR-405** Photos are captioned with their origin (provider-uploaded / imported from the provider's Google profile).
- **FR-406** A "Report an issue" link is present on every profile (§5.7).

### 5.5 Trust score — FR-500

- **FR-501** The trust score is computed **only** from: credential verification, Dokima interviews, and provider-consented review data.
- **FR-502** The score must **not** take Yelp, Healthgrades, or Zocdoc data as an input, and must not be a blend of third-party star ratings from multiple sources.
- **FR-503** Weights are configured per vertical (§7.2).
- **FR-504** A public methodology page explains the calculation. Every profile links to it.
- **FR-505** The score is recomputed on any input change and stamped with `computed_at`.

### 5.6 Interviews — FR-600

- **FR-601** Operator records a structured video interview with a verified patient/client of the provider.
- **FR-602** System stores video, transcript, interview date, and an explicit consent record from the interviewee.
- **FR-603** Interviews render only on verified profiles.
- **FR-604** Interviewee may withdraw consent; withdrawal removes the interview and triggers a score recompute.

### 5.7 Dispute and correction — FR-700

- **FR-701** Any party may report an issue on any profile, claimed or not.
- **FR-702** Published SLA: acknowledge within 5 business days; correct or explain within 10 business days.
- **FR-703** A provider may request removal of their unclaimed profile. System honours the request. _(Legal counsel to confirm scope — see §11.)_
- **FR-704** All disputes and their resolutions are logged.

---

## 6. Compliance requirements

These are the requirements that must be enforced structurally, because they will otherwise be violated by accident six months from now.

- **CR-1 — Render gate.** If `status !== "verified"`, no field inside the `claim` sub-document renders. Single code path. No exceptions.
- **CR-2 — Provenance is mandatory.** Every stored field carries a source tag. A field with no provenance is a bug and must fail validation.
- **CR-3 — Retention is enforced by the database, not by a cron job.** Any third-party data with a retention limit lives in a TTL-indexed collection and never touches the `providers` collection. (§7.3)
- **CR-4 — Re-verification cadence.** Credentials are re-checked at least every 90 days. A profile displaying a stale credential is a liability. `verified_at` is displayed to the user.
- **CR-5 — No blended rating.** No aggregate rating may be computed across multiple third-party sources. Enforced in the scoring engine, not in the UI.
- **CR-6 — No image without a licence.** Upload and import are the only two paths by which an image may enter the system. There is no crawl path for images.
- **CR-7 — Attribution.** Any Google-sourced content displayed carries the required Google attribution. Public ToU and privacy policy incorporate Google's, as their terms require.

---

## 7. Data model (MongoDB)

### 7.1 `providers`

One collection for all verticals. `vertical` is the discriminator. Nothing vertical-specific exists at the root.

```js
{
  _id: ObjectId(),
  vertical: "dentist",              // dentist | lawyer | plumber | ...
  slug: "smile-dental-nyc",
  status: "unclaimed",              // unclaimed | pending | verified | suspended

  entity: {
    name, legal_name,
    kind: "practice"                // practice | firm | individual | business
  },

  location: {
    address_line, locality, region, postal_code, country,
    city_slug, area_slug,
    geo: { type: "Point", coordinates: [lng, lat] }
  },

  contact: { website, phone, email, socials: {} },

  // Polymorphic. All identifier-shaped data lives here — never at the root.
  credentials: [
    { registry, kind, value, status, issued, disciplinary: [],
      verified_at, source_url }
  ],

  // Polymorphic. Shape defined per vertical in `verticals.attribute_schema`.
  attributes: {},

  services: [],                     // vocabulary scoped by vertical

  // Universal. Gated on status === "verified" (CR-1).
  claim: {
    owner_user_id, verified_at, method,
    oauth: { google: { connected, scopes, refreshed_at } }
  },
  media:      [ { url, source, licensed_at, caption } ],   // source: owner_upload | gbp_import
  interviews: [ { id, recorded_at, video_url, transcript_url, consent_ref } ],
  reviews:    { google: { rating, count, synced_at, via: "gbp_oauth" } },

  external_refs: { google_place_id, yelp_business_id },    // join keys only — never content

  trust_score: { value, computed_at, breakdown: {} },

  created_at, updated_at
}
```

**Rationale, stated explicitly so it isn't undone later:**

- `npi` does **not** exist at the root. The moment it does, every `lawyer` document carries a dead field and a migration becomes necessary. All identifiers go in `credentials[]`.
- `credentials` is an **array with a discriminator**, not an object keyed by registry. This is indexable, and it lets one provider hold multiple credentials across multiple registries — needed as soon as a provider is licensed in two states.
- `external_refs` holds **join keys only**. `place_id` and Yelp `business_id` are the only third-party values exempt from retention limits. No third-party content ever lands here.

### 7.2 `verticals` — config, not code

```js
{
  _id: "plumber",
  label: "Plumber",
  entity_kind: "business",
  registries: ["nyc_dob"],
  attribute_schema: { /* JSON Schema, validates providers.attributes */ },
  service_vocabulary: [],
  display: {
    credential_fields: [ { label, path } ],
    hero: "trade"
  },
  trust_weights: { credentials: 0.3, interviews: 0.5, reviews: 0.2 }
}
```

**Adding a vertical = insert one document + write one adapter. Zero migration on `providers`.**

### 7.3 `external_cache` — TTL-enforced

```js
db.external_cache.createIndex({ expires_at: 1 }, { expireAfterSeconds: 0 });
// { provider_id, source: "google_places" | "yelp", payload, fetched_at, expires_at }
```

Retention policy becomes a database property. Satisfies CR-3.

### 7.4 Indexes

```js
{ slug: 1 }                                            // unique
{ vertical: 1, "location.city_slug": 1, status: 1 }    // primary listing query
{ vertical: 1, services: 1, "location.city_slug": 1 }  // faceted browse
{ "location.geo": "2dsphere" }
{ "credentials.registry": 1, "credentials.value": 1 }  // idempotent upsert key (FR-102)
```

If sharding is ever needed, `{ vertical: 1, "location.city_slug": 1 }` is the shard key and is already in place.

---

## 8. Interfaces

### 8.1 Registry adapter

```ts
interface RegistryAdapter {
  id: string;
  bulkIngest?(): AsyncIterable<ProviderSeed>; // NPPES only; most registries lack this
  verify(identifier: string): Promise<Credential>;
  reverify(cred: Credential): Promise<Credential>;
}
```

Registries without bulk access are `verify()`-only and are driven by the claim flow: the provider supplies their licence number, the adapter checks it. This distinction does not touch the schema.

**v1 adapters:** `nppes`, `nysed`.

### 8.2 Photo licence grant

Upload and GBP-import flows must present and record acceptance of a non-exclusive, worldwide, royalty-free licence for Dokima to display the media on the provider's profile and in Dokima marketing. Acceptance is stored as `media[].licensed_at`.

---

## 9. Non-functional requirements

- **NFR-1** Unclaimed profiles are server-rendered and indexable. This is the acquisition surface.
- **NFR-2** No third-party content with a retention limit is served from a persistent store.
- **NFR-3** Every credential display carries a visible `verified_at` date.
- **NFR-4** Public methodology page and dispute policy are live before the first profile is published.
- **NFR-5** Google OAuth tokens are encrypted at rest; refresh handled server-side.

---

## 10. Scope for 27 July (YC F26)

The database is a weekend. The consent loop is the company. Priorities are ordered accordingly.

| #   | Deliverable                                                               | Est.      |
| --- | ------------------------------------------------------------------------- | --------- |
| 1   | Schema implemented — polymorphic, adapter-shaped, vertical-ready          | 0.5 day   |
| 2   | NPPES + NYSED ingest for NYC dentists. Idempotent. Then stop touching it. | 1 day     |
| 3   | Unclaimed profile page, public, indexable                                 | 1–2 days  |
| 4   | Claim flow end to end: identity check → GBP OAuth → photo upload          | 3–4 days  |
| 5   | **5–10 practices actually claimed, with real interviews recorded**        | remainder |
| 6   | Methodology page + dispute policy                                         | 0.5 day   |

**The demo is item 5.** Five verified profiles with real patient interviews is a working loop. Five thousand empty unclaimed profiles is a directory nobody asked for.

### Positioning

_"The trust layer for licensed professionals — starting with the 1.2M healthcare providers who already share a national registry."_

The expansion argument is the strongest asset in this plan and should lead the application. NPPES is not a dentist registry — it is the registry for every licensed healthcare provider in the US, keyed on a single taxonomy field. Vertical #2 (dermatologists, PTs, chiropractors, optometrists, mental health) costs a taxonomy code, not a new integration. Non-healthcare verticals cost more: lawyers have no national registry — 50+ separate state bars — which is precisely why they are not vertical #2.

---

## 11. Open questions

1. **Yelp §5(p) clarification.** Does the "professional services regulated by state licensing regimes" restriction bar Dokima's use case? Written answer required from api@yelp.com before any Yelp API dependency ships.
2. **Unclaimed profile removal (FR-703).** What is the obligation, and what is the policy? Needs counsel.
3. **Defamation / trust score exposure.** Dokima publishes a score about named licensed professionals. Methodology disclosure, dispute SLA, and correction process are the mitigations. Counsel to review before launch.
4. **Interview authenticity.** How is a patient verified as an actual patient of the practice? This is the integrity of the moat — a weak answer here undermines the entire product.
5. **Healthgrades / Zocdoc BD.** Is a data partnership realistic, and at what stage?

---

## 12. Disclaimer

This document records product and engineering requirements derived from a reading of publicly stated platform terms as of July 2026. It is not legal advice. Items in §11, and the compliance requirements in §6, warrant review by a US attorney with marketing/privacy and platform-terms experience before launch.
