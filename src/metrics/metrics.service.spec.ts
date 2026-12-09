import { MetricsService } from './metrics.service';

describe('MetricsService', () => {
  it('renders counters and duration summaries with escaped labels', () => {
    const metrics = new MetricsService();
    metrics.recordHttpRequest('GET', '/api/v1/items/:id', 200, 0.125);
    metrics.recordHttpRequest('GET', '/api/v1/items/:id', 200, 0.075);
    metrics.recordHttpRequest('POST', '/api/v1/secret"route', 403, 0.01);

    const output = metrics.renderPrometheus();
    expect(output).toContain(
      'restopos_http_requests_total{method="GET",route="/api/v1/items/:id",status="200"} 2',
    );
    expect(output).toContain(
      'restopos_http_request_duration_seconds_sum{method="GET",route="/api/v1/items/:id",status="200"} 0.200000',
    );
    expect(output).toContain('route="/api/v1/secret\\"route"');
    expect(output).toContain('process_uptime_seconds');
    expect(output).toContain('process_resident_memory_bytes');
  });
});
