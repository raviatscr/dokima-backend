import { Source } from '../../config/constants';
import { BaseService } from '../../core/BaseService';
import { Business, BusinessDocument } from '../../models/Business.model';
import { Vertical } from '../../models/Vertical.model';

interface ScrapeResult {
  website?: string;
  socials: Record<string, string>;
  services: string[];
}

/**
 * FR-104 / FR-105 — the single scraping surface.
 *
 * For a business's own website it extracts *facts only*: social links and which
 * service-vocabulary terms the site mentions. It respects `robots.txt`, never
 * authenticates or bypasses a login, and — per CR-6 — has **no image-extraction
 * path**. No verbatim bio prose is stored.
 *
 * Website resolution via Google Places is optional: without a key we scrape only
 * businesses that already have a website on record. `place_id` (the only exempt
 * field) would be stored in `external_refs`; no Places content is persisted.
 */
export class ScraperService extends BaseService {
  private static readonly _FETCH_TIMEOUT_MS = 8000;

  // Host fragment -> social network key. Facts only, no content.
  private static readonly _SOCIAL_HOSTS: Array<[RegExp, string]> = [
    [/instagram\.com/i, 'instagram'],
    [/facebook\.com/i, 'facebook'],
    [/(twitter|x)\.com/i, 'x'],
    [/linkedin\.com/i, 'linkedin'],
    [/youtube\.com/i, 'youtube'],
    [/tiktok\.com/i, 'tiktok'],
  ];

  constructor() {
    super('ScraperService');
  }

  /**
   * Scrapes every business with a website on record and persists facts (socials,
   * services). Optionally restricted to one vertical. The per-vertical service
   * vocabulary is loaded lazily and cached. Returns the number updated.
   */
  public async run(vertical?: string): Promise<number> {
    return this._guard('run', async () => {
      const filter: Record<string, unknown> = {
        'contact.website': { $exists: true, $nin: [null, ''] },
      };
      if (vertical) filter.vertical = vertical;
      const cursor = Business.find(filter).cursor();

      const vocabCache = new Map<string, string[]>();
      let updated = 0;
      for await (const business of cursor as AsyncIterable<BusinessDocument>) {
        const website = business.contact?.website;
        if (!website) continue;
        try {
          const vocabulary = await this._vocabularyFor(business.vertical, vocabCache);
          const result = await this._scrape(website, vocabulary);
          await this._persist(business, result);
          updated += 1;
        } catch (err) {
          this.logger.warn('run', `Scrape skipped for ${business.slug}: ${(err as Error).message}`);
        }
      }

      this.logger.info('run', `Scraped ${updated} businesses${vertical ? ` (vertical=${vertical})` : ''}`);
      return updated;
    });
  }

  // Returns a vertical's service vocabulary, memoized across the run.
  private async _vocabularyFor(vertical: string, cache: Map<string, string[]>): Promise<string[]> {
    const cached = cache.get(vertical);
    if (cached) return cached;
    const vocabulary = await this._loadServiceVocabulary(vertical);
    cache.set(vertical, vocabulary);
    return vocabulary;
  }

  /** Scrapes a single URL. Public so a claim/refresh flow can reuse it later. */
  public async scrapeUrl(url: string, vocabulary: string[]): Promise<ScrapeResult> {
    return this._scrape(url, vocabulary);
  }

  // Fetches the homepage (robots-permitting) and extracts facts only.
  private async _scrape(url: string, vocabulary: string[]): Promise<ScrapeResult> {
    const base = this._normalizeUrl(url);
    if (!(await this._robotsAllows(base))) {
      throw new Error('Disallowed by robots.txt');
    }

    const html = await this._fetchText(base);
    return {
      website: base,
      socials: this._extractSocials(html),
      services: this._matchServices(html, vocabulary),
    };
  }

  // Reads /robots.txt and honours a `Disallow: /` for `*`. Fail-open on network error.
  private async _robotsAllows(base: string): Promise<boolean> {
    try {
      const origin = new URL(base).origin;
      const robots = await this._fetchText(`${origin}/robots.txt`);
      const lines = robots.split(/\r?\n/).map((l) => l.trim().toLowerCase());
      let appliesToAll = false;
      for (const line of lines) {
        if (line.startsWith('user-agent:')) appliesToAll = line.includes('*');
        if (appliesToAll && line === 'disallow: /') return false;
      }
      return true;
    } catch {
      return true; // no robots.txt reachable -> allowed
    }
  }

  // Collects social profile links. Never touches <img> — CR-6.
  private _extractSocials(html: string): Record<string, string> {
    const socials: Record<string, string> = {};
    const hrefs = html.match(/href=["']([^"']+)["']/gi) || [];
    for (const raw of hrefs) {
      const href = raw.replace(/^href=["']/i, '').replace(/["']$/, '');
      for (const [pattern, key] of ScraperService._SOCIAL_HOSTS) {
        if (pattern.test(href) && !socials[key]) socials[key] = href;
      }
    }
    return socials;
  }

  // Matches vocabulary terms mentioned in the page text (facts, not prose).
  private _matchServices(html: string, vocabulary: string[]): string[] {
    const text = html.replace(/<[^>]+>/g, ' ').toLowerCase();
    return vocabulary.filter((slug) => text.includes(slug.replace(/-/g, ' ')));
  }

  // Persists only facts + provenance. Merges socials/services; never writes images.
  private async _persist(business: BusinessDocument, result: ScrapeResult): Promise<void> {
    const existingSocials = (business.contact?.socials as Record<string, string>) || {};
    const mergedSocials = { ...existingSocials, ...result.socials };
    const mergedServices = Array.from(new Set([...(business.services || []), ...result.services]));

    business.set('contact.socials', mergedSocials);
    business.set('services', mergedServices);
    business.set('attributes.website_scraped_at', new Date());
    business.set('attributes.website_source', Source.WebsiteCrawl);
    await business.save();
  }

  private async _loadServiceVocabulary(vertical: string): Promise<string[]> {
    const doc = await Vertical.findById(vertical).lean();
    return doc?.service_vocabulary || [];
  }

  private _normalizeUrl(url: string): string {
    const trimmed = url.trim();
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  }

  // Fetches text with a timeout. Throws on non-2xx.
  private async _fetchText(url: string): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ScraperService._FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        redirect: 'follow',
        headers: { 'user-agent': 'DokimaBot/0.1 (+https://dokima.co/bot)' },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } finally {
      clearTimeout(timer);
    }
  }
}
