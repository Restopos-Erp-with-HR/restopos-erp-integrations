export interface AppConfig {
  nodeEnv: string;
  port: number;
  apiPrefix: string;
  coreApiBaseUrl: string;
  redisUrl: string;
  logLevel: string;
  integrationsApiKey: string;
  tapSecretKey: string;
  moyasarSecretKey: string;
  moyasarWebhookSecret: string;
}

export default (): AppConfig => ({
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: parseInt(process.env.PORT ?? '3003', 10),
  apiPrefix: process.env.API_PREFIX ?? 'api/v1',
  coreApiBaseUrl: process.env.CORE_API_BASE_URL ?? 'http://localhost:3001/api/v1',
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  integrationsApiKey: process.env.INTEGRATIONS_API_KEY ?? '',
  tapSecretKey: process.env.TAP_SECRET_KEY ?? '',
  moyasarSecretKey: process.env.MOYASAR_SECRET_KEY ?? '',
  moyasarWebhookSecret: process.env.MOYASAR_WEBHOOK_SECRET ?? '',
});
