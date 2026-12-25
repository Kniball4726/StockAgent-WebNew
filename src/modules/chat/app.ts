import express, { type NextFunction, type Request, type Response } from "express";
import { StockAgentError, verifyInternalSecretToken } from "../../helpers/shared.js";
import type { ChatRepository } from "./chatRepository.js";

export function createChatApp(
  repo: ChatRepository,
  internalSecret = process.env.INTERNAL_SERVICE_SECRET
): express.Express {
  const app = express();
  app.use(express.json({ limit: "256kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "chat" });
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

  const getTenantId = (req: Request): number => {
    const parsed = Number(req.header("x-tenant-id") ?? 1);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : 1;
  };

  app.get("/messages", async (req, res, next) => {
    try {
      const items = await repo.listMessages(
        getTenantId(req),
        String(req.query.usuario ?? ""),
        typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 60
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/messages", async (req, res, next) => {
    try {
      const message = await repo.sendMessage({
        tenantId: getTenantId(req),
        emisor: String(req.body?.emisor ?? ""),
        destinatario: req.body?.destinatario ? String(req.body.destinatario) : "Todos",
        mensaje: String(req.body?.mensaje ?? ""),
      });
      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  });

  app.get("/unread", async (req, res, next) => {
    try {
      const total = await repo.countUnread(getTenantId(req), String(req.query.usuario ?? ""));
      res.json({ total });
    } catch (err) {
      next(err);
    }
  });

  app.post("/mark-read", async (req, res, next) => {
    try {
      await repo.markRead(getTenantId(req), String(req.body?.usuario ?? ""));
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.post("/bot-events", async (req, res, next) => {
    try {
      const id = await repo.recordBotEvent({
        tenantId: getTenantId(req),
        usuario: String(req.body?.usuario ?? ""),
        rol: String(req.body?.rol ?? ""),
        intencion: String(req.body?.intencion ?? ""),
        confianza: Number(req.body?.confianza ?? 0),
        resultado: String(req.body?.resultado ?? ""),
        consultaMuestra: String(req.body?.consultaMuestra ?? ""),
      });
      res.status(201).json({ id });
    } catch (err) {
      next(err);
    }
  });

  app.post("/bot-events/:id/feedback", async (req, res, next) => {
    try {
      await repo.setBotFeedback(
        Number(req.params.id),
        req.body?.feedback === "util" ? "util" : "no_util"
      );
      res.status(204).end();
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
    return res.status(500).json({ code: "CHAT_INTERNAL_ERROR", message: "Error interno en servicio Chat." });
  });

  return app;
}
