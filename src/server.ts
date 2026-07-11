import { App } from './app';
import { env } from './config/env';
import { Database } from './core/Database';
import { Logger } from './core/logger';

const logger = Logger.for('Server');

/**
 * Process entry point: connect to MongoDB, then start the HTTP server. Any boot
 * failure exits the process rather than serving in a half-initialized state.
 */
async function bootstrap(): Promise<void> {
  const database = new Database(env.mongoUri);
  await database.connect();

  const app = new App();
  const server = app.instance.listen(env.port, () => {
    logger.info('bootstrap', `Listening on port ${env.port} (${env.nodeEnv})`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    logger.info('shutdown', `Received ${signal}, shutting down`);
    server.close();
    await database.disconnect();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.error('bootstrap', `Boot failed: ${(err as Error).message}`, err);
  process.exit(1);
});
