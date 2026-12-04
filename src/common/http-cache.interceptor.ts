import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable, of } from 'rxjs';
import { finalize, shareReplay, tap } from 'rxjs/operators';

interface CacheEntry {
  value: unknown;
  expiresAt: number;
}

const CACHE_CONTROL_HEADER = 'public, max-age=300, stale-while-revalidate=600';
const TTL_MS = 5 * 60 * 1000;
const MAX_ENTRIES = 500;

/**
 * In-memory TTL cache and in-flight deduplicator for read-only GET endpoints.
 */
@Injectable()
export class HttpCacheInterceptor implements NestInterceptor {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Observable<unknown>>();

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    if (
      req.method !== 'GET' ||
      req.path.startsWith('/docs') ||
      req.path.endsWith('/export')
    ) {
      return next.handle();
    }

    const key = this.buildCacheKey(req);
    const now = Date.now();
    const cached = this.cache.get(key);

    if (cached && cached.expiresAt > now) {
      // Refresh insertion order to approximate LRU eviction
      this.cache.delete(key);
      this.cache.set(key, cached);
      res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
      return of(cached.value);
    }

    if (cached) {
      this.cache.delete(key);
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      return pending.pipe(
        tap((value) => {
          if (!(value instanceof StreamableFile)) {
            res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
          }
        }),
      );
    }

    const shared$ = next.handle().pipe(
      tap((value) => {
        if (value instanceof StreamableFile) {
          return;
        }
        this.setCache(key, value, Date.now() + TTL_MS);
        res.setHeader('Cache-Control', CACHE_CONTROL_HEADER);
      }),
      finalize(() => {
        this.inFlight.delete(key);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    this.inFlight.set(key, shared$);
    return shared$;
  }

  private buildCacheKey(req: Request): string {
    const queryIndex = req.originalUrl.indexOf('?');
    if (queryIndex === -1) {
      return req.path;
    }

    const params = new URLSearchParams(req.originalUrl.slice(queryIndex + 1));
    const sorted = Array.from(params.entries()).sort(([aKey, aVal], [bKey, bVal]) =>
      aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
    );
    const normalizedQuery = new URLSearchParams(sorted).toString();
    return normalizedQuery ? `${req.path}?${normalizedQuery}` : req.path;
  }

  private setCache(key: string, value: unknown, expiresAt: number): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= MAX_ENTRIES) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { value, expiresAt });
  }
}
