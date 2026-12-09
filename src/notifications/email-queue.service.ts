import { HttpService } from '@nestjs/axios';
import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { firstValueFrom } from 'rxjs';
import { QueueEmailDto } from './dto/email.dto';

type EmailJob = QueueEmailDto & {
  id: string;
  attempts: number;
  createdAt: string;
};

@Injectable()
export class EmailQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailQueueService.name);
  private readonly redis: Redis;
  private readonly queueKey = 'restopos:notifications:email:queue';
  private readonly deadKey = 'restopos:notifications:email:dead';
  private readonly workerId = `email-worker-${process.pid}-${randomUUID().slice(0, 8)}`;
  private timer?: NodeJS.Timeout;
  private processing = false;

  constructor(
    private readonly config: ConfigService,
    private readonly http: HttpService,
  ) {
    this.redis = new Redis(this.config.get<string>('redisUrl') ?? 'redis://localhost:6379', {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
    });
    this.redis.on('error', (error) => this.logger.warn(`Redis queue connection: ${error.message}`));
  }

  async onModuleInit(): Promise<void> {
    await this.redis.connect().catch(() => undefined);
    this.timer = setInterval(() => void this.processDue(), 1000);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.redis.quit().catch(() => undefined);
  }

  async enqueue(input: QueueEmailDto): Promise<{ id: string; status: string; duplicate?: boolean }> {
    if (!input.text?.trim() && !input.html?.trim()) {
      throw new BadRequestException('An email must include text or HTML content.');
    }

    if (input.idempotencyKey) {
      const key = `restopos:notifications:email:idempotency:${input.idempotencyKey}`;
      const existingId = await this.redis.get(key);
      if (existingId) {
        const existingStatus = await this.getStatus(existingId);
        return { id: existingId, status: existingStatus?.status ?? 'queued', duplicate: true };
      }
    }

    const job: EmailJob = {
      ...input,
      id: randomUUID(),
      attempts: 0,
      createdAt: new Date().toISOString(),
    };
    if (input.idempotencyKey) {
      const key = `restopos:notifications:email:idempotency:${input.idempotencyKey}`;
      const claimed = await this.redis.set(key, job.id, 'EX', 604800, 'NX');
      if (claimed !== 'OK') {
        const existingId = await this.redis.get(key);
        if (existingId) {
          const existingStatus = await this.getStatus(existingId);
          return { id: existingId, status: existingStatus?.status ?? 'queued', duplicate: true };
        }
      }
    }

    await this.redis.zadd(this.queueKey, Date.now(), JSON.stringify(job));
    await this.redis.hset(this.statusKey(job.id), {
      status: 'queued',
      attempts: '0',
      createdAt: job.createdAt,
      updatedAt: job.createdAt,
    });
    await this.redis.expire(this.statusKey(job.id), 60 * 60 * 24 * 90);
    return { id: job.id, status: 'queued' };
  }

  async getStatus(id: string): Promise<Record<string, string> | null> {
    const status = await this.redis.hgetall(this.statusKey(id));
    return Object.keys(status).length ? status : null;
  }

  private statusKey(id: string): string {
    return `restopos:notifications:email:status:${id}`;
  }

  private async processDue(): Promise<void> {
    if (this.processing || this.redis.status !== 'ready') return;
    this.processing = true;
    try {
      const due = await this.redis.zrangebyscore(this.queueKey, '-inf', Date.now(), 'LIMIT', 0, 10);
      for (const member of due) {
        const claimed = await this.redis.zrem(this.queueKey, member);
        if (!claimed) continue;
        let job: EmailJob;
        try {
          job = JSON.parse(member) as EmailJob;
          await this.deliver(job);
          await this.redis.hset(this.statusKey(job.id), {
            status: 'sent',
            attempts: String(job.attempts + 1),
            updatedAt: new Date().toISOString(),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown email delivery failure';
          try {
            job = JSON.parse(member) as EmailJob;
            await this.retryOrDeadLetter(job, message);
          } catch (parseError) {
            this.logger.error('Discarded malformed email queue item', parseError);
          }
        }
      }
    } catch (error) {
      this.logger.warn(`Email queue poll failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    } finally {
      this.processing = false;
    }
  }

  private async deliver(job: EmailJob): Promise<void> {
    const endpoint = this.config.get<string>('emailDeliveryEndpoint');
    const token = this.config.get<string>('emailDeliveryToken');
    if (!endpoint || !token) throw new Error('Email delivery endpoint/token is not configured.');
    await firstValueFrom(this.http.post(endpoint, {
      to: job.to,
      subject: job.subject,
      text: job.text,
      html: job.html,
      metadata: { notificationId: job.id, idempotencyKey: job.idempotencyKey },
    }, {
      headers: { Authorization: `Bearer ${token}` },
      timeout: 15000,
    }));
  }

  private async retryOrDeadLetter(job: EmailJob, reason: string): Promise<void> {
    const attempts = job.attempts + 1;
    const updatedAt = new Date().toISOString();
    if (attempts >= 5) {
      await this.redis.zadd(this.deadKey, Date.now(), JSON.stringify({ ...job, attempts, lastError: reason }));
      await this.redis.hset(this.statusKey(job.id), {
        status: 'dead_letter',
        attempts: String(attempts),
        lastError: reason.slice(0, 1000),
        updatedAt,
      });
      this.logger.error(`Email job ${job.id} moved to dead-letter queue after ${attempts} attempts.`);
      return;
    }

    const next: EmailJob = { ...job, attempts };
    const delayMs = Math.min(60_000, 1000 * 2 ** attempts);
    await this.redis.zadd(this.queueKey, Date.now() + delayMs, JSON.stringify(next));
    await this.redis.hset(this.statusKey(job.id), {
      status: 'retrying',
      attempts: String(attempts),
      lastError: reason.slice(0, 1000),
      updatedAt,
    });
    this.logger.warn(`Email job ${job.id} scheduled for retry ${attempts}/5.`);
  }
}
