import type { RequestHandler } from 'express';

export interface RateLimit {
  max: number;
  windowMs: number;
}

/** Fixed-window limit per client IP. */
// shortcut: counts live in this process's memory, so each API instance limits separately; move to Redis when running more than one.
export function rateLimit({ max, windowMs }: RateLimit): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip ?? 'unknown';
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }
    entry.count += 1;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      res.status(429).json({ error: 'Too many attempts. Try again later.' });
      return;
    }
    next();
  };
}
