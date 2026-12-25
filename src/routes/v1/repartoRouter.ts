import { Router } from "express";
import { createRepartoController } from "../../controllers/v1/repartoController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { assignRepartoSchema, coordinatesSchema } from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface RepartoRouterDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createRepartoRouter(deps: RepartoRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const viewRoles = requireRoles("logistica", "administrador", "cadete");
  const supervisorRoles = requireRoles("logistica", "administrador");
  const logisticaOnly = requireRoles("logistica");
  const cadeteOnly = requireRoles("cadete");
  const ctrl = createRepartoController(deps);

  router.get("/pedidos", requireAuth, viewRoles, ctrl.listPedidos);
  router.post("/asignar", requireAuth, logisticaOnly, validateBody(assignRepartoSchema), ctrl.assign);
  router.post("/:id/aceptar", requireAuth, cadeteOnly, ctrl.accept);
  router.post("/:id/entregar", requireAuth, cadeteOnly, ctrl.deliver);
  router.post("/ubicacion", requireAuth, cadeteOnly, validateBody(coordinatesSchema), ctrl.updateLocation);
  router.get("/ubicaciones", requireAuth, supervisorRoles, ctrl.listLocations);

  return router;
}
