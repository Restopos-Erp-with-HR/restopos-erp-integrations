import { HealthService } from './health.service';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';

describe('HealthService', () => {
  it('liveness returns ok', () => {
    const config = {
      get: (key: string) =>
        key === 'redisUrl' ? 'redis://localhost:6379' : 'http://localhost:3001/api/v1',
    } as unknown as ConfigService;
    const http = { get: jest.fn() } as unknown as HttpService;

    const service = new HealthService(config, http);
    const result = service.liveness();
    expect(result.status).toBe('ok');
    expect(typeof result.timestamp).toBe('string');
  });
});
