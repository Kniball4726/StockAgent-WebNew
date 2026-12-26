import { Router } from "express";
import { createTenantsController } from "../../controllers/v1/tenantsController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { createTenantSchema, setStatusSchema } from "../../helpers/schemas.js";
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
  const requireSuperadmin = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev))("superadmin");
  const ctrl = createTenantsController(deps);

  router.get("/public", ctrl.listPublic);
  router.get("/", requireAuth, requireSuperadmin, ctrl.list);
  router.post("/", requireAuth, requireSuperadmin, validateBody(createTenantSchema), ctrl.create);
  router.patch("/:id/status", requireAuth, requireSuperadmin, validateBody(setStatusSchema), ctrl.setStatus);

  return router;
}
