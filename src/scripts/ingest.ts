import { env } from '../config/env';
import { Database } from '../core/Database';
import { Logger } from '../core/logger';
import { IngestOrchestrator, IngestStage } from '../services/ingest/IngestOrchestrator';
import { NppesIngestService } from '../services/ingest/NppesIngestService';

const logger = Logger.for('IngestScript');

/**
 * CLI entry point for the ingest pipeline.
 *
 *   npm run ingest                          # all stages, every vertical
 *   npm run ingest -- --stage=nppes
 *   npm run ingest -- --stage=scrape
 *   npm run ingest -- --verticals=dentist,chiropractor   # restrict ingest
 */
function parseStage(): IngestStage {
  const arg = process.argv.find((a) => a.startsWith('--stage='));
  const value = (arg?.split('=')[1] || 'all') as IngestStage;
  if (!['nppes', 'scrape', 'all'].includes(value)) {
    throw new Error(`Invalid --stage=${value} (expected nppes | scrape | all)`);
  }
  return value;
}

function parseVerticals(): string[] | undefined {
  const arg = process.argv.find((a) => a.startsWith('--verticals='));
  const list = arg
    ?.split('=')[1]
    ?.split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  return list?.length ? list : undefined;
}

// Which CSV to ingest. `--file=` overrides NPPES_FILE — used for weekly/monthly files.
function parseFile(): string {
  const arg = process.argv.find((a) => a.startsWith('--file='));
  return arg?.split('=')[1]?.trim() || env.nppesFile;
}

async function main(): Promise<void> {
  const stage = parseStage();
  const verticals = parseVerticals();
  const filePath = parseFile();
  const database = new Database(env.mongoUri);
  await database.connect();

  try {
    const nppes = new NppesIngestService(filePath, { verticals });
    const orchestrator = new IngestOrchestrator(nppes);
    await orchestrator.run(stage);
  } finally {
    await database.disconnect();
  }
}

main().catch((err) => {
  logger.error('main', `Ingest failed: ${(err as Error).message}`, err);
  process.exit(1);
});
