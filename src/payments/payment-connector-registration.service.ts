import { Injectable, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConnectorRegistryService } from '../connectors/connector-registry.service';

@Injectable()
export class PaymentConnectorRegistration implements OnModuleInit {
  constructor(
    private readonly config: ConfigService,
    private readonly registry: ConnectorRegistryService,
  ) {}

  onModuleInit(): void {
    const tapEnabled = Boolean(this.config.get<string>('tapSecretKey'));
    const moyasarEnabled = Boolean(this.config.get<string>('moyasarSecretKey'));

    this.registry.register({
      id: 'tap-payments',
      name: 'Tap Payments',
      enabled: tapEnabled,
      checkHealth: async () => ({
        connectorId: 'tap-payments',
        status: tapEnabled ? 'up' : 'disabled',
        detail: tapEnabled
          ? 'Server credential configured; provider reachability is checked per request.'
          : 'TAP_SECRET_KEY is not configured.',
      }),
    });

    this.registry.register({
      id: 'moyasar-payments',
      name: 'Moyasar',
      enabled: moyasarEnabled,
      checkHealth: async () => ({
        connectorId: 'moyasar-payments',
        status: moyasarEnabled ? 'up' : 'disabled',
        detail: moyasarEnabled
          ? 'Server credential configured; provider reachability is checked per request.'
          : 'MOYASAR_SECRET_KEY is not configured.',
      }),
    });
  }
}
