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

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
}

/** Body of a successful register, login, refresh or `GET /api/me`. */
export interface AuthResponse {
  user: AuthUser;
}

/** Body of every 4xx/5xx response from `/api`. */
export interface ApiError {
  error: string;
}
