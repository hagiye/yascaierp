import { ArgumentsHost, Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthRequest } from '../auth/http.js';

@Catch()
export class ApiExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const request = ctx.getRequest<AuthRequest>();
    const response = ctx.getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    const requestId = request.requestId ?? 'unknown';

    let message = 'Internal server error';
    let code = 'INTERNAL_ERROR';
    if (exception instanceof HttpException) {
      const body = exception.getResponse();
      message =
        typeof body === 'string'
          ? body
          : typeof body === 'object' && body && 'message' in body
            ? String((body as { message: unknown }).message)
            : exception.message;
      code =
        status === HttpStatus.BAD_REQUEST ? 'VALIDATION_ERROR'
          : status === HttpStatus.UNAUTHORIZED ? 'UNAUTHENTICATED'
          : status === HttpStatus.FORBIDDEN ? 'FORBIDDEN'
          : status === HttpStatus.NOT_FOUND ? 'NOT_FOUND'
          : status === HttpStatus.CONFLICT ? 'CONFLICT'
          : status === HttpStatus.TOO_MANY_REQUESTS ? 'RATE_LIMITED'
          : 'HTTP_ERROR';
    } else {
      this.logger.error('Unhandled API exception', exception instanceof Error ? exception.stack : String(exception));
    }

    response.status(status).json({
      statusCode: status,
      code,
      message,
      requestId,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
