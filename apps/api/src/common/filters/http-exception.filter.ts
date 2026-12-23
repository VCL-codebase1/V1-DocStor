import {
  type ArgumentsHost,
  Catch,
  type ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface ErrorResponseBody {
  statusCode: number;
  error: string;
  code?: string;
  message: string | string[];
  path: string;
  timestamp: string;
}

function redactConnectionCredentials(text: string): string {
  return text.replace(/postgres(?:ql)?:\/\/[^\s'"]+/gi, 'postgresql://[REDACTED]');
}

function describeUnhandledException(exception: unknown): string {
  if (!(exception instanceof Error)) {
    return `NonError: ${redactConnectionCredentials(String(exception))}`;
  }
  const record = exception as Error & { code?: unknown; cause?: unknown };
  const cause =
    record.cause && typeof record.cause === 'object'
      ? (record.cause as { code?: unknown; message?: unknown })
      : undefined;
  const parts = [record.name];
  if (typeof record.code === 'string') parts.push(`code=${record.code}`);
  if (typeof cause?.code === 'string') parts.push(`cause=${cause.code}`);
  const msg = redactConnectionCredentials(record.message || '');
  return `${parts.join(' ')}: ${msg}`;
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalHttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let error = 'Internal Server Error';
    let code: string | undefined;
    let message: string | string[] = 'An unexpected error occurred';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        error = exception.name;
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const payload = exceptionResponse as Record<string, unknown>;
        if (typeof payload.error === 'string') {
          error = payload.error;
        } else {
          error = exception.name;
        }
        if (typeof payload.code === 'string') {
          code = payload.code;
        }
        if (typeof payload.message === 'string' || Array.isArray(payload.message)) {
          message = payload.message as string | string[];
        }
      }
    } else {
      const path = request.originalUrl || request.url;
      this.logger.error(
        `Unhandled 500 on ${request.method} ${path} — ${describeUnhandledException(exception)}`,
      );
    }

    const body: ErrorResponseBody = {
      statusCode,
      error,
      ...(code ? { code } : {}),
      message,
      path: request.originalUrl || request.url,
      timestamp: new Date().toISOString(),
    };

    response.status(statusCode).json(body);
  }
}
