import { isValidObjectId } from 'mongoose';
import { BusinessStatus, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from '../../config/constants';
import { BaseService } from '../../core/BaseService';
import { NotFoundError } from '../../core/errors/AppError';
import { Business } from '../../models/Business.model';
import {
  BusinessSerializer,
  IBusinessWithId,
  IInterviewWithId,
  PublicBusiness,
  PublicStory,
} from './BusinessSerializer';

export interface ListQuery {
  vertical?: string;
  city_slug?: string;
  service?: string;
  page?: number;
  page_size?: number;
}

export interface ListResult {
  items: PublicBusiness[];
  page: number;
  page_size: number;
  total: number;
}

export interface SitemapQuery {
  vertical?: string;
  city_slug?: string;
  page?: number;
  page_size?: number;
}

export interface SitemapEntry {
  slug: string;
  vertical: string;
  city_slug?: string;
  updated_at: Date;
}

/** Sitemaps allow up to 50k URLs per file; default to a comfortable page. */
const SITEMAP_DEFAULT_PAGE_SIZE = 1000;
const SITEMAP_MAX_PAGE_SIZE = 50000;

/**
 * Read model for businesses. All public output goes through BusinessSerializer,
 * so the render gate (CR-1) is applied uniformly and cannot be bypassed here.
 */
export class BusinessService extends BaseService {
  constructor() {
    super('BusinessService');
  }

  /** Fetches one business by Mongo id or slug; 404 if absent. */
  public async getByIdOrSlug(param: string): Promise<PublicBusiness> {
    return this._guard('getByIdOrSlug', async () => {
      const query = isValidObjectId(param) ? { _id: param } : { slug: param };
      const doc = await Business.findOne(query).lean();
      if (!doc) throw new NotFoundError(`Business not found: ${param}`);
      this.logger.info("business", JSON.stringify(doc));
      return BusinessSerializer.toPublic(doc as unknown as IBusinessWithId);
    });
  }

  /**
   * Fetches a single patient story (interview) for its dedicated page, resolved
   * by the business id/slug plus the interview's sub-document id. Applies the
   * same render gate as CR-1: the story is only served on a verified business,
   * and never when the interview has been withdrawn.
   */
  public async getStory(param: string, interviewId: string): Promise<PublicStory> {
    return this._guard('getStory', async () => {
      const query = isValidObjectId(param) ? { _id: param } : { slug: param };
      const doc = await Business.findOne(query).lean();
      if (!doc) throw new NotFoundError(`Business not found: ${param}`);

      // Gate: stories only exist on verified profiles (interviews are gated).
      const business = doc as unknown as IBusinessWithId;
      if (business.status !== BusinessStatus.Verified) {
        throw new NotFoundError(`Story not found: ${interviewId}`);
      }

      // Locate the interview sub-document. Interviews are keyed by their stable
      // `verification_id` (shown on the page and safe for URLs); the Mongo
      // sub-document `_id` is accepted as a fallback. Null guards keep a missing
      // key on either side from matching by coincidence.
      const interview = (business.interviews || []).find((i) => {
        const doc = i as IInterviewWithId;
        const idMatch = doc._id != null && String(doc._id) === interviewId;
        const vidMatch = !!doc.verification_id && doc.verification_id === interviewId;
        return idMatch || vidMatch;
      }) as IInterviewWithId | undefined;
      if (!interview || interview.status === 'withdrawn') {
        throw new NotFoundError(`Story not found: ${interviewId}`);
      }

      return BusinessSerializer.toStory(business, interview);
    });
  }

  /** Faceted, paginated listing on the §7.4 indexes. */
  public async list(query: ListQuery): Promise<ListResult> {
    return this._guard('list', async () => {
      const filter: Record<string, unknown> = {};
      if (query.vertical) filter.vertical = query.vertical;
      if (query.city_slug) filter['location.city_slug'] = query.city_slug;
      if (query.service) filter.services = query.service;

      const page = Math.max(1, query.page || 1);
      const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, query.page_size || DEFAULT_PAGE_SIZE));

      const [docs, total] = await Promise.all([
        Business.find(filter)
          .sort({ 'entity.name': 1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        Business.countDocuments(filter),
      ]);

      return {
        items: docs.map((d) => BusinessSerializer.toPublic(d as unknown as IBusinessWithId)),
        page,
        page_size: pageSize,
        total,
      };
    });
  }

  /**
   * Lean feed of slugs for building XML sitemaps (NFR-1 / FR-208). Returns only
   * routing fields, ordered by recency so the freshest URLs page first.
   */
  public async sitemap(query: SitemapQuery): Promise<{
    items: SitemapEntry[];
    page: number;
    page_size: number;
    total: number;
  }> {
    return this._guard('sitemap', async () => {
      const filter: Record<string, unknown> = {};
      if (query.vertical) filter.vertical = query.vertical;
      if (query.city_slug) filter['location.city_slug'] = query.city_slug;

      const page = Math.max(1, query.page || 1);
      const pageSize = Math.min(
        SITEMAP_MAX_PAGE_SIZE,
        Math.max(1, query.page_size || SITEMAP_DEFAULT_PAGE_SIZE),
      );

      const [docs, total] = await Promise.all([
        Business.find(filter)
          .select('slug vertical location.city_slug updated_at')
          .sort({ updated_at: -1 })
          .skip((page - 1) * pageSize)
          .limit(pageSize)
          .lean(),
        Business.countDocuments(filter),
      ]);

      return {
        items: docs.map((d) => ({
          slug: d.slug,
          vertical: d.vertical,
          city_slug: d.location?.city_slug,
          updated_at: d.updated_at,
        })),
        page,
        page_size: pageSize,
        total,
      };
    });
  }
}
