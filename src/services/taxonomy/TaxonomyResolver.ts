import taxonomyMap from '../../config/taxonomyMap.json';

/** A resolved taxonomy entry (shape mirrors the generated map). */
export interface TaxonomyEntry {
  vertical: string;
  grouping: string;
  classification: string;
  specialization: string;
  service?: string;
}

/** Vertical used when a taxonomy code isn't in the NUCC map. */
export const UNKNOWN_VERTICAL = 'other';

/**
 * Resolves NPPES taxonomy codes to a vertical using the committed NUCC map.
 *
 * `vertical` = the taxonomy's Classification (e.g. Dentist → "dentist"); the
 * Specialization is exposed as a service. This is the one place a code becomes a
 * vertical, so ingest never hardcodes a vertical again.
 */
export class TaxonomyResolver {
  private static readonly _map = taxonomyMap as Record<string, TaxonomyEntry>;

  /** Looks up a single taxonomy code. */
  public static lookup(code: string): TaxonomyEntry | undefined {
    return this._map[(code || '').trim()];
  }

  /** The vertical for a code, or `other` when unmapped. */
  public static verticalFor(code: string): string {
    return this.lookup(code)?.vertical || UNKNOWN_VERTICAL;
  }

  /**
   * Resolves a provider's full taxonomy picture from all their taxonomy codes.
   *
   * The vertical comes from the primary taxonomy (the code flagged with the
   * primary switch, else the first present). Services are the slugified
   * specializations across every taxonomy the provider holds.
   */
  public static resolveProvider(
    taxonomies: Array<{ code: string; primary: boolean }>,
  ): { vertical: string; grouping?: string; primaryCode?: string; services: string[] } {
    const present = taxonomies.filter((t) => t.code);
    if (!present.length) return { vertical: UNKNOWN_VERTICAL, services: [] };

    const primary = present.find((t) => t.primary) || present[0];
    const primaryEntry = this.lookup(primary.code);

    // Collect distinct services from every taxonomy the provider holds.
    const services = Array.from(
      new Set(
        present
          .map((t) => this.lookup(t.code)?.service)
          .filter((s): s is string => Boolean(s)),
      ),
    );

    return {
      vertical: primaryEntry?.vertical || UNKNOWN_VERTICAL,
      grouping: primaryEntry?.grouping,
      primaryCode: primary.code,
      services,
    };
  }
}
