import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';
import Redis from 'ioredis';

export type DependencyStatus = 'up' | 'down';

export interface ReadinessResult {
  status: 'ok' | 'degraded';
  checks: {
    redis: DependencyStatus;
    coreApi: DependencyStatus;
  };
  timestamp: string;
}

@Injectable()
export class HealthService {
  private readonly redis: Redis;

  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
  ) {
    this.redis = new Redis(this.config.get<string>('redisUrl') ?? 'redis://localhost:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.redis.on('error', () => undefined);
    this.redis.connect().catch(() => undefined);
  }

  liveness(): { status: 'ok'; timestamp: string } {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }

  async readiness(): Promise<ReadinessResult> {
    const [redisUp, coreUp] = await Promise.all([this.checkRedis(), this.checkCoreApi()]);
    return {
      status: redisUp && coreUp ? 'ok' : 'degraded',
      checks: { redis: redisUp ? 'up' : 'down', coreApi: coreUp ? 'up' : 'down' },
      timestamp: new Date().toISOString(),
    };
  }

  private async checkRedis(): Promise<boolean> {
    try {
      return (await this.redis.ping()) === 'PONG';
    } catch {
      return false;
    }
  }

  private async checkCoreApi(): Promise<boolean> {
    try {
      const base = this.config.get<string>('coreApiBaseUrl');
      const res = await firstValueFrom(
        this.http.get(`${base}/health`, { timeout: 2000, validateStatus: () => true }),
      );
      return res.status === 200;
    } catch {
      return false;
    }
  }
}
