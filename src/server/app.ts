import express from "express";
import cors from "cors";
import helmet from "helmet";
import type { AuthenticatedPrincipal } from "../helpers/shared.js";
import { buildOpenApiSpec } from "../docs/openapi.js";
import { renderSwaggerUiHtml } from "../docs/swaggerUi.js";
import type { VerifyPrincipalFn } from "../middleware/auth.js";
import { SlidingWindowRateLimiter } from "../middleware/rateLimiter.js";
import { createRequestLogger } from "../middleware/requestLogger.js";
import { errorHandler } from "../middleware/security.js";
import { createAuditoriaRouter } from "../routes/v1/auditoriaRouter.js";
import { createAuthRouter } from "../routes/v1/authRouter.js";
import { createBackordersRouter } from "../routes/v1/backordersRouter.js";
import { createChatRouter } from "../routes/v1/chatRouter.js";
import { createDespachoRouter } from "../routes/v1/despachoRouter.js";
import { createInventarioRouter } from "../routes/v1/inventarioRouter.js";
import { createMapaRouter } from "../routes/v1/mapaRouter.js";
import { createPedidosRouter } from "../routes/v1/pedidosRouter.js";
import { createPlanesRouter } from "../routes/v1/planesRouter.js";
import { createRepartoRouter } from "../routes/v1/repartoRouter.js";
import { createSistemaRouter } from "../routes/v1/sistemaRouter.js";
import { createTenantsRouter } from "../routes/v1/tenantsRouter.js";
import { createUbicacionesRouter } from "../routes/v1/ubicacionesRouter.js";
import { createHttpAuditClient, type AuditClient } from "../helpers/auditClient.js";
import { forwardJson } from "../helpers/internalHttp.js";

export interface GatewayConfig {
  iamBaseUrl: string;
  inventoryBaseUrl: string;
  ordersBaseUrl: string;
  chatBaseUrl: string;
  auditBaseUrl: string;
  corsOrigin: string | string[];
  internalSecret?: string;
  verifyPrincipal?: VerifyPrincipalFn;
  auditClient?: AuditClient;
}

export function parseCorsOrigins(raw: string): string | string[] {
  const list = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (list.length <= 1) return list[0] ?? "http://localhost:5173";
  return list;
}

export function createHttpVerifyPrincipal(
  iamBaseUrl: string,
  internalSecret?: string
): VerifyPrincipalFn {
  return async ({ bearerToken, apiKey }) => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (internalSecret) headers["x-internal-token"] = internalSecret;

    const { status, body } = await forwardJson(`${iamBaseUrl}/auth/verify`, {
      method: "POST",
      headers,
      body: JSON.stringify({ bearerToken, apiKey }),
    });
    if (status < 200 || status >= 300) return null;
    const data = (body ?? {}) as { principal?: AuthenticatedPrincipal };
    return data.principal ?? null;
  };
}

export function createGatewayApp(config: GatewayConfig): express.Express {
  const app = express();
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigin, credentials: true }));
  app.use(express.json({ limit: "25mb" }));
  app.use(createRequestLogger());

  const verifyPrincipal =
    config.verifyPrincipal ?? createHttpVerifyPrincipal(config.iamBaseUrl, config.internalSecret);
  const auditClient =
    config.auditClient ?? createHttpAuditClient(config.auditBaseUrl, config.internalSecret);
  const loginLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 20,
  });
  const changePasswordLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 10,
  });
  const apiLimiter = new SlidingWindowRateLimiter({
    windowMs: 60_000,
    maxRequests: 300,
  });

  app.use("/api/v1", apiLimiter.middleware());

  const apiDocsEnabled =
    process.env.API_DOCS_ENABLED === "true" || process.env.NODE_ENV !== "production";
  if (apiDocsEnabled) {
    app.get("/api/v1/openapi.json", (_req, res) => {
      res.json(buildOpenApiSpec());
    });
    app.get("/api/v1/docs", (_req, res) => {
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'unsafe-inline' https://unpkg.com; style-src 'self' 'unsafe-inline' https://unpkg.com; img-src 'self' data: https:;"
      );
      res.type("html").send(renderSwaggerUiHtml("/api/v1/openapi.json"));
    });
  }

  app.use("/api/v1/sistema", createSistemaRouter());
  app.use(
    "/api/v1/auth",
    createAuthRouter({
      iamBaseUrl: config.iamBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      loginLimiter,
      changePasswordLimiter,
      auditClient,
    })
  );
  app.use(
    "/api/v1/auditoria",
    createAuditoriaRouter({ verifyPrincipal, auditClient })
  );
  app.use(
    "/api/v1/inventario",
    createInventarioRouter({
      inventoryBaseUrl: config.inventoryBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/pedidos",
    createPedidosRouter({
      ordersBaseUrl: config.ordersBaseUrl,
      inventoryBaseUrl: config.inventoryBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/despacho",
    createDespachoRouter({
      ordersBaseUrl: config.ordersBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/reparto",
    createRepartoRouter({
      ordersBaseUrl: config.ordersBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/tenants",
    createTenantsRouter({
      iamBaseUrl: config.iamBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/chat",
    createChatRouter({
      chatBaseUrl: config.chatBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
    })
  );
  app.use(
    "/api/v1/mapa",
    createMapaRouter({
      ordersBaseUrl: config.ordersBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/backorders",
    createBackordersRouter({
      ordersBaseUrl: config.ordersBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/almacen",
    createUbicacionesRouter({
      inventoryBaseUrl: config.inventoryBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );
  app.use(
    "/api/v1/planes",
    createPlanesRouter({
      ordersBaseUrl: config.ordersBaseUrl,
      internalSecret: config.internalSecret,
      verifyPrincipal,
      auditClient,
    })
  );

  app.use(errorHandler);
  return app;
}
