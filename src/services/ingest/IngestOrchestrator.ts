import { BaseService } from '../../core/BaseService';
import { IngestCounts, NppesIngestService } from './NppesIngestService';
import { ScraperService } from './ScraperService';

export type IngestStage = 'nppes' | 'scrape' | 'all';

export interface IngestReport {
  nppes?: IngestCounts;
  scraped?: number;
}

/**
 * Sequences the ingest stages and reports counts. Each stage is independently
 * guarded so a scraper failure never rolls back a completed NPPES load.
 */
export class IngestOrchestrator extends BaseService {
  private readonly _nppes: NppesIngestService;
  private readonly _scraper: ScraperService;

  constructor(nppes = new NppesIngestService(), scraper = new ScraperService()) {
    super('IngestOrchestrator');
    this._nppes = nppes;
    this._scraper = scraper;
  }

  /** Runs the requested stage(s). Scraping covers every vertical. */
  public async run(stage: IngestStage = 'all'): Promise<IngestReport> {
    const report: IngestReport = {};

    if (stage === 'nppes' || stage === 'all') {
      this.logger.info('run', 'Stage: NPPES ingest');
      report.nppes = await this._nppes.run();
    }

    if (stage === 'scrape' || stage === 'all') {
      this.logger.info('run', 'Stage: website scrape');
      report.scraped = await this._scraper.run();
    }

    this.logger.info('run', `Ingest complete: ${JSON.stringify(report)}`);
    return report;
  }
}
