import express, { type NextFunction, type Request, type Response } from "express";
import { StockAgentError, verifyInternalSecretToken } from "../../helpers/shared.js";
import type { AuditRepository } from "./auditRepository.js";

export function createAuditApp(
  repo: Pick<AuditRepository, "recordEvent" | "listEvents">,
  internalSecret = process.env.INTERNAL_SERVICE_SECRET
): express.Express {
  const app = express();
  app.use(express.json({ limit: "256kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "audit" });
  });

  app.use((req, res, next) => {
    if (!verifyInternalSecretToken(internalSecret, req.header("x-internal-token"))) {
      return res.status(401).json({
        code: "INTERNAL_AUTH_REQUIRED",
        message: "Token de servicio interno inválido o ausente.",
      });
    }
    return next();
  });

  app.post("/events", async (req, res, next) => {
    try {
      const tenantId = Number(req.body?.tenantId ?? req.header("x-tenant-id") ?? 1);
      const entry = await repo.recordEvent({
        tenantId: Number.isFinite(tenantId) && tenantId >= 1 ? tenantId : 1,
        usuario: String(req.body?.usuario ?? "Sistema"),
        accion: String(req.body?.accion ?? "ACCION"),
        detalle: String(req.body?.detalle ?? ""),
        rol: req.body?.rol ? String(req.body.rol) : "",
        ipOrigen: req.body?.ipOrigen ? String(req.body.ipOrigen) : null,
      });
      res.status(201).json({ event: entry });
    } catch (err) {
      next(err);
    }
  });

  app.get("/events", async (req, res, next) => {
    try {
      const tenantId = Number(req.header("x-tenant-id") ?? 1);
      const events = await repo.listEvents({
        tenantId: Number.isFinite(tenantId) && tenantId >= 1 ? tenantId : 1,
        usuario: typeof req.query.usuario === "string" ? req.query.usuario : undefined,
        accion: typeof req.query.accion === "string" ? req.query.accion : undefined,
        limit: typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 100,
        offset: typeof req.query.offset === "string" ? Number.parseInt(req.query.offset, 10) : 0,
      });
      res.json({ events });
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof StockAgentError) {
      return res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
        context: err.context,
      });
    }
    return res.status(500).json({ code: "AUDIT_INTERNAL_ERROR", message: "Error interno en servicio Audit." });
  });

  return app;
}
