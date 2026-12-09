import { Injectable } from '@nestjs/common';

interface HttpMetric {
  method: string;
  route: string;
  status: number;
  count: number;
  durationSum: number;
}

@Injectable()
export class MetricsService {
  private readonly requests = new Map<string, HttpMetric>();

  recordHttpRequest(method: string, route: string, status: number, durationSeconds: number): void {
    const key = JSON.stringify([method, route, status]);
    const metric = this.requests.get(key) ?? {
      method,
      route,
      status,
      count: 0,
      durationSum: 0,
    };
    metric.count += 1;
    metric.durationSum += Math.max(0, durationSeconds);
    this.requests.set(key, metric);
  }

  renderPrometheus(): string {
    const lines = [
      '# HELP restopos_http_requests_total Total completed HTTP requests.',
      '# TYPE restopos_http_requests_total counter',
    ];
    const metrics = [...this.requests.values()].sort(
      (a, b) =>
        a.method.localeCompare(b.method) ||
        a.route.localeCompare(b.route) ||
        a.status - b.status,
    );

    for (const metric of metrics) {
      const labels = `method="${this.escape(metric.method)}",route="${this.escape(metric.route)}",status="${metric.status}"`;
      lines.push(`restopos_http_requests_total{${labels}} ${metric.count}`);
    }

    lines.push(
      '# HELP restopos_http_request_duration_seconds_sum Sum of completed HTTP request durations.',
      '# TYPE restopos_http_request_duration_seconds_sum counter',
    );
    for (const metric of metrics) {
      const labels = `method="${this.escape(metric.method)}",route="${this.escape(metric.route)}",status="${metric.status}"`;
      lines.push(
        `restopos_http_request_duration_seconds_sum{${labels}} ${metric.durationSum.toFixed(6)}`,
      );
    }

    lines.push(
      '# HELP restopos_http_request_duration_seconds_count Number of completed HTTP request durations.',
      '# TYPE restopos_http_request_duration_seconds_count counter',
    );
    for (const metric of metrics) {
      const labels = `method="${this.escape(metric.method)}",route="${this.escape(metric.route)}",status="${metric.status}"`;
      lines.push(`restopos_http_request_duration_seconds_count{${labels}} ${metric.count}`);
    }

    const memory = process.memoryUsage();
    lines.push(
      '# HELP process_uptime_seconds Process uptime in seconds.',
      '# TYPE process_uptime_seconds gauge',
      `process_uptime_seconds ${process.uptime().toFixed(3)}`,
      '# HELP process_resident_memory_bytes Resident memory size in bytes.',
      '# TYPE process_resident_memory_bytes gauge',
      `process_resident_memory_bytes ${memory.rss}`,
      '# HELP process_heap_used_bytes V8 heap used in bytes.',
      '# TYPE process_heap_used_bytes gauge',
      `process_heap_used_bytes ${memory.heapUsed}`,
    );

    return lines.join('\n') + '\n';
  }

  private escape(value: string): string {
    return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
  }
}
