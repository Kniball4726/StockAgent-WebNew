import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { sendJson } from "../views/apiView.js";
import { dispatchInProcess, resolveInProcessService } from "./inProcessTransport.js";
import type { AuthenticatedPrincipal } from "./shared.js";

export function buildInternalHeaders(
  internalSecret?: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers: Record<string, string> = { ...extra };
  if (internalSecret) headers["x-internal-token"] = internalSecret;
  return headers;
}

export function buildTenantHeaders(
  internalSecret: string | undefined,
  principal: AuthenticatedPrincipal | undefined,
  extra: Record<string, string> = {}
): Record<string, string> {
  const headers = buildInternalHeaders(internalSecret, extra);
  if (principal?.tenantId !== undefined && principal.tenantId !== null) {
    headers["x-tenant-id"] = String(principal.tenantId);
  }
  return headers;
}

export async function forwardJson(
  url: string,
  init: RequestInit = {}
): Promise<{ status: number; body: unknown }> {
  const inProcess = resolveInProcessService(url);
  if (inProcess) {
    return dispatchInProcess(inProcess.app, inProcess.pathAndQuery, init);
  }
  const res = await fetch(url, init);
  const text = await res.text();
  const body = text ? JSON.parse(text) : null;
  return { status: res.status, body };
}

/**
 * Reenvía una petición autenticada hacia un módulo interno propagando `x-tenant-id`
 * y delegando la respuesta a `apiView.sendJson`.
 */
export async function proxyTenantJson(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
  options: {
    baseUrl: string;
    internalSecret?: string;
    path: string;
    method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
    body?: unknown;
  }
): Promise<void> {
  try {
    const method = options.method ?? "GET";
    const headers = buildTenantHeaders(
      options.internalSecret,
      req.principal,
      method === "GET" ? {} : { "content-type": "application/json" }
    );
    const { status, body } = await forwardJson(`${options.baseUrl}${options.path}`, {
      method,
      headers,
      ...(method === "GET" ? {} : { body: JSON.stringify(options.body ?? req.body ?? {}) }),
    });
    sendJson(res, status, body);
  } catch (err) {
    next(err);
  }
}
