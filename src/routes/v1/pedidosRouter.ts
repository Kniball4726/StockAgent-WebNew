import { Router } from "express";
import { createPedidosController } from "../../controllers/v1/pedidosController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import {
  createClientSchema,
  createOrderSchema,
  createRmaSchema,
  createShipmentSchema,
  transitionOrderSchema,
} from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface PedidosRouterDeps {
  ordersBaseUrl: string;
  inventoryBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createPedidosRouter(deps: PedidosRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));

  const readRoles = requireRoles(
    "administrador",
    "operador",
    "picker",
    "despachador",
    "logistica",
    "consulta"
  );
  const writeRoles = requireRoles("administrador", "operador");
  const adminOnly = requireRoles("administrador");
  const transitionRoles = requireRoles("administrador", "operador", "despachador", "cadete");
  const ctrl = createPedidosController(deps);

  router.get("/clientes", requireAuth, readRoles, ctrl.listClients);
  router.post("/clientes", requireAuth, writeRoles, validateBody(createClientSchema), ctrl.createClient);
  router.get("/", requireAuth, readRoles, ctrl.listOrders);
  router.get("/:id", requireAuth, readRoles, ctrl.getOrder);
  router.post("/", requireAuth, writeRoles, validateBody(createOrderSchema), ctrl.createOrder);
  router.post("/:id/estado", requireAuth, transitionRoles, validateBody(transitionOrderSchema), ctrl.transitionState);
  router.get("/:id/envios", requireAuth, readRoles, ctrl.listShipments);
  router.post("/:id/envios", requireAuth, writeRoles, validateBody(createShipmentSchema), ctrl.createShipment);
  router.get("/:id/rma", requireAuth, readRoles, ctrl.listRma);
  router.post("/:id/rma", requireAuth, adminOnly, validateBody(createRmaSchema), ctrl.createRma);

  return router;
}
