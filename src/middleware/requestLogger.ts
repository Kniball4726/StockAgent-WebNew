import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import type { AuthenticatedRequest } from "./auth.js";

export interface RequestLogPayload {
  ts: string;
  level: "info" | "warn" | "error";
  requestId: string;
  method: string;
  path: string;
  status: number;
  durationMs: number;
  tenantId: number | null;
  user: string | null;
}

/**
 * Asigna `X-Request-Id` a cada petición y emite un log estructurado en JSON al finalizar.
 */
export function createRequestLogger(
  sink: (line: string) => void = (line) => console.log(line)
) {
  return (req: Request, res: Response, next: NextFunction) => {
    const incomingId = req.header("x-request-id")?.trim();
    const requestId = incomingId || crypto.randomUUID();
    const start = performance.now();

    (req as AuthenticatedRequest & { requestId?: string }).requestId = requestId;
    res.setHeader("X-Request-Id", requestId);

    res.on("finish", () => {
      if (process.env.NODE_ENV === "test" && sink === undefined) return;
      const authReq = req as AuthenticatedRequest;
      const status = res.statusCode;
      const payload: RequestLogPayload = {
        ts: new Date().toISOString(),
        level: status >= 500 ? "error" : status >= 400 ? "warn" : "info",
        requestId,
        method: req.method,
        path: req.originalUrl || req.url,
        status,
        durationMs: Math.round((performance.now() - start) * 100) / 100,
        tenantId: authReq.principal?.tenantId ?? null,
        user: authReq.principal?.username ?? null,
      };
      sink(JSON.stringify(payload));
    });

    next();
  };
}
