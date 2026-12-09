import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  CreateMoyasarIntentDto,
  CreateTapChargeDto,
} from './dto/create-payment.dto';
import { IntegrationApiKeyGuard } from './integration-api-key.guard';
import { PaymentsService } from './payments.service';
import type {
  MoyasarWebhookPayload,
  TapWebhookPayload,
} from './payments.service';
import { WebhookEventQueueService } from './webhook-event-queue.service';

@ApiTags('payments')
@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentsService,
    private readonly events: WebhookEventQueueService,
  ) {}

  @Post('payments/tap/charges')
  @UseGuards(IntegrationApiKeyGuard)
  @ApiHeader({ name: 'x-integration-api-key', required: true })
  @ApiHeader({ name: 'idempotency-key', required: true })
  @ApiOperation({ summary: 'Create a Tap hosted checkout charge.' })
  createTapCharge(
    @Body() dto: CreateTapChargeDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (!idempotencyKey || idempotencyKey.length > 128) {
      throw new BadRequestException('Idempotency-Key header is required');
    }
    return this.payments.createTapCharge(dto, idempotencyKey);
  }

  @Get('payments/tap/charges/:id')
  @UseGuards(IntegrationApiKeyGuard)
  @ApiHeader({ name: 'x-integration-api-key', required: true })
  @ApiOperation({ summary: 'Retrieve a Tap charge from the provider.' })
  getTapCharge(@Param('id') id: string) {
    return this.payments.getTapCharge(id);
  }

  @Post('payments/moyasar/intents')
  @UseGuards(IntegrationApiKeyGuard)
  @ApiHeader({ name: 'x-integration-api-key', required: true })
  @ApiOperation({ summary: 'Create a Moyasar Payment Intent for client-side fulfillment.' })
  createMoyasarIntent(@Body() dto: CreateMoyasarIntentDto) {
    return this.payments.createMoyasarIntent(dto);
  }

  @Get('payments/moyasar/payments/:id')
  @UseGuards(IntegrationApiKeyGuard)
  @ApiHeader({ name: 'x-integration-api-key', required: true })
  @ApiOperation({ summary: 'Retrieve a Moyasar payment from the provider.' })
  getMoyasarPayment(@Param('id') id: string) {
    return this.payments.getMoyasarPayment(id);
  }

  @Post('webhooks/tap')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Verify and accept a Tap payment webhook.' })
  tapWebhook(
    @Body() payload: TapWebhookPayload,
    @Headers('hashstring') hashstring?: string,
  ) {
    this.payments.verifyTapWebhook(payload, hashstring ?? '');
    return this.events.enqueue({
      provider: 'tap',
      eventId: String(payload.id ?? ''),
      paymentId: String(payload.id ?? ''),
      status: String(payload.status ?? ''),
      ...(typeof payload.amount === 'number' ? { amount: payload.amount } : {}),
      ...(payload.currency ? { currency: payload.currency } : {}),
      ...(payload.reference?.order ? { orderId: payload.reference.order } : {}),
      ...(payload.transaction?.created
        ? { occurredAt: String(payload.transaction.created) }
        : {}),
    });
  }

  @Post('webhooks/moyasar')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({ summary: 'Verify and accept a Moyasar payment webhook.' })
  moyasarWebhook(
    @Body() payload: MoyasarWebhookPayload,
    @Headers('x-event-secret') eventSecret?: string,
  ) {
    this.payments.verifyMoyasarWebhook(payload, eventSecret);
    if (!payload.type?.startsWith('payment_') || !payload.data?.id) {
      return { accepted: true, provider: 'moyasar', eventType: payload.type ?? null };
    }
    return this.events.enqueue({
      provider: 'moyasar',
      eventId: String(payload.id ?? ''),
      paymentId: payload.data.id,
      status: String(payload.data.status ?? ''),
      ...(typeof payload.data.amount === 'number'
        ? { amount: payload.data.amount }
        : {}),
      ...(payload.data.currency ? { currency: payload.data.currency } : {}),
      ...(payload.data.invoice_id ? { orderId: payload.data.invoice_id } : {}),
      ...(payload.created_at ? { occurredAt: payload.created_at } : {}),
      ...(payload.data.metadata ? { metadata: payload.data.metadata } : {}),
    });
  }
}
