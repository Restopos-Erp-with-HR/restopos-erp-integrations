import { HttpService } from '@nestjs/axios';
import {
  BadRequestException,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { createCipheriv, createDecipheriv, randomBytes, randomUUID } from 'node:crypto';
import { firstValueFrom } from 'rxjs';
import { QueueEmailDto } from './dto/email.dto';

type EncryptedPayload = { iv: string; tag: string; ciphertext: string };
type EmailJob = {
  id: string;
  tenantId: string;
  idempotencyKey?: string;
  attempts: number;
  createdAt: string;
  encryptedPayload: EncryptedPayload;
};
type EmailPayload = Pick<QueueEmailDto, 'to' | 'subject' | 'text' | 'html'>;

const ENQUEUE_EMAIL_SCRIPT = `
if ARGV[7] == '1' then
  local existing = redis.call('GET', KEYS[1])
  if existing then
    return {existing, 0}
  end
  redis.call('SET', KEYS[1], ARGV[1], 'EX', ARGV[2])
end
redis.call('ZADD', KEYS[2], ARGV[3], ARGV[4])
redis.call(
  'HSET',
  KEYS[3],
  'tenantId', ARGV[5],
  'status', 'queued',
  'attempts', '0',
  'createdAt', ARGV[6],
  'updatedAt', ARGV[6]
)
redis.call('EXPIRE', KEYS[3], 7776000)
return {ARGV[1], 1}
`;

const CLAIM_DUE_SCRIPT = `
local items = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1], 'LIMIT', 0, ARGV[3])
local claimed = {}
for _, item in ipairs(items) do
  if redis.call('ZREM', KEYS[1], item) == 1 then
    redis.call('ZADD', KEYS[2], ARGV[2], item)
    table.insert(claimed, item)
  end
end
return claimed
`;

const REQUEUE_EXPIRED_SCRIPT = `
local items = redis.call('ZRANGEBYSCORE', KEYS[1], '-inf', ARGV[1])
for _, item in ipairs(items) do
  if redis.call('ZREM', KEYS[1], item) == 1 then
    redis.call('ZADD', KEYS[2], ARGV[1], item)
  end
end
return #items
`;

@Injectable()
export class EmailQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(EmailQueueService.name);
  private readonly redis: Redis;
  private readonly queueKey = 'restopos:notifications:email:queue';
  private readonly deadKey = 'restopos:notifications:email:dead';
  private readonly processingKey = 'restopos:notifications:email:processing';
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
    this.redis.on('error', (error) => this.logger.warn(error.message));
  }

  async onModuleInit(): Promise<void> {
    await this.redis.connect().catch(() => undefined);
    this.timer = setInterval(() => void this.processDue(), 1000);
  }

  async onModuleDestroy(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    await this.redis.quit().catch(() => undefined);
  }

  async enqueue(
    input: QueueEmailDto,
  ): Promise<{ id: string; status: string; duplicate?: boolean }> {
    if (!input.text?.trim() && !input.html?.trim()) {
      throw new BadRequestException('An email must include text or HTML content.');
    }
    if (this.redis.status !== 'ready') {
      throw new ServiceUnavailableException('Notification queue is unavailable.');
    }
    if (
      !this.config.get<string>('emailDeliveryEndpoint') ||
      !this.config.get<string>('emailDeliveryToken')
    ) {
      throw new ServiceUnavailableException('Email delivery provider is not configured.');
    }

    const job: EmailJob = {
      id: randomUUID(),
      tenantId: input.tenantId,
      idempotencyKey: input.idempotencyKey,
      attempts: 0,
      createdAt: new Date().toISOString(),
      encryptedPayload: this.encryptPayload({
        to: input.to,
        subject: input.subject,
        text: input.text,
        html: input.html,
      }),
    };

    const idempotencyRedisKey = input.idempotencyKey
      ? `restopos:notifications:email:idempotency:${input.tenantId}:${input.idempotencyKey}`
      : this.statusKey(job.id);
    const result = (await this.redis.eval(
      ENQUEUE_EMAIL_SCRIPT,
      3,
      idempotencyRedisKey,
      this.queueKey,
      this.statusKey(job.id),
      job.id,
      '604800',
      String(Date.now()),
      JSON.stringify(job),
      job.tenantId,
      job.createdAt,
      input.idempotencyKey ? '1' : '0',
    )) as [string, number];
    const [id, created] = result;
    if (Number(created) === 0) {
      const existingStatus = await this.getStatus(id, input.tenantId);
      const status = existingStatus?.status ?? 'queued';
      return { id, status, duplicate: true };
    }
    return { id, status: 'queued' };
  }

  async getStats() {
    if (this.redis.status !== 'ready') {
      throw new ServiceUnavailableException('Notification queue is unavailable.');
    }
    const [queued, processing, deadLetter] = await Promise.all([
      this.redis.zcard(this.queueKey),
      this.redis.zcard(this.processingKey),
      this.redis.zcard(this.deadKey),
    ]);
    return { queued, processing, deadLetter };
  }

  async getStatus(id: string, tenantId: string): Promise<Record<string, string> | null> {
    const status = await this.redis.hgetall(this.statusKey(id));
    if (!Object.keys(status).length || status.tenantId !== tenantId) return null;
    return status;
  }

  private encryptionKey(): Buffer {
    const encoded = this.config.get<string>('emailQueueEncryptionKey') ?? '';
    const key = Buffer.from(encoded, 'base64');
    if (key.length !== 32) {
      throw new ServiceUnavailableException(
        'EMAIL_QUEUE_ENCRYPTION_KEY must be a base64-encoded 32-byte key.',
      );
    }
    return key;
  }

  private encryptPayload(payload: EmailPayload): EncryptedPayload {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey(), iv);
    const ciphertext = Buffer.concat([
      cipher.update(JSON.stringify(payload), 'utf8'),
      cipher.final(),
    ]);
    return {
      iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64'),
    };
  }

  private decryptPayload(job: EmailJob): EmailPayload {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey(),
      Buffer.from(job.encryptedPayload.iv, 'base64'),
    );
    decipher.setAuthTag(Buffer.from(job.encryptedPayload.tag, 'base64'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(job.encryptedPayload.ciphertext, 'base64')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(plaintext) as EmailPayload;
  }

  private statusKey(id: string): string {
    return `restopos:notifications:email:status:${id}`;
  }

  private async processDue(): Promise<void> {
    if (this.processing || this.redis.status !== 'ready') return;
    this.processing = true;
    try {
      const now = Date.now();
      await this.requeueExpired(now);
      const due = (await this.redis.eval(
        CLAIM_DUE_SCRIPT,
        2,
        this.queueKey,
        this.processingKey,
        String(now),
        String(now + 300_000),
        '10',
      )) as string[];

      for (const member of due) {
        let job: EmailJob;
        try {
          job = JSON.parse(member) as EmailJob;
        } catch (error) {
          await this.redis.zrem(this.processingKey, member);
          await this.redis.zadd(this.deadKey, Date.now(), member);
          this.logger.error('Malformed email queue item moved to dead-letter queue.', error);
          continue;
        }

        try {
          await this.deliver(job);
          await this.redis.zrem(this.processingKey, member);
          await this.redis.hset(this.statusKey(job.id), {
            status: 'sent',
            attempts: String(job.attempts + 1),
            updatedAt: new Date().toISOString(),
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Email delivery failed';
          await this.retryOrDeadLetter(job, member, message);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(`Email queue poll failed: ${message}`);
    } finally {
      this.processing = false;
    }
  }

  private async requeueExpired(now: number): Promise<void> {
    await this.redis.eval(
      REQUEUE_EXPIRED_SCRIPT,
      2,
      this.processingKey,
      this.queueKey,
      String(now),
    );
  }

  private async deliver(job: EmailJob): Promise<void> {
    const endpoint = this.config.get<string>('emailDeliveryEndpoint');
    const token = this.config.get<string>('emailDeliveryToken');
    if (!endpoint || !token) {
      throw new Error('Email delivery endpoint/token is not configured.');
    }
    const payload = this.decryptPayload(job);
    await firstValueFrom(
      this.http.post(
        endpoint,
        {
          ...payload,
          metadata: {
            notificationId: job.id,
            tenantId: job.tenantId,
            idempotencyKey: job.idempotencyKey,
          },
        },
        {
          headers: { Authorization: `Bearer ${token}` },
          timeout: 15000,
        },
      ),
    );
  }

  private async retryOrDeadLetter(
    job: EmailJob,
    originalMember: string,
    reason: string,
  ): Promise<void> {
    await this.redis.zrem(this.processingKey, originalMember);
    const attempts = job.attempts + 1;
    const updatedAt = new Date().toISOString();
    if (attempts >= 5) {
      await this.redis.zadd(
        this.deadKey,
        Date.now(),
        JSON.stringify({
          ...job,
          attempts,
          lastError: reason,
        }),
      );
      await this.redis.hset(this.statusKey(job.id), {
        status: 'dead_letter',
        attempts: String(attempts),
        lastError: reason.slice(0, 1000),
        updatedAt,
      });
      this.logger.error(`Email job ${job.id} dead-lettered after ${attempts} attempts.`);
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
