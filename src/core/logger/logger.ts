export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  scope: string;
  message: string;
  context?: Record<string, unknown>;
}

export type LogSink = (entry: LogEntry) => void;

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /(password|passcode|secret|token|apikey|api_key|authorization|credential|cookie)/i;

const REDACTED_VALUE = '[REDACTED]';

function sanitizeValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item, depth + 1));
  }
  if (typeof value === 'object') {
    if (value instanceof Error) {
      return { name: value.name, message: value.message };
    }
    const output: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(value as Record<string, unknown>)) {
      output[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? REDACTED_VALUE
        : sanitizeValue(entryValue, depth + 1);
    }
    return output;
  }
  return value;
}

export function sanitizeContext(
  context?: Record<string, unknown>
): Record<string, unknown> | undefined {
  if (!context) {
    return undefined;
  }
  return sanitizeValue(context) as Record<string, unknown>;
}

export interface LoggerOptions {
  minLevel?: LogLevel;
  maxEntries?: number;
  sink?: LogSink;
}

export class StructuredLogger {
  private minLevel: LogLevel;
  private readonly maxEntries: number;
  private readonly entries: LogEntry[] = [];
  private readonly sinks: Set<LogSink> = new Set();
  private sequence = 0;

  constructor(options: LoggerOptions = {}) {
    this.minLevel = options.minLevel ?? 'info';
    this.maxEntries = options.maxEntries ?? 100;
    if (options.sink) {
      this.sinks.add(options.sink);
    }
  }

  public setMinLevel(level: LogLevel): void {
    this.minLevel = level;
  }

  public addSink(sink: LogSink): () => void {
    this.sinks.add(sink);
    return () => {
      this.sinks.delete(sink);
    };
  }

  public getEntries(): readonly LogEntry[] {
    return [...this.entries];
  }

  public clear(): void {
    this.entries.length = 0;
  }

  public log(
    level: LogLevel,
    scope: string,
    message: string,
    context?: Record<string, unknown>
  ): LogEntry | null {
    if (LEVEL_PRIORITY[level] < LEVEL_PRIORITY[this.minLevel]) {
      return null;
    }

    this.sequence += 1;
    const entry: LogEntry = {
      id: `evt_${this.sequence}`,
      timestamp: new Date().toISOString(),
      level,
      scope,
      message,
      context: sanitizeContext(context),
    };

    this.entries.push(entry);
    if (this.entries.length > this.maxEntries) {
      this.entries.shift();
    }

    for (const sink of this.sinks) {
      try {
        sink(entry);
      } catch {
        // Prevent observer errors from crashing application flow.
      }
    }

    return entry;
  }

  public debug(scope: string, message: string, context?: Record<string, unknown>): void {
    this.log('debug', scope, message, context);
  }

  public info(scope: string, message: string, context?: Record<string, unknown>): void {
    this.log('info', scope, message, context);
  }

  public warn(scope: string, message: string, context?: Record<string, unknown>): void {
    this.log('warn', scope, message, context);
  }

  public error(scope: string, message: string, context?: Record<string, unknown>): void {
    this.log('error', scope, message, context);
  }
}

export const logger = new StructuredLogger({
  minLevel: 'info',
  maxEntries: 100,
  sink: (entry) => {
    if (typeof console === 'undefined') {
      return;
    }
    const prefix = `[GymIraq:${entry.scope}] ${entry.message}`;
    if (entry.level === 'error') {
      console.error(prefix, entry.context ?? '');
    } else if (entry.level === 'warn') {
      console.warn(prefix, entry.context ?? '');
    } else {
      console.info(prefix, entry.context ?? '');
    }
  },
});
