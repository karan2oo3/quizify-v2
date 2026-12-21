import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const secret = 'x'.repeat(32);
const base = { DATABASE_URL: 'postgresql://x', REDIS_URL: 'redis://x', JWT_SECRET: secret };

describe('loadConfig', () => {
  it('applies defaults for optional values', () => {
    expect(loadConfig(base)).toEqual({
      port: 4000,
      clientOrigin: 'http://localhost:5173',
      databaseUrl: 'postgresql://x',
      redisUrl: 'redis://x',
      jwtSecret: new TextEncoder().encode(secret),
      secureCookies: false,
    });
  });

  it('fails fast when a required variable is missing', () => {
    expect(() => loadConfig({ REDIS_URL: 'redis://x', JWT_SECRET: secret })).toThrow(
      'DATABASE_URL',
    );
  });

  it('rejects a non-numeric PORT', () => {
    expect(() => loadConfig({ ...base, PORT: 'abc' })).toThrow('Invalid PORT');
  });

  it('rejects a JWT_SECRET shorter than 32 bytes', () => {
    expect(() => loadConfig({ ...base, JWT_SECRET: 'short' })).toThrow('at least 32 bytes');
  });

  it('requires secure cookies in production', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).secureCookies).toBe(true);
  });
});
