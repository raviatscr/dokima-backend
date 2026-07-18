import { Request, Response } from 'express';
import { ValidationError } from '../../core/errors/AppError';
import { BusinessService, ListQuery } from '../../services/business/BusinessService';

/**
 * Controller — validates input and formats the response only. All logic lives in
 * BusinessService (CLAUDE.md: no business logic in controllers).
 */
export class BusinessController {
  private readonly _service: BusinessService;

  constructor(service: BusinessService = new BusinessService()) {
    this._service = service;
  }

  /** GET /api/v1/businesses/:idOrSlug */
  public getOne = async (req: Request, res: Response): Promise<void> => {
    const param = (req.params.idOrSlug || '').trim();
    if (!param) throw new ValidationError('idOrSlug is required');
    const business = await this._service.getByIdOrSlug(param);
    res.json({ data: business });
  };

  /** GET /api/v1/businesses/:idOrSlug/stories/:storyId */
  public getStory = async (req: Request, res: Response): Promise<void> => {
    const param = (req.params.idOrSlug || '').trim();
    const storyId = (req.params.storyId || '').trim();
    if (!param) throw new ValidationError('idOrSlug is required');
    if (!storyId) throw new ValidationError('storyId is required');
    const story = await this._service.getStory(param, storyId);
    res.json({ data: story });
  };

  /** GET /api/v1/businesses */
  public list = async (req: Request, res: Response): Promise<void> => {
    const query: ListQuery = {
      vertical: this._str(req.query.vertical),
      city_slug: this._str(req.query.city_slug),
      service: this._str(req.query.service),
      page: this._int(req.query.page),
      page_size: this._int(req.query.page_size),
    };
    const result = await this._service.list(query);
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
