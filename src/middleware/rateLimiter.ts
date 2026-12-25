import type { NextFunction, Request, Response } from "express";
import { RateLimitError } from "../helpers/shared.js";

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  nowFn?: () => number;
}

/**
 * Limitador de tasa en memoria por ventana deslizante e IP.
 * Mantiene complejidad acotada purgando timestamps expirados en cada chequeo.
 */
export class SlidingWindowRateLimiter {
  private readonly hits = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly nowFn: () => number;

  constructor(options: RateLimiterOptions) {
    this.windowMs = Math.max(1000, options.windowMs);
    this.maxRequests = Math.max(1, options.maxRequests);
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  consume(key: string): { allowed: boolean; retryAfterSeconds: number } {
    const now = this.nowFn();
    const cutoff = now - this.windowMs;
    const recent = (this.hits.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? now;
      const retryAfterSeconds = Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000));
      this.hits.set(key, recent);
      return { allowed: false, retryAfterSeconds };
    }

    recent.push(now);
    this.hits.set(key, recent);
    return { allowed: true, retryAfterSeconds: 0 };
  }

  middleware() {
    return (req: Request, res: Response, next: NextFunction): void => {
      const key = req.ip || req.socket.remoteAddress || "unknown";
      const { allowed, retryAfterSeconds } = this.consume(key);
      if (!allowed) {
        res.setHeader("Retry-After", String(retryAfterSeconds));
        next(new RateLimitError(retryAfterSeconds));
        return;
      }
      next();
    };
  }
}
