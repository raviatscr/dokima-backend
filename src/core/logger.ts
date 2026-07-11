/**
 * Minimal structured logger.
 *
 * CLAUDE.md mandates: every class initializes a logger and messages follow the
 * `[ClassName : MethodName] - Message` format. `Logger.for(ClassName)` returns a
 * logger bound to a class; call `.info('MethodName', 'msg')` from within methods.
 */
export class Logger {
  private readonly _className: string;

  private constructor(className: string) {
    this._className = className;
  }

  /** Create a logger bound to a class name. */
  public static for(className: string): Logger {
    return new Logger(className);
  }

  /** Process milestones. */
  public info(method: string, message: string, meta?: unknown): void {
    this._emit('INFO', method, message, meta);
  }

  /** Non-fatal problems worth surfacing. */
  public warn(method: string, message: string, meta?: unknown): void {
    this._emit('WARN', method, message, meta);
  }

  /** Catch-block failures. */
  public error(method: string, message: string, meta?: unknown): void {
    this._emit('ERROR', method, message, meta);
  }

  // Formats and writes a single log line.
  private _emit(level: string, method: string, message: string, meta?: unknown): void {
    const prefix = `[${this._className} : ${method}]`;
    const line = `${new Date().toISOString()} ${level} ${prefix} - ${message}`;
    const stream = level === 'ERROR' ? console.error : console.log;
    if (meta !== undefined) {
      stream(line, meta);
    } else {
      stream(line);
    }
  }
}
