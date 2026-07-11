import { Logger } from '../../core/logger';

/** A stored value that must carry a source tag. */
type ProvenanceEntry = { source?: unknown; source_url?: unknown; verified_at?: unknown };

/** The subset of a business document the validator inspects. */
export interface ProvenanceCandidate {
  credentials?: ProvenanceEntry[];
  team?: Array<ProvenanceEntry & { credentials?: ProvenanceEntry[] }>;
  media?: ProvenanceEntry[];
}

/**
 * CR-2 — Provenance is mandatory.
 *
 * Every stored fact must trace to a source. A credential, team member, or media
 * item lacking a source tag (`source` / `source_url` / `verified_at`) is a bug,
 * and this validator makes it a validation failure rather than a silent write.
 *
 * Wired into the Business model's `pre('validate')` hook so no code path — now or
 * later — can persist an unattributed fact.
 */
export class ProvenanceValidator {
  private static readonly _logger = Logger.for('ProvenanceValidator');

  /** A value carries provenance if any recognised source tag is present. */
  public static hasProvenance(entry: ProvenanceEntry): boolean {
    return Boolean(entry?.source || entry?.source_url || entry?.verified_at);
  }

  /**
   * Collects provenance violations across a business document. Returns a list of
   * human-readable field paths that are missing a source tag; empty means valid.
   *
   * Accepts a loosely-typed document so the model's `pre('validate')` hook can pass
   * `this` without fighting Mongoose's index signatures.
   */
  public static findViolations(doc: ProvenanceCandidate): string[] {
    const violations: string[] = [];

    (doc.credentials || []).forEach((cred, i) => {
      if (!this.hasProvenance(cred)) violations.push(`credentials[${i}]`);
    });

    (doc.team || []).forEach((member, i) => {
      if (!this.hasProvenance(member)) violations.push(`team[${i}]`);
      (member.credentials || []).forEach((cred, j) => {
        if (!this.hasProvenance(cred)) violations.push(`team[${i}].credentials[${j}]`);
      });
    });

    (doc.media || []).forEach((item, i) => {
      if (!this.hasProvenance(item)) violations.push(`media[${i}]`);
    });

    if (violations.length) {
      this._logger.warn('findViolations', `Missing provenance: ${violations.join(', ')}`);
    }
    return violations;
  }
}
