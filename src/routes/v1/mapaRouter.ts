import { Router } from "express";
import { createMapaController } from "../../controllers/v1/mapaController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { coordinatesSchema } from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface MapaRouterDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createMapaRouter(deps: MapaRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const viewRoles = requireRoles("logistica", "administrador", "operador", "consulta");
  const editRoles = requireRoles("logistica", "administrador", "operador");
  const ctrl = createMapaController(deps);

  router.get("/datos", requireAuth, viewRoles, ctrl.getData);
  router.patch("/clientes/:id/geocode", requireAuth, editRoles, validateBody(coordinatesSchema), ctrl.updateClientGeocode);

  return router;
}
