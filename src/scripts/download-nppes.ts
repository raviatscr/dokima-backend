import { execFile } from 'child_process';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { once } from 'events';
import { promisify } from 'util';
import { Logger } from '../core/logger';

const logger = Logger.for('DownloadNppes');
const execFileAsync = promisify(execFile);

/**
 * Downloads the NPPES data-dissemination zip and (optionally) extracts the main
 * data CSV. The monthly URL changes each release, so it's supplied explicitly:
 *
 *   npm run download:nppes -- <url>            # download + checksum
 *   npm run download:nppes -- <url> --extract  # also unzip and locate the CSV
 *
 * Get the current URL from https://download.cms.gov/nppes/NPI_Files.html
 * (the "Full Replacement Monthly NPI File").
 */
const DEST_DIR = path.resolve('./data/nppes');

async function download(url: string, zipPath: string): Promise<void> {
  logger.info('download', `Fetching ${url}`);
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} fetching NPPES file`);

  const total = Number(res.headers.get('content-length') || 0);
  const hash = crypto.createHash('sha256');
  const out = fs.createWriteStream(zipPath);

  let downloaded = 0;
  let nextMark = 250 * 1024 * 1024; // log every ~250 MB
  for await (const chunk of res.body as AsyncIterable<Uint8Array>) {
    hash.update(chunk);
    downloaded += chunk.length;
    if (!out.write(chunk)) await once(out, 'drain');
    if (downloaded >= nextMark) {
      const pct = total ? ` (${((downloaded / total) * 100).toFixed(0)}%)` : '';
      logger.info('download', `${(downloaded / 1e6).toFixed(0)} MB${pct}`);
      nextMark += 250 * 1024 * 1024;
    }
  }
  out.end();
  await once(out, 'finish');

  logger.info('download', `Done: ${(downloaded / 1e6).toFixed(0)} MB, sha256=${hash.digest('hex')}`);
}

// Extracts the zip and returns the path to the main npidata_pfile CSV.
async function extract(zipPath: string): Promise<string | undefined> {
  try {
    await execFileAsync('unzip', ['-o', zipPath, '-d', DEST_DIR]);
  } catch (err) {
    logger.warn('extract', `unzip failed (${(err as Error).message}). Extract manually.`);
    return undefined;
  }
  // The data file is npidata_pfile_<from>-<to>.csv (exclude the *_fileheader.csv).
  const csv = fs
    .readdirSync(DEST_DIR)
    .find((f) => /^npidata_pfile_.*\.csv$/i.test(f) && !/fileheader/i.test(f));
  if (csv) {
    const full = path.join(DEST_DIR, csv);
    logger.info('extract', `Data file: ${full}`);
    logger.info('extract', `Set NPPES_FILE=${full} then run: npm run ingest`);
  }
  return csv ? path.join(DEST_DIR, csv) : undefined;
}

async function main(): Promise<void> {
  const url = process.argv[2] || process.env.NPPES_DOWNLOAD_URL;
  if (!url) throw new Error('Usage: npm run download:nppes -- <url> [--extract]');

  fs.mkdirSync(DEST_DIR, { recursive: true });
  const zipPath = path.join(DEST_DIR, 'nppes_full.zip');

  await download(url, zipPath);
  if (process.argv.includes('--extract')) await extract(zipPath);
}

main().catch((err) => {
  logger.error('main', `Download failed: ${(err as Error).message}`, err);
  process.exit(1);
});
