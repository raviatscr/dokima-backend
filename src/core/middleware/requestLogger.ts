import { NextFunction, Request, Response } from 'express';
import { Logger } from '../logger';

const logger = Logger.for('RequestLogger');

/** Logs each request's method, path, status, and duration on completion. */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const startedAt = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - startedAt;
    logger.info('handle', `${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`);
  });
  next();
}
