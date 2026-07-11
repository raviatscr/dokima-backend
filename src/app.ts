import express, { Application, Request, Response } from 'express';
import { apiRouter } from './api/routes';
import { errorHandler, notFoundHandler } from './core/middleware/errorHandler';
import { requestLogger } from './core/middleware/requestLogger';

/**
 * Builds and configures the Express application. Kept separate from `server.ts`
 * so tests can import a fully-wired app without opening a listening socket.
 */
export class App {
  public readonly instance: Application;

  constructor() {
    this.instance = express();
    this._configureMiddleware();
    this._configureRoutes();
    this._configureErrorHandling();
  }

  private _configureMiddleware(): void {
    this.instance.disable('x-powered-by');
    this.instance.use(express.json());
    this.instance.use(requestLogger);
  }

  private _configureRoutes(): void {
    this.instance.get('/health', (_req: Request, res: Response) => {
      res.json({ status: 'ok', service: 'dokima-backend', time: new Date().toISOString() });
    });
    this.instance.use('/api/v1', apiRouter);
  }

  private _configureErrorHandling(): void {
    this.instance.use(notFoundHandler);
    this.instance.use(errorHandler);
  }
}
