import type { AuthResponse, AuthUser } from '@quizify/shared';
import { Router, type CookieOptions, type RequestHandler, type Response } from 'express';
import { Prisma, type PrismaClient } from '../generated/prisma/client.js';
import { dummyHash, hashPassword, verifyPassword } from './password.js';
import { rateLimit, type RateLimit } from './rate-limit.js';
import {
  ACCESS_TTL_SECONDS,
  REFRESH_TTL_SECONDS,
  hashRefreshToken,
  newRefreshToken,
  signAccessToken,
  verifyAccessToken,
} from './tokens.js';

export interface AuthDeps {
  prisma: PrismaClient;
  jwtSecret: Uint8Array;
  /** Send cookies over HTTPS only. Off for local http development. */
  secureCookies: boolean;
  rateLimit?: RateLimit;
  /** Runs after an account is deleted, e.g. to take it off the leaderboard. */
  onDelete?: (userId: string) => Promise<void>;
}

export const ACCESS_COOKIE = 'qz_access';
export const REFRESH_COOKIE = 'qz_refresh';
// The refresh cookie is only sent to the auth endpoints that use it.
const REFRESH_PATH = '/api/auth';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Fields = Record<string, unknown>;

function text(body: Fields, name: string): string {
  const value = body[name];
  return typeof value === 'string' ? value : '';
}

/** Returns an error message, or null when the registration fields are valid. */
export function validateRegistration(email: string, password: string, displayName: string) {
  if (!EMAIL.test(email) || email.length > 254) return 'Enter a valid email address.';
  if (password.length < 8 || password.length > 128) return 'Password must be 8 to 128 characters.';
  if (displayName.length < 1 || displayName.length > 40)
    return 'Display name must be 1 to 40 characters.';
  return null;
}

const toAuthUser = (u: { id: string; email: string; displayName: string }): AuthUser => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
});

export function authRouter({
  prisma,
  jwtSecret,
  secureCookies,
  rateLimit: limit = { max: 20, windowMs: 10 * 60_000 },
  onDelete,
}: AuthDeps): Router {
  const router = Router();
  const limited = rateLimit(limit);
  const base: CookieOptions = { httpOnly: true, secure: secureCookies, sameSite: 'lax' };

  async function startSession(res: Response, user: AuthUser, status: number): Promise<void> {
    const refresh = newRefreshToken();
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: refresh.hash,
        expiresAt: new Date(Date.now() + REFRESH_TTL_SECONDS * 1000),
      },
    });
    res.cookie(ACCESS_COOKIE, await signAccessToken(user.id, jwtSecret), {
      ...base,
      path: '/',
      maxAge: ACCESS_TTL_SECONDS * 1000,
    });
    res.cookie(REFRESH_COOKIE, refresh.token, {
      ...base,
      path: REFRESH_PATH,
      maxAge: REFRESH_TTL_SECONDS * 1000,
    });
    res.status(status).json({ user } satisfies AuthResponse);
  }

  function clearCookies(res: Response): void {
    res.clearCookie(ACCESS_COOKIE, { ...base, path: '/' });
    res.clearCookie(REFRESH_COOKIE, { ...base, path: REFRESH_PATH });
  }

  router.post('/auth/register', limited, async (req, res) => {
    const body = (req.body ?? {}) as Fields;
    const email = text(body, 'email').trim().toLowerCase();
    const password = text(body, 'password');
    const displayName = text(body, 'displayName').trim();
    const invalid = validateRegistration(email, password, displayName);
    if (invalid) {
      res.status(400).json({ error: invalid });
      return;
    }
    try {
      const user = await prisma.user.create({
        data: { email, displayName, passwordHash: await hashPassword(password) },
      });
      await startSession(res, toAuthUser(user), 201);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      throw error;
    }
  });

  router.post('/auth/login', limited, async (req, res) => {
    const body = (req.body ?? {}) as Fields;
    const email = text(body, 'email').trim().toLowerCase();
    const password = text(body, 'password');
    const user = email ? await prisma.user.findUnique({ where: { email } }) : null;
    const ok = await verifyPassword(password, user?.passwordHash ?? dummyHash);
    if (!user || !ok) {
      res.status(401).json({ error: 'Email or password is incorrect.' });
      return;
    }
    await startSession(res, toAuthUser(user), 200);
  });

  router.post('/auth/refresh', async (req, res) => {
    const token = (req.cookies as Record<string, string | undefined>)[REFRESH_COOKIE];
    const session = token
      ? await prisma.session.findUnique({
          where: { tokenHash: hashRefreshToken(token) },
          include: { user: true },
        })
      : null;
    const fail = () => {
      clearCookies(res);
      res.status(401).json({ error: 'Session expired. Log in again.' });
    };
    if (!session || session.expiresAt <= new Date()) return fail();
    if (session.revokedAt) {
      // A rotated token came back: it may have been stolen, so end every session for this user.
      await prisma.session.updateMany({
        where: { userId: session.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return fail();
    }
    // Conditional update so two concurrent refreshes cannot both rotate the same token.
    const { count } = await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) return fail();
    await startSession(res, toAuthUser(session.user), 200);
  });

  router.post('/auth/logout', async (req, res) => {
    const token = (req.cookies as Record<string, string | undefined>)[REFRESH_COOKIE];
    if (token) {
      await prisma.session.updateMany({
        where: { tokenHash: hashRefreshToken(token), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    clearCookies(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth(jwtSecret), async (_req, res) => {
    const user = await prisma.user.findUnique({ where: { id: res.locals.userId as string } });
    if (!user) {
      clearCookies(res);
      res.status(401).json({ error: 'Log in to continue.' });
      return;
    }
    res.json({ user: toAuthUser(user) } satisfies AuthResponse);
  });

  // Asks for the password again so a session left open on someone else's screen cannot do this.
  router.delete('/me', limited, requireAuth(jwtSecret), async (req, res) => {
    const userId = res.locals.userId as string;
    const user = await prisma.user.findUnique({ where: { id: userId } });
    const ok = await verifyPassword(
      text((req.body ?? {}) as Fields, 'password'),
      user?.passwordHash ?? dummyHash,
    );
    if (!user) {
      clearCookies(res);
      res.status(401).json({ error: 'Log in to continue.' });
      return;
    }
    if (!ok) {
      res.status(403).json({ error: 'Password is incorrect.' });
      return;
    }
    // Sessions, attempts and their questions cascade from the user row.
    await prisma.user.delete({ where: { id: userId } });
    clearCookies(res);
    await onDelete?.(userId);
    res.status(204).end();
  });

  return router;
}

/** Rejects with 401 unless a valid access token cookie is present; sets `res.locals.userId`. */
export function requireAuth(jwtSecret: Uint8Array): RequestHandler {
  return async (req, res, next) => {
    const token = (req.cookies as Record<string, string | undefined>)[ACCESS_COOKIE];
    const userId = await verifyAccessToken(token, jwtSecret);
    if (!userId) {
      res.status(401).json({ error: 'Log in to continue.' });
      return;
    }
    res.locals.userId = userId;
    next();
  };
}
