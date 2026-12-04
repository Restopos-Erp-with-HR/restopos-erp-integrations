import { Injectable, Logger } from '@nestjs/common';
import { Connector, ConnectorHealth } from './connector.interface';

/**
 * Registry of available connectors. Concrete connectors register here in Phase 07.
 * In Phase 01 the registry is empty by design — it only establishes the contract and
 * the discovery/health surface.
 */
@Injectable()
export class ConnectorRegistryService {
  private readonly logger = new Logger(ConnectorRegistryService.name);
  private readonly connectors = new Map<string, Connector>();

  register(connector: Connector): void {
    if (this.connectors.has(connector.id)) {
      throw new Error(`Connector already registered: ${connector.id}`);
    }
    this.connectors.set(connector.id, connector);
    this.logger.log(`Registered connector: ${connector.id}`);
  }

  list(): Array<Pick<Connector, 'id' | 'name' | 'enabled'>> {
    return Array.from(this.connectors.values()).map((c) => ({
      id: c.id,
      name: c.name,
      enabled: c.enabled,
    }));
  }

  async healthAll(): Promise<ConnectorHealth[]> {
    return Promise.all(Array.from(this.connectors.values()).map((c) => c.checkHealth()));
  }
}
