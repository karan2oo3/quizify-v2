import { SignJWT, UnsecuredJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { testSecret } from '../test/auth-deps.js';
import { hashRefreshToken, newRefreshToken, signAccessToken, verifyAccessToken } from './tokens.js';

describe('access tokens', () => {
  it('round-trips the user id', async () => {
    const token = await signAccessToken('user-1', testSecret);
    await expect(verifyAccessToken(token, testSecret)).resolves.toBe('user-1');
  });

  it('rejects a token signed with another secret', async () => {
    const other = new TextEncoder().encode('another-secret-another-secret-12345');
    const token = await signAccessToken('user-1', other);
    await expect(verifyAccessToken(token, testSecret)).resolves.toBeNull();
  });

  it('rejects an expired token', async () => {
    const token = await new SignJWT()
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('user-1')
      .setIssuer('quizify')
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(testSecret);
    await expect(verifyAccessToken(token, testSecret)).resolves.toBeNull();
  });

  it('rejects an unsigned (alg: none) token', async () => {
    const token = new UnsecuredJWT().setSubject('user-1').setIssuer('quizify').encode();
    await expect(verifyAccessToken(token, testSecret)).resolves.toBeNull();
  });
});

describe('refresh tokens', () => {
  it('stores only a hash that matches the token', () => {
    const { token, hash } = newRefreshToken();
    expect(hash).not.toContain(token);
    expect(hashRefreshToken(token)).toBe(hash);
  });
});
