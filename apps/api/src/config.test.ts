import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

const base = { DATABASE_URL: 'postgresql://x', REDIS_URL: 'redis://x' };

describe('loadConfig', () => {
  it('applies defaults for optional values', () => {
    expect(loadConfig(base)).toEqual({
      port: 4000,
      clientOrigin: 'http://localhost:5173',
      databaseUrl: 'postgresql://x',
      redisUrl: 'redis://x',
    });
  });

  it('fails fast when a required variable is missing', () => {
    expect(() => loadConfig({ REDIS_URL: 'redis://x' })).toThrow('DATABASE_URL');
  });

  it('rejects a non-numeric PORT', () => {
    expect(() => loadConfig({ ...base, PORT: 'abc' })).toThrow('Invalid PORT');
  });
});
