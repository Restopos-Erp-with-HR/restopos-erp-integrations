import {
  BadGatewayException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { firstValueFrom } from 'rxjs';
import {
  CreateMoyasarIntentDto,
  CreateTapChargeDto,
} from './dto/create-payment.dto';

export interface TapWebhookPayload extends Record<string, unknown> {
  id?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
  created?: string | number;
  reference?: { gateway?: string; payment?: string };
  transaction?: { created?: string | number };
}

export interface MoyasarWebhookPayload extends Record<string, unknown> {
  id?: string;
  type?: string;
  created_at?: string;
  secret_token?: string;
  data?: {
    id?: string;
    status?: string;
    amount?: number;
    currency?: string;
    invoice_id?: string | null;
    metadata?: Record<string, string>;
  };
}

interface TapCharge {
  id: string;
  status: string;
  amount: number;
  currency: string;
  reference?: { order?: string; payment?: string; gateway?: string };
  transaction?: { url?: string; created?: string };
  redirect?: { url?: string };
}

interface MoyasarIntent {
  id: string;
  status: string;
  amount: number;
  currency: string;
  client_secret: string;
  expires_at: string;
}

interface MoyasarPayment {
  id: string;
  status: string;
  amount: number;
  currency: string;
  invoice_id?: string | null;
  metadata?: Record<string, string>;
}

@Injectable()
export class PaymentsService {
  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {}

  async createTapCharge(dto: CreateTapChargeDto, idempotencyKey: string) {
    const secret = this.requiredConfig('tapSecretKey');
    const body = {
      amount: dto.amount,
      currency: dto.currency,
      customer_initiated: true,
      customer: {
        first_name: dto.customer.firstName,
        last_name: dto.customer.lastName,
        email: dto.customer.email,
        ...(dto.customer.phoneNumber
          ? {
              phone: {
                country_code: dto.customer.phoneCountryCode ?? '966',
                number: dto.customer.phoneNumber,
              },
            }
          : {}),
      },
      source: { id: 'src_all' },
      redirect: { url: dto.redirectUrl },
      post: { url: dto.webhookUrl },
      reference: { order: dto.orderId, idempotent: idempotencyKey },
    };

    try {
      const response = await firstValueFrom(
        this.http.post<TapCharge>(
          'https://api.tap.company/v2/charges/',
          body,
          {
            headers: {
              Authorization: 'Bearer ' + secret,
              accept: 'application/json',
              'content-type': 'application/json',
            },
          },
        ),
      );
      return {
        provider: 'tap',
        paymentId: response.data.id,
        status: response.data.status,
        amount: response.data.amount,
        currency: response.data.currency,
        orderId: response.data.reference?.order ?? dto.orderId,
        redirectUrl:
          response.data.transaction?.url ?? response.data.redirect?.url ?? null,
      };
    } catch (error) {
      throw this.gatewayError('Tap', error);
    }
  }

  async getTapCharge(id: string) {
    const secret = this.requiredConfig('tapSecretKey');
    try {
      const response = await firstValueFrom(
        this.http.get<TapCharge>(
          `https://api.tap.company/v2/charges/${encodeURIComponent(id)}`,
          { headers: { Authorization: `Bearer ${secret}` } },
        ),
      );
      return response.data;
    } catch (error) {
      throw this.gatewayError('Tap', error);
    }
  }

  async createMoyasarIntent(dto: CreateMoyasarIntentDto) {
    const secret = this.requiredConfig('moyasarSecretKey');
    const authorization = Buffer.from(secret + ':').toString('base64');
    try {
      const response = await firstValueFrom(
        this.http.post<MoyasarIntent>(
          'https://api.moyasar.com/v1/payment_intents',
          {
            amount: dto.amount,
            currency: dto.currency,
            description: dto.description,
            ...(dto.callbackUrl ? { callback_url: dto.callbackUrl } : {}),
          },
          {
            headers: {
              Authorization: 'Basic ' + authorization,
              accept: 'application/json',
              'content-type': 'application/json',
            },
          },
        ),
      );
      return {
        provider: 'moyasar',
        intentId: response.data.id,
        status: response.data.status,
        amount: response.data.amount,
        currency: response.data.currency,
        clientSecret: response.data.client_secret,
        expiresAt: response.data.expires_at,
      };
    } catch (error) {
      throw this.gatewayError('Moyasar', error);
    }
  }

  async getMoyasarPayment(id: string) {
    const secret = this.requiredConfig('moyasarSecretKey');
    const authorization = Buffer.from(`${secret}:`).toString('base64');
    try {
      const response = await firstValueFrom(
        this.http.get<MoyasarPayment>(
          `https://api.moyasar.com/v1/payments/${encodeURIComponent(id)}`,
          { headers: { Authorization: `Basic ${authorization}` } },
        ),
      );
      return response.data;
    } catch (error) {
      throw this.gatewayError('Moyasar', error);
    }
  }

  verifyTapWebhook(payload: TapWebhookPayload, receivedHash: string): void {
    const secret = this.requiredConfig('tapSecretKey');
    const reference = payload.reference ?? {};
    const transaction = payload.transaction ?? {};
    const id = String(payload.id ?? '');
    const currency = String(payload.currency ?? '').toUpperCase();
    const amount = Number(payload.amount);
    const status = String(payload.status ?? '');
    const created = String(transaction.created ?? payload.created ?? '');

    if (
      !id ||
      !currency ||
      !Number.isFinite(amount) ||
      !status ||
      !created ||
      !receivedHash
    ) {
      throw new UnauthorizedException('Incomplete Tap webhook signature fields');
    }

    const gatewayReference = String(reference.gateway ?? '');
    const paymentReference = String(reference.payment ?? '');
    const canonical = [
      `x_id${id}`,
      `x_amount${this.formatAmount(amount, currency)}`,
      `x_currency${currency}`,
      `x_gateway_reference${gatewayReference}`,
      `x_payment_reference${paymentReference}`,
      `x_status${status}`,
      `x_created${created}`,
    ].join('');
    const expected = createHmac('sha256', secret).update(canonical).digest('hex');
    this.assertSignature(expected, receivedHash);
  }

  verifyMoyasarWebhook(
    payload: MoyasarWebhookPayload,
    receivedSecret?: string,
  ): void {
    const expected = this.requiredConfig('moyasarWebhookSecret');
    const payloadSecret = String(payload.secret_token ?? '');
    const headerSecret = receivedSecret ?? '';
    const supplied = payloadSecret || headerSecret;

    if (!supplied) {
      throw new UnauthorizedException('Missing Moyasar webhook secret');
    }
    this.assertSignature(expected, supplied);
    if (payloadSecret && headerSecret) {
      this.assertSignature(expected, headerSecret);
    }
  }

  private requiredConfig(key: string): string {
    const value = this.config.get<string>(key);
    if (!value) {
      throw new BadGatewayException(`Payment provider configuration missing: ${key}`);
    }
    return value;
  }

  private assertSignature(expected: string, received: string): void {
    const left = Buffer.from(expected.toLowerCase());
    const right = Buffer.from(received.toLowerCase());
    if (left.length !== right.length || !timingSafeEqual(left, right)) {
      throw new UnauthorizedException('Invalid payment webhook signature');
    }
  }

  private formatAmount(amount: number, currency: string): string {
    const threeDecimalCurrencies = new Set(['BHD', 'JOD', 'KWD', 'OMR']);
    const zeroDecimalCurrencies = new Set(['JPY', 'KRW']);
    const digits = threeDecimalCurrencies.has(currency)
      ? 3
      : zeroDecimalCurrencies.has(currency)
        ? 0
        : 2;
    return amount.toFixed(digits);
  }

  private gatewayError(provider: string, error: unknown): BadGatewayException {
    const candidate = error as {
      response?: { status?: number; data?: { message?: string } };
    };
    const status = candidate.response?.status;
    const message = candidate.response?.data?.message;
    return new BadGatewayException({
      message: `${provider} payment request failed`,
      providerStatus: status,
      providerMessage: message,
    });
  }
}
