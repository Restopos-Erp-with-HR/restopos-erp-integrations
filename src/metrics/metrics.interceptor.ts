import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, tap } from 'rxjs';
import { MetricsService } from './metrics.service';

@Injectable()
export class MetricsInterceptor implements NestInterceptor {
  constructor(private readonly metrics: MetricsService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const routePath = request.route?.path;
    const route =
      typeof routePath === 'string'
        ? `${request.baseUrl ?? ''}${routePath}`
        : 'unmatched';
    if (route.endsWith('/metrics')) return next.handle();

    const method = request.method ?? 'UNKNOWN';
    const startedAt = process.hrtime.bigint();
    const record = (status: number) => {
      const duration = Number(process.hrtime.bigint() - startedAt) / 1_000_000_000;
      this.metrics.recordHttpRequest(method, route, status, duration);
    };

    return next.handle().pipe(
      tap({
        next: () => record(response.statusCode || 200),
        error: (error: unknown) => {
          const status =
            typeof error === 'object' &&
            error !== null &&
            'getStatus' in error &&
            typeof error.getStatus === 'function'
              ? Number(error.getStatus())
              : 500;
          record(status);
        },
      }),
    );
  }
}
