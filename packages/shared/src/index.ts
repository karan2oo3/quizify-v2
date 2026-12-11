// Types shared by the API and the web client.
// Type-only on purpose: both sides import with `import type`, so this package
// needs no build step and never ships runtime code.

export type ServiceStatus = 'up' | 'down';

export interface HealthResponse {
  status: 'ok' | 'degraded';
  services: {
    postgres: ServiceStatus;
    redis: ServiceStatus;
  };
}
