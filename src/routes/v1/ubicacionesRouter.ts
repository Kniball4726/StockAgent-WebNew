import { Router } from "express";
import { createUbicacionesController } from "../../controllers/v1/ubicacionesController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import {
  consumeFefoSchema,
  createLotSchema,
  transferLocationSchema,
  upsertLocationSchema,
} from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface UbicacionesRouterDeps {
  inventoryBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createUbicacionesRouter(deps: UbicacionesRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const readRoles = requireRoles("administrador", "operador", "picker", "logistica", "despachador", "consulta");
  const manageRoles = requireRoles("administrador", "operador", "logistica");
  const consumeRoles = requireRoles("administrador", "operador", "picker", "despachador");
  const ctrl = createUbicacionesController(deps);

  router.get("/ubicaciones", requireAuth, readRoles, ctrl.listLocations);
  router.post("/ubicaciones", requireAuth, manageRoles, validateBody(upsertLocationSchema), ctrl.upsertLocation);
  router.post("/ubicaciones/transferir", requireAuth, manageRoles, validateBody(transferLocationSchema), ctrl.transferLocation);

  router.get("/lotes", requireAuth, readRoles, ctrl.listLots);
  router.post("/lotes", requireAuth, manageRoles, validateBody(createLotSchema), ctrl.createLot);
  router.post("/lotes/consumir", requireAuth, consumeRoles, validateBody(consumeFefoSchema), ctrl.consumeLotsFefo);

  return router;
}
