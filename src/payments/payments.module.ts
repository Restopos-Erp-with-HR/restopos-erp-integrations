import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { IntegrationApiKeyGuard } from './integration-api-key.guard';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { WebhookEventQueueService } from './webhook-event-queue.service';

@Module({
  imports: [HttpModule.register({ timeout: 15000, maxRedirects: 0 })],
  controllers: [PaymentsController],
  providers: [PaymentsService, IntegrationApiKeyGuard, WebhookEventQueueService],
})
export class PaymentsModule {}
