import { Router } from "express";
import { createInventarioController } from "../../controllers/v1/inventarioController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import {
  adjustStockSchema,
  createProductSchema,
  formaIngresoStatusSchema,
  releaseReservationSchema,
  reserveStockSchema,
  upsertFormaIngresoSchema,
} from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface InventarioRouterDeps {
  inventoryBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createInventarioRouter(deps: InventarioRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const readRoles = requireRoles("administrador", "operador", "picker", "consulta");
  const formasReadRoles = requireRoles("administrador", "operador", "logistica", "picker", "consulta");
  const writeRoles = requireRoles("administrador", "operador");
  const adminOnly = requireRoles("administrador");
  const ctrl = createInventarioController(deps);

  router.get("/productos", requireAuth, readRoles, ctrl.listProducts);
  router.get("/productos/:code", requireAuth, readRoles, ctrl.getProduct);
  router.post("/productos", requireAuth, writeRoles, validateBody(createProductSchema), ctrl.createProduct);
  router.get("/formas-ingreso", requireAuth, formasReadRoles, ctrl.listFormasIngreso);
  router.post("/formas-ingreso", requireAuth, adminOnly, validateBody(upsertFormaIngresoSchema), ctrl.upsertFormaIngreso);
  router.patch("/formas-ingreso/:id/status", requireAuth, adminOnly, validateBody(formaIngresoStatusSchema), ctrl.setFormaIngresoStatus);
  router.get("/movimientos", requireAuth, readRoles, ctrl.listMovements);
  router.post("/ajustes", requireAuth, writeRoles, validateBody(adjustStockSchema), ctrl.adjust);
  router.post("/reservas", requireAuth, writeRoles, validateBody(reserveStockSchema), ctrl.reserve);
  router.post("/reservas/liberar", requireAuth, writeRoles, validateBody(releaseReservationSchema), ctrl.release);

  return router;
}
