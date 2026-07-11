import { NextFunction, Request, Response } from 'express';
import { AppError } from '../errors/AppError';
import { Logger } from '../logger';

const logger = Logger.for('ErrorHandler');

/**
 * Central Express error handler. Maps AppError instances to their status code;
 * anything else is treated as an unexpected 500.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    if (!err.isOperational || err.statusCode >= 500) {
      logger.error('handle', err.message, err.details);
    }
    res.status(err.statusCode).json({
      error: { message: err.message, details: err.details ?? undefined },
    });
    return;
  }

  const message = err instanceof Error ? err.message : 'Internal server error';
  logger.error('handle', `Unhandled error: ${message}`, err);
  res.status(500).json({ error: { message: 'Internal server error' } });
}

/** 404 handler for unmatched routes. */
export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({ error: { message: `Route not found: ${req.method} ${req.path}` } });
}
