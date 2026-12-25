import { IncomingMessage, ServerResponse } from "node:http";
import { Duplex } from "node:stream";
import type { Express } from "express";

const registry = new Map<string, Express>();

export function registerInProcessService(origin: string, app: Express): void {
  registry.set(origin.replace(/\/+$/, ""), app);
}

export function clearInProcessServices(): void {
  registry.clear();
}

export function resolveInProcessService(url: string): { app: Express; pathAndQuery: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const app = registry.get(parsed.origin);
  if (!app) return null;
  return { app, pathAndQuery: `${parsed.pathname}${parsed.search}` };
}

class MemorySocket extends Duplex {
  public remoteAddress = "127.0.0.1";
  public encrypted = false;
  override _read(): void {}
  override _write(_chunk: unknown, _encoding: BufferEncoding, callback: (err?: Error | null) => void): void {
    callback();
  }
}

function normalizeHeaders(headersInit: RequestInit["headers"]): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headersInit) return result;
  if (headersInit instanceof Headers) {
    headersInit.forEach((value, key) => {
      result[key.toLowerCase()] = value;
    });
    return result;
  }
  if (Array.isArray(headersInit)) {
    for (const [key, value] of headersInit) {
      result[key.toLowerCase()] = value;
    }
    return result;
  }
  for (const [key, value] of Object.entries(headersInit)) {
    if (value !== undefined) result[key.toLowerCase()] = String(value);
  }
  return result;
}

/**
 * Despacha una petición HTTP directamente en memoria sobre una app Express,
 * sin abrir sockets TCP ni puertos de red.
 */
export function dispatchInProcess(
  app: Express,
  pathAndQuery: string,
  init: RequestInit = {}
): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve, reject) => {
    const socket = new MemorySocket();
    const req = new IncomingMessage(socket as never);
    req.method = (init.method ?? "GET").toUpperCase();
    req.url = pathAndQuery;
    req.headers = normalizeHeaders(init.headers);

    const bodyText = typeof init.body === "string" ? init.body : "";
    if (bodyText && !req.headers["content-length"]) {
      req.headers["content-length"] = String(Buffer.byteLength(bodyText, "utf8"));
    }

    const res = new ServerResponse(req);
    const chunks: Buffer[] = [];
    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);

    res.write = ((chunk: unknown, encoding?: BufferEncoding, cb?: (err?: Error | null) => void) => {
      if (chunk !== undefined && chunk !== null) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
      }
      return origWrite(chunk as never, encoding as never, cb as never);
    }) as typeof res.write;

    res.end = ((chunk?: unknown, encoding?: BufferEncoding, cb?: () => void) => {
      if (chunk !== undefined && chunk !== null && typeof chunk !== "function") {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
      }
      const raw = Buffer.concat(chunks).toString("utf8");
      try {
        const parsed = raw ? JSON.parse(raw) : null;
        resolve({ status: res.statusCode, body: parsed });
      } catch {
        resolve({ status: res.statusCode, body: raw });
      }
      return origEnd(chunk as never, encoding as never, cb as never);
    }) as typeof res.end;

    res.on("error", reject);

    app(req, res);
    if (bodyText) {
      req.push(Buffer.from(bodyText, "utf8"));
    }
    req.push(null);
  });
}
