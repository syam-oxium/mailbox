/**
 * Structured logging with a correlation/message ID threaded across services (Doc-1 §12.8,
 * SYS-ENG-006). This is the backend of CAP-WAM's log search / message tracing. The default sink
 * is JSON to stdout; a real deployment swaps the sink for a log-shipping adapter.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogRecord {
  level: LogLevel;
  msg: string;
  time: string;
  correlationId?: string;
  [key: string]: unknown;
}

export type LogSink = (record: LogRecord) => void;

export const jsonStdoutSink: LogSink = (record) => {
  process.stdout.write(`${JSON.stringify(record)}\n`);
};

export class Logger {
  constructor(
    private readonly context: Record<string, unknown> = {},
    private readonly sink: LogSink = jsonStdoutSink,
  ) {}

  child(context: Record<string, unknown>): Logger {
    return new Logger({ ...this.context, ...context }, this.sink);
  }

  withCorrelation(correlationId: string): Logger {
    return this.child({ correlationId });
  }

  private emit(level: LogLevel, msg: string, fields?: Record<string, unknown>): void {
    this.sink({ level, msg, time: new Date().toISOString(), ...this.context, ...fields });
  }

  debug(msg: string, fields?: Record<string, unknown>): void {
    this.emit('debug', msg, fields);
  }
  info(msg: string, fields?: Record<string, unknown>): void {
    this.emit('info', msg, fields);
  }
  warn(msg: string, fields?: Record<string, unknown>): void {
    this.emit('warn', msg, fields);
  }
  error(msg: string, fields?: Record<string, unknown>): void {
    this.emit('error', msg, fields);
  }
}

export const rootLogger = new Logger();
