export interface Config {
  port: number;
  clientOrigin: string;
  databaseUrl: string;
  redisUrl: string;
  /** HMAC key for access tokens. */
  jwtSecret: Uint8Array;
  secureCookies: boolean;
}

type Env = Record<string, string | undefined>;

function required(env: Env, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable ${name}`);
  return value;
}

function jwtSecret(env: Env): Uint8Array {
  const secret = required(env, 'JWT_SECRET');
  // HS256 needs a key at least as long as its 256-bit output to be as strong as advertised.
  if (Buffer.byteLength(secret) < 32) throw new Error('JWT_SECRET must be at least 32 bytes');
  return new TextEncoder().encode(secret);
}

export function loadConfig(env: Env = process.env): Config {
  const port = Number(env.PORT ?? 4000);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`Invalid PORT: ${env.PORT}`);

  return {
    port,
    clientOrigin: env.CLIENT_ORIGIN ?? 'http://localhost:5173',
    databaseUrl: required(env, 'DATABASE_URL'),
    redisUrl: required(env, 'REDIS_URL'),
    jwtSecret: jwtSecret(env),
    // Secure cookies need HTTPS; local development runs on plain http.
    secureCookies: env.NODE_ENV === 'production',
  };
}

/** Loads the repo-root .env (src/ and dist/ both sit two levels below it) if present. */
export function loadDotEnv(): void {
  try {
    process.loadEnvFile(new URL('../../../.env', import.meta.url));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
}
