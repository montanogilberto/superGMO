import type { RequestHandler } from 'express';

/** Fixed one-minute window per IP, in memory. Enough to stop code guessing on a single instance. */
export function rateLimit(perMinute: number): RequestHandler {
  let windowStart = Date.now();
  let hits = new Map<string, number>();
  return (req, res, next) => {
    if (Date.now() - windowStart > 60_000) { windowStart = Date.now(); hits = new Map(); }
    // Azure's proxy forwards "ip:port"; with the port, every connection would look like a new visitor.
    const ip = (req.ip ?? 'unknown').replace(/^(\d+(?:\.\d+){3}):\d+$/, '$1');
    const n = (hits.get(ip) ?? 0) + 1;
    hits.set(ip, n);
    if (n > perMinute) { res.status(429).set('Retry-After', '60').json({ error: 'RATE_LIMITED' }); return; }
    next();
  };
}
