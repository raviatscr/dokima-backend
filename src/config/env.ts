import dotenv from 'dotenv';

dotenv.config();

/**
 * Typed, validated environment configuration.
 *
 * Everything the app reads from `process.env` is funnelled through this class so
 * that a missing/invalid value fails loudly at boot rather than deep inside a
 * request or an ingest run.
 */
class Env {
  public readonly port: number;
  public readonly nodeEnv: string;
  public readonly mongoUri: string;
  public readonly nppesFile: string;
  public readonly googlePlacesKey: string;
  public readonly dentistTaxonomyPrefixes: string[];

  constructor() {
    this.port = this._int('PORT', 4000);
    this.nodeEnv = process.env.NODE_ENV || 'development';
    this.mongoUri = this._required('MONGO_URI', 'mongodb://127.0.0.1:27017/dokima');
    this.nppesFile = process.env.NPPES_FILE || './data/nppes/sample_dentists.csv';
    this.googlePlacesKey = process.env.GOOGLE_PLACES_KEY || '';
    this.dentistTaxonomyPrefixes = (process.env.DENTIST_TAXONOMY_PREFIXES || '1223')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
  }

  public get isProduction(): boolean {
    return this.nodeEnv === 'production';
  }

  // Reads a required value, falling back to a default outside production.
  private _required(key: string, fallback: string): string {
    const value = process.env[key];
    if (value && value.trim()) return value.trim();
    if (process.env.NODE_ENV === 'production') {
      throw new Error(`[Env] Missing required environment variable: ${key}`);
    }
    return fallback;
  }

  // Reads and parses an integer value, falling back to a default.
  private _int(key: string, fallback: number): number {
    const raw = process.env[key];
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isNaN(parsed)) {
      throw new Error(`[Env] Environment variable ${key} must be an integer, got: ${raw}`);
    }
    return parsed;
  }
}

export const env = new Env();
