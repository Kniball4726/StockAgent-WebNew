import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRequestLogger } from "./requestLogger.js";

describe("createRequestLogger", () => {
  it("genera X-Request-Id y emite log JSON estructurado al finalizar la respuesta", () => {
    const logs: string[] = [];
    const mw = createRequestLogger((line) => logs.push(line));
    const headers: Record<string, string> = {};
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200,
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
    });
    const req = {
      method: "GET",
      originalUrl: "/api/v1/sistema/health",
      header: () => undefined,
    };

    let calledNext = false;
    mw(req as never, res as never, () => {
      calledNext = true;
    });
    assert.equal(calledNext, true);
    assert.ok(headers["X-Request-Id"] && headers["X-Request-Id"].length > 10);

    res.emit("finish");
    assert.equal(logs.length, 1);
    const parsed = JSON.parse(logs[0]);
    assert.equal(parsed.requestId, headers["X-Request-Id"]);
    assert.equal(parsed.status, 200);
    assert.equal(parsed.level, "info");
  });

  it("preserva X-Request-Id entrante si el cliente ya lo envía", () => {
    const logs: string[] = [];
    const mw = createRequestLogger((line) => logs.push(line));
    const headers: Record<string, string> = {};
    const res = Object.assign(new EventEmitter(), {
      statusCode: 401,
      setHeader(k: string, v: string) {
        headers[k] = v;
      },
    });
    const req = {
      method: "POST",
      originalUrl: "/api/v1/auth/login",
      header: (name: string) => (name.toLowerCase() === "x-request-id" ? "req-trace-123" : undefined),
    };

    mw(req as never, res as never, () => {});
    res.emit("finish");
    assert.equal(headers["X-Request-Id"], "req-trace-123");
    assert.equal(JSON.parse(logs[0]).level, "warn");
  });
});
