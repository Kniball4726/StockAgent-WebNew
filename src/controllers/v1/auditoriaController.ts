import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { resolveEffectiveTenantId } from "../../helpers/internalHttp.js";
import { sendJson } from "../../views/apiView.js";

export function createAuditoriaController(auditClient: AuditClient) {
  return {
    async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const events = await auditClient.list({
          tenantId: resolveEffectiveTenantId(req.principal, req.header("x-tenant-id")) ?? 1,
          usuario: typeof req.query.usuario === "string" ? req.query.usuario : undefined,
          accion: typeof req.query.accion === "string" ? req.query.accion : undefined,
          limit: typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 100,
          offset: typeof req.query.offset === "string" ? Number.parseInt(req.query.offset, 10) : 0,
        });
        sendJson(res, 200, { events });
      } catch (err) {
        next(err);
      }
    },
  };
}
