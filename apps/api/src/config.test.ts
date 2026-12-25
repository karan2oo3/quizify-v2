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
      trustProxy: 0,
      fixedQuestions: false,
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

  it('rejects a negative or non-numeric TRUST_PROXY', () => {
    expect(() => loadConfig({ ...base, TRUST_PROXY: '-1' })).toThrow('Invalid TRUST_PROXY');
    expect(() => loadConfig({ ...base, TRUST_PROXY: 'yes' })).toThrow('Invalid TRUST_PROXY');
  });

  it('rejects a JWT_SECRET shorter than 32 bytes', () => {
    expect(() => loadConfig({ ...base, JWT_SECRET: 'short' })).toThrow('at least 32 bytes');
  });

  it('switches to fixed questions only outside production', () => {
    expect(loadConfig({ ...base, QUESTION_BANK: 'fixed' }).fixedQuestions).toBe(true);
    expect(() => loadConfig({ ...base, QUESTION_BANK: 'nope' })).toThrow('Invalid QUESTION_BANK');
    expect(() => loadConfig({ ...base, QUESTION_BANK: 'fixed', NODE_ENV: 'production' })).toThrow(
      'cannot run in production',
    );
  });

  it('requires secure cookies in production', () => {
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).secureCookies).toBe(true);
  });
});
