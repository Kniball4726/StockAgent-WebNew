import { Router } from "express";
import { createDespachoController } from "../../controllers/v1/despachoController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { scanBultoSchema } from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface DespachoRouterDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createDespachoRouter(deps: DespachoRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const localRoles = requireRoles("administrador", "despachador");
  const ctrl = createDespachoController(deps);

  router.get("/local", requireAuth, localRoles, ctrl.listLocal);
  router.post("/:id/scan-bulto", requireAuth, localRoles, validateBody(scanBultoSchema), ctrl.scanBulto);
  router.post("/:id/confirmar", requireAuth, localRoles, ctrl.confirm);

  return router;
}
