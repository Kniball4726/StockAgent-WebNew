import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { SlidingWindowRateLimiter } from "./rateLimiter.js";

describe("Gateway SlidingWindowRateLimiter", () => {
  it("bloquea al superar el máximo dentro de la ventana y libera al avanzar el tiempo", () => {
    let fakeNow = 100_000;
    const limiter = new SlidingWindowRateLimiter({
      windowMs: 60_000,
      maxRequests: 2,
      nowFn: () => fakeNow,
    });

    assert.equal(limiter.consume("10.0.0.1").allowed, true);
    assert.equal(limiter.consume("10.0.0.1").allowed, true);
    const blocked = limiter.consume("10.0.0.1");
    assert.equal(blocked.allowed, false);
    assert.equal(blocked.retryAfterSeconds, 60);

    // Otra IP no se ve afectada
    assert.equal(limiter.consume("10.0.0.2").allowed, true);

    // Avanza fuera de la ventana
    fakeNow += 60_001;
    assert.equal(limiter.consume("10.0.0.1").allowed, true);
  });
});
