import { Router } from "express";
import { createAuditoriaController } from "../../controllers/v1/auditoriaController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";

export interface AuditoriaRouterDeps {
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createAuditoriaRouter(deps: AuditoriaRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireMaster = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev))("master");
  const ctrl = createAuditoriaController(deps.auditClient);

  router.get("/", requireAuth, requireMaster, ctrl.list);

  return router;
}
