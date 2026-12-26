import { Router } from "express";
import { createTenantsController } from "../../controllers/v1/tenantsController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import {
  createTenantSchema,
  setStatusSchema,
  updateTenantSchema,
  upsertTenantIntegrationsSchema,
} from "../../helpers/schemas.js";
import { validateBody } from "../../middleware/validate.js";

export interface TenantsRouterDeps {
  iamBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  auditClient: AuditClient;
}

export function createTenantsRouter(deps: TenantsRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireTenantAdmin = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev))("superadmin", "master");
  const requireIntegrationsRole = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev))(
    "superadmin",
    "master",
    "administrador"
  );
  const ctrl = createTenantsController(deps);

  router.get("/public", ctrl.listPublic);
  router.get("/", requireAuth, requireTenantAdmin, ctrl.list);
  router.post("/", requireAuth, requireTenantAdmin, validateBody(createTenantSchema), ctrl.create);
  router.patch("/:id", requireAuth, requireTenantAdmin, validateBody(updateTenantSchema), ctrl.update);
  router.patch("/:id/status", requireAuth, requireTenantAdmin, validateBody(setStatusSchema), ctrl.setStatus);
  router.get("/:id/integrations", requireAuth, requireIntegrationsRole, ctrl.getIntegrations);
  router.put(
    "/:id/integrations",
    requireAuth,
    requireIntegrationsRole,
    validateBody(upsertTenantIntegrationsSchema),
    ctrl.upsertIntegrations
  );

  return router;
}
