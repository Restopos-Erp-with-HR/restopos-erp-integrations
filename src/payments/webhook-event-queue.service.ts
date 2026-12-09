import {
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { createHash } from 'node:crypto';

export interface NormalizedPaymentEvent {
  provider: 'tap' | 'moyasar';
  eventId: string;
  paymentId: string;
  status: string;
  amount?: number;
  currency?: string;
  orderId?: string;
  occurredAt?: string;
  metadata?: Record<string, string>;
}

@Injectable()
export class WebhookEventQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(WebhookEventQueueService.name);
  private readonly redis: Redis;

  constructor(config: ConfigService) {
    this.redis = new Redis(config.get<string>('redisUrl') ?? 'redis://localhost:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
  }

  async enqueue(event: NormalizedPaymentEvent): Promise<{ duplicate: boolean }> {
    const eventKey = createHash('sha256')
      .update(
        [
          event.provider,
          event.eventId,
          event.paymentId,
          event.status,
          event.occurredAt ?? '',
        ].join(':'),
      )
      .digest('hex');
    const dedupeKey = `restopos:integration:webhook:dedupe:${eventKey}`;

    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const claimed = await this.redis.set(dedupeKey, '1', 'EX', 60 * 60 * 24 * 30, 'NX');
      if (claimed !== 'OK') {
        return { duplicate: true };
      }

      try {
        await this.redis.xadd(
          'restopos:integration:payment-events',
          'MAXLEN',
          '~',
          '100000',
          '*',
          'event',
          JSON.stringify(event),
          'receivedAt',
          new Date().toISOString(),
        );
      } catch (error) {
        await this.redis.del(dedupeKey);
        throw error;
      }

      this.logger.log(
        `Queued ${event.provider} payment event ${event.eventId} (${event.status})`,
      );
      return { duplicate: false };
    } catch {
      throw new ServiceUnavailableException(
        'Payment event queue is unavailable; provider should retry the webhook',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis.status === 'ready') {
      await this.redis.quit();
    } else {
      this.redis.disconnect();
    }
  }
}
