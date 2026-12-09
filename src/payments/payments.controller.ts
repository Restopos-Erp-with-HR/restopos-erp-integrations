import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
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
import {
  MoyasarWebhookPayload,
  PaymentsService,
  TapWebhookPayload,
} from './payments.service';

@ApiTags('payments')
@Controller()
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post('payments/tap/charges')
  @UseGuards(IntegrationApiKeyGuard)
  @ApiHeader({ name: 'x-integration-api-key', required: true })
  @ApiHeader({ name: 'idempotency-key', required: true })
  @ApiOperation({ summary: 'Create a Tap hosted checkout charge.' })
  createTapCharge(
    @Body() dto: CreateTapChargeDto,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    if (!idempotencyKey) {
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
  @ApiOperation({ summary: 'Verify and accept a Tap payment webhook.' })
  tapWebhook(
    @Body() payload: TapWebhookPayload,
    @Headers('hashstring') hashstring?: string,
  ) {
    this.payments.verifyTapWebhook(payload, hashstring ?? '');
    return {
      accepted: true,
      provider: 'tap',
      eventId: payload.id ?? null,
      paymentId: payload.id ?? null,
      status: payload.status ?? null,
    };
  }

  @Post('webhooks/moyasar')
  @ApiOperation({ summary: 'Verify and accept a Moyasar payment webhook.' })
  moyasarWebhook(
    @Body() payload: MoyasarWebhookPayload,
    @Headers('x-event-secret') eventSecret?: string,
  ) {
    this.payments.verifyMoyasarWebhook(payload, eventSecret);
    return {
      accepted: true,
      provider: 'moyasar',
      eventId: payload.id ?? null,
      eventType: payload.type ?? null,
      paymentId: payload.data?.id ?? null,
      status: payload.data?.status ?? null,
    };
  }
}
