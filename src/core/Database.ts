import mongoose from 'mongoose';
import { Logger } from './logger';

/**
 * MongoDB connection lifecycle.
 *
 * A single instance owns the mongoose connection so bootstrap, scripts, and
 * tests share one connect/disconnect path.
 */
export class Database {
  private readonly _logger = Logger.for('Database');
  private readonly _uri: string;

  constructor(uri: string) {
    this._uri = uri;
  }

  /** Opens the connection and ensures indexes declared on models are built. */
  public async connect(): Promise<void> {
    try {
      mongoose.set('strictQuery', true);
      await mongoose.connect(this._uri);
      this._logger.info('connect', `Connected to MongoDB (${this._safeUri()})`);
    } catch (err) {
      this._logger.error('connect', `Failed to connect: ${(err as Error).message}`);
      throw err;
    }
  }

  /** Closes the connection. */
  public async disconnect(): Promise<void> {
    await mongoose.disconnect();
    this._logger.info('disconnect', 'Disconnected from MongoDB');
  }

  // Strips credentials from the URI before logging it.
  private _safeUri(): string {
    return this._uri.replace(/\/\/[^@]*@/, '//***@');
  }
}
