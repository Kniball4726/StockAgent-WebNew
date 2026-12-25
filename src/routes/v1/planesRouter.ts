import { Router } from "express";
import { createPlanesController } from "../../controllers/v1/planesController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { closePlanSchema, createFactoryPlanSchema, createFullPlanSchema } from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface PlanesRouterDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createPlanesRouter(deps: PlanesRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const readRoles = requireRoles("administrador", "operador", "picker", "logistica", "consulta");
  const createRoles = requireRoles("administrador", "logistica", "operador");
  const execRoles = requireRoles("administrador", "operador", "picker");
  const ctrl = createPlanesController(deps);

  router.get("/full", requireAuth, readRoles, ctrl.listFull);
  router.get("/full/:id", requireAuth, readRoles, ctrl.getFull);
  router.post("/full", requireAuth, createRoles, validateBody(createFullPlanSchema), ctrl.createFull);
  router.patch("/full/:id/items/:itemId", requireAuth, execRoles, ctrl.progressFullItem);
  router.post("/full/:id/cierre", requireAuth, execRoles, validateBody(closePlanSchema), ctrl.closeFull);

  router.get("/fabrica", requireAuth, readRoles, ctrl.listFabrica);
  router.get("/fabrica/:id", requireAuth, readRoles, ctrl.getFabrica);
  router.post("/fabrica", requireAuth, createRoles, validateBody(createFactoryPlanSchema), ctrl.createFabrica);
  router.patch("/fabrica/:id/items/:itemId", requireAuth, execRoles, ctrl.progressFabricaItem);
  router.post("/fabrica/:id/cierre", requireAuth, execRoles, validateBody(closePlanSchema), ctrl.closeFabrica);

  return router;
}
