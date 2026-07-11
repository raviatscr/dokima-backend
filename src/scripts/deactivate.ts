import { env } from '../config/env';
import { Database } from '../core/Database';
import { Logger } from '../core/logger';
import { DeactivationService } from '../services/ingest/DeactivationService';

const logger = Logger.for('DeactivateScript');

/**
 * Applies an NPPES deactivation report, suspending matching businesses.
 *
 *   npm run deactivate -- <path-to-deactivation-report.csv>
 *
 * Get the current file from https://download.cms.gov/nppes/NPI_Files.html
 * ("Monthly NPI Deactivation File").
 */
async function main(): Promise<void> {
  const filePath = process.argv[2];
  if (!filePath) throw new Error('Usage: npm run deactivate -- <deactivation-report.csv>');

  const database = new Database(env.mongoUri);
  await database.connect();
  try {
    await new DeactivationService(filePath).run();
  } finally {
    await database.disconnect();
  }
}

main().catch((err) => {
  logger.error('main', `Deactivation failed: ${(err as Error).message}`, err);
  process.exit(1);
});
