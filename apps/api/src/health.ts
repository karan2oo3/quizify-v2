import type { HealthResponse, ServiceStatus } from '@quizify/shared';

/** Resolves when the dependency is reachable, rejects otherwise. */
export type HealthCheck = () => Promise<unknown>;

export interface HealthChecks {
  postgres: HealthCheck;
  redis: HealthCheck;
}

async function probe(check: HealthCheck, timeoutMs: number): Promise<ServiceStatus> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('health check timed out')), timeoutMs);
  });
  try {
    await Promise.race([check(), timeout]);
    return 'up';
  } catch {
    return 'down';
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHealth(
  checks: HealthChecks,
  timeoutMs: number,
): Promise<HealthResponse> {
  const [postgres, redis] = await Promise.all([
    probe(checks.postgres, timeoutMs),
    probe(checks.redis, timeoutMs),
  ]);
  const status = postgres === 'up' && redis === 'up' ? 'ok' : 'degraded';
  return { status, services: { postgres, redis } };
}
