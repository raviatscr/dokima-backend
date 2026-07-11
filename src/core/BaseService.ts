import { Logger } from './logger';

/**
 * Base class for services. Provides a per-class logger (CLAUDE.md: every class
 * initializes a logger) and a small helper for wrapping async operations with
 * consistent error logging.
 */
export abstract class BaseService {
  protected readonly logger: Logger;

  protected constructor(className: string) {
    this.logger = Logger.for(className);
  }

  /**
   * Runs an async operation, logging (and rethrowing) any failure with the
   * originating method name so catch blocks stay uniform across services.
   */
  protected async _guard<T>(method: string, op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (err) {
      this.logger.error(method, (err as Error).message, err);
      throw err;
    }
  }
}
