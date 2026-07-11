/**
 * System-wide constants.
 *
 * Vertical-specific vocabularies live in the `verticals` config collection, not
 * here. This file holds only values that the ingest/runtime code needs before a
 * vertical document is loaded.
 */

/** The launch vertical. Discriminator value on every `businesses` document. */
export const DEFAULT_VERTICAL = 'dentist';

/** Business/account lifecycle states (§7.1). */
export enum BusinessStatus {
  Unclaimed = 'unclaimed',
  Pending = 'pending',
  Verified = 'verified',
  Suspended = 'suspended',
}

/** Registry identifiers used in `credentials[].registry`. */
export enum Registry {
  Nppes = 'nppes',
  Nysed = 'nysed',
  /** Self-reported state licence carried in NPPES (number + state), not yet board-verified. */
  StateLicense = 'state_license',
}

/** Provenance/source tags. Every stored field must trace to one of these (CR-2). */
export enum Source {
  Nppes = 'nppes',
  Nysed = 'nysed',
  WebsiteCrawl = 'website_crawl',
  GooglePlaces = 'google_places',
  OwnerUpload = 'owner_upload',
  GbpImport = 'gbp_import',
}

/** Team member roles within a business. */
export enum TeamRole {
  Owner = 'owner',
  Dentist = 'dentist',
  Hygienist = 'hygienist',
  Staff = 'staff',
}

/**
 * NPPES entity type codes.
 *  - "1" = individual provider (a single practitioner)
 *  - "2" = organization (a practice/business)
 */
export enum NppesEntityType {
  Individual = '1',
  Organization = '2',
}

/** Link-out targets shown on a profile. Never carry ratings/counts on unclaimed (FR-205). */
export const LINK_OUT_PLATFORMS = ['google', 'yelp', 'healthgrades', 'zocdoc'] as const;

/** Default page size for listing endpoints. */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
