/**
 * Contract that every external-system connector must implement.
 *
 * A connector adapts one external system (payments, e-invoicing, delivery, etc.) to the
 * Restopos platform. Connectors depend on STABLE CORE API CONTRACTS and never write to
 * the core database directly. Concrete connectors are added in Phase 07.
 */
export interface ConnectorHealth {
  connectorId: string;
  status: 'up' | 'down' | 'disabled';
  detail?: string;
}

export interface Connector {
  /** Stable, unique identifier, e.g. "zatca-einvoicing". */
  readonly id: string;

  /** Human-readable name. */
  readonly name: string;

  /** Whether the connector is enabled by configuration. */
  readonly enabled: boolean;

  /** Lightweight reachability/health check for this connector's external system. */
  checkHealth(): Promise<ConnectorHealth>;
}
