import { Router } from "express";
import { createBackordersController } from "../../controllers/v1/backordersController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { allocateFifoSchema, registerBackorderSchema } from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface BackordersRouterDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createBackordersRouter(deps: BackordersRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const readRoles = requireRoles("administrador", "operador", "picker", "consulta");
  const writeRoles = requireRoles("administrador", "operador");
  const ctrl = createBackordersController(deps);

  router.get("/", requireAuth, readRoles, ctrl.list);
  router.post("/", requireAuth, writeRoles, validateBody(registerBackorderSchema), ctrl.register);
  router.post("/asignar-fifo", requireAuth, writeRoles, validateBody(allocateFifoSchema), ctrl.allocateFifo);

  return router;
}
