import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConnectorsModule } from '../connectors/connectors.module';
import { IntegrationApiKeyGuard } from './integration-api-key.guard';
import { PaymentConnectorRegistration } from './payment-connector-registration.service';
import { PaymentsController } from './payments.controller';
import { PaymentsService } from './payments.service';
import { WebhookEventQueueService } from './webhook-event-queue.service';

@Module({
  imports: [
    HttpModule.register({ timeout: 15000, maxRedirects: 0 }),
    ConnectorsModule,
  ],
  controllers: [PaymentsController],
  providers: [
    PaymentsService,
    IntegrationApiKeyGuard,
    WebhookEventQueueService,
    PaymentConnectorRegistration,
  ],
})
export class PaymentsModule {}
