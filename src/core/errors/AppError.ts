export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'NOT_CONFIGURED'
  | 'STORAGE_ERROR'
  | 'NETWORK_ERROR'
  | 'UNEXPECTED_ERROR';

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly context?: Record<string, unknown>;
  public readonly cause?: unknown;

  constructor(
    message: string,
    code: ErrorCode = 'UNEXPECTED_ERROR',
    options?: { context?: Record<string, unknown>; cause?: unknown }
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.context = options?.context;
    this.cause = options?.cause;
  }
}

export function normalizeError(error: unknown): AppError {
  if (error instanceof AppError) {
    return error;
  }
  if (error instanceof Error) {
    return new AppError(error.message, 'UNEXPECTED_ERROR', { cause: error });
  }
  return new AppError(String(error), 'UNEXPECTED_ERROR');
}
