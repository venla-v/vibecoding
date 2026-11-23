import type { RequestHandler } from 'express';
import { HttpError } from './errors.js';

export interface RateLimitOptions {
  max: number;
  windowMs: number;
  now: () => number;
  /** Bucket name, so different endpoints have separate counters. */
  name: string;
}

/**
 * Simple in-memory fixed-window rate limiter keyed by client IP + bucket name.
 * Sufficient for a single instance; a shared store (e.g. Redis) would be needed for
 * horizontal scaling (NFR-34) and can be swapped in behind the same middleware shape.
 */
export function rateLimit(opts: RateLimitOptions): RequestHandler {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return (req, res, next) => {
    if (opts.max <= 0) return next();
    const now = opts.now();
    const key = `${opts.name}:${req.ip ?? 'unknown'}`;
    let entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + opts.windowMs };
      hits.set(key, entry);
      if (hits.size > 10_000) {
        for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      }
    }
    entry.count++;
    res.setHeader('RateLimit-Limit', String(opts.max));
    res.setHeader('RateLimit-Remaining', String(Math.max(0, opts.max - entry.count)));
    if (entry.count > opts.max) {
      res.setHeader('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return next(new HttpError(429, 'rate_limited', 'Too many requests, please try again later'));
    }
    next();
  };
}
