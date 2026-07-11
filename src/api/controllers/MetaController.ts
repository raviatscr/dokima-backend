import { Request, Response } from 'express';
import { ValidationError } from '../../core/errors/AppError';
import { BusinessService, SitemapQuery } from '../../services/business/BusinessService';
import { VerticalService } from '../../services/vertical/VerticalService';

/**
 * SEO/metadata endpoints. Validates input and formats responses only — the
 * frontend uses these to build vertical hub pages and XML sitemaps (NFR-1).
 */
export class MetaController {
  private readonly _verticals: VerticalService;
  private readonly _businesses: BusinessService;

  constructor(verticals = new VerticalService(), businesses = new BusinessService()) {
    this._verticals = verticals;
    this._businesses = businesses;
  }

  /** GET /api/v1/verticals */
  public verticals = async (_req: Request, res: Response): Promise<void> => {
    const items = await this._verticals.list();
    res.json({ items, total: items.length });
  };

  /** GET /api/v1/sitemap/businesses */
  public sitemap = async (req: Request, res: Response): Promise<void> => {
    const query: SitemapQuery = {
      vertical: this._str(req.query.vertical),
      city_slug: this._str(req.query.city_slug),
      page: this._int(req.query.page),
      page_size: this._int(req.query.page_size),
    };
    const result = await this._businesses.sitemap(query);
    res.json(result);
  };

  private _str(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private _int(value: unknown): number | undefined {
    if (typeof value !== 'string' || !value.trim()) return undefined;
    const parsed = Number.parseInt(value, 10);
    if (Number.isNaN(parsed)) throw new ValidationError(`Invalid integer: ${value}`);
    return parsed;
  }
}
