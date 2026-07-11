import { model, Schema } from 'mongoose';

/**
 * `external_cache` — TTL-enforced (§7.3, CR-3).
 *
 * Any third-party data with a retention limit (Google Places, Yelp) lives here
 * and is removed automatically by MongoDB's TTL monitor — retention becomes a
 * database property, not a cron job. This content never touches `businesses`.
 */
export interface IExternalCache {
  business_id?: Schema.Types.ObjectId;
  source: 'google_places' | 'yelp';
  payload: Record<string, unknown>;
  fetched_at: Date;
  expires_at: Date;
}

const externalCacheSchema = new Schema<IExternalCache>(
  {
    business_id: { type: Schema.Types.ObjectId, ref: 'Business' },
    source: { type: String, enum: ['google_places', 'yelp'], required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    fetched_at: { type: Date, default: Date.now },
    expires_at: { type: Date, required: true },
  },
  { collection: 'external_cache' },
);

// TTL: documents are purged once `expires_at` passes (expireAfterSeconds: 0).
externalCacheSchema.index({ expires_at: 1 }, { expireAfterSeconds: 0 });

export const ExternalCache = model<IExternalCache>('ExternalCache', externalCacheSchema);
