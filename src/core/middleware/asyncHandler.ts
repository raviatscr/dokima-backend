import { NextFunction, Request, Response } from 'express';

/**
 * Wraps an async route handler so rejected promises are forwarded to Express's
 * error pipeline instead of hanging the request.
 */
export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    fn(req, res, next).catch(next);
  };
}
