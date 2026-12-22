import { describe, expect, it } from "vitest";
import { clientIp, createRateLimiter } from "./rateLimit";

describe("createRateLimiter", () => {
  it("enforces the sliding window per key without counting refused hits", () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 10_000 });

    expect(limiter.hit("a", 0)).toEqual({ allowed: true });
    expect(limiter.hit("a", 4000)).toEqual({ allowed: true });
    expect(limiter.hit("a", 5000)).toEqual({ allowed: false, retryAfterSeconds: 5 });

    expect(limiter.hit("b", 5000)).toEqual({ allowed: true });

    expect(limiter.hit("a", 9999)).toEqual({ allowed: false, retryAfterSeconds: 1 });
    expect(limiter.hit("a", 10_000)).toEqual({ allowed: true });
  });

  it("drops the oldest key when full", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });

    expect(limiter.hit("a", 0)).toEqual({ allowed: true });
    expect(limiter.hit("b", 100)).toEqual({ allowed: true });
    expect(limiter.hit("c", 200)).toEqual({ allowed: true });

    expect(limiter.hit("c", 300)).toEqual({ allowed: false, retryAfterSeconds: 1 });
    expect(limiter.hit("a", 300)).toEqual({ allowed: true });
  });

  it("drops expired keys before live ones", () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1000, maxKeys: 2 });

    expect(limiter.hit("a", 0)).toEqual({ allowed: true });
    expect(limiter.hit("b", 100)).toEqual({ allowed: true });
    expect(limiter.hit("a", 1000)).toEqual({ allowed: true });
    expect(limiter.hit("c", 1150)).toEqual({ allowed: true });

    expect(limiter.hit("a", 1200)).toEqual({ allowed: false, retryAfterSeconds: 1 });
  });
});

describe("clientIp", () => {
  it("reads the first address from x-forwarded-for", () => {
    expect(clientIp("203.0.113.7, 10.0.0.1", "127.0.0.1")).toBe("203.0.113.7");
    expect(clientIp(["203.0.113.7, 10.0.0.1", "198.51.100.2"], "127.0.0.1")).toBe("203.0.113.7");
  });

  it("falls back to the socket address when the header is missing or empty", () => {
    expect(clientIp(undefined, "127.0.0.1")).toBe("127.0.0.1");
    expect(clientIp("", "127.0.0.1")).toBe("127.0.0.1");
  });

  it("returns unknown when neither header nor socket address is set", () => {
    expect(clientIp(undefined, undefined)).toBe("unknown");
  });
});
