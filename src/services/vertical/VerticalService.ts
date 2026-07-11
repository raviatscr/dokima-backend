import { BaseService } from '../../core/BaseService';
import { Business } from '../../models/Business.model';
import { Vertical } from '../../models/Vertical.model';

export interface VerticalSummary {
  id: string;
  label: string;
  service_count: number;
  business_count: number;
}

/**
 * Read model for verticals. Powers SEO hub/index pages: the list of live
 * verticals with how many businesses each has, so the frontend can build
 * `/[vertical]` landing pages and prioritise by volume.
 */
export class VerticalService extends BaseService {
  constructor() {
    super('VerticalService');
  }

  /** Every configured vertical joined with its live business count. */
  public async list(): Promise<VerticalSummary[]> {
    return this._guard('list', async () => {
      const [verticals, counts] = await Promise.all([
        Vertical.find().select('_id label service_vocabulary').lean(),
        Business.aggregate<{ _id: string; n: number }>([{ $group: { _id: '$vertical', n: { $sum: 1 } } }]),
      ]);

      const countByVertical = new Map(counts.map((c) => [c._id, c.n]));
      return verticals
        .map((v) => ({
          id: v._id,
          label: v.label,
          service_count: (v.service_vocabulary || []).length,
          business_count: countByVertical.get(v._id) || 0,
        }))
        .sort((a, b) => b.business_count - a.business_count);
    });
  }
}
