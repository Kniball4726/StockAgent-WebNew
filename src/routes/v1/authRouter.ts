import { Router } from "express";
import { createAuthController } from "../../controllers/v1/authController.js";
import {
  createAuditedRoleGuard,
  createRequireAuth,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import type { SlidingWindowRateLimiter } from "../../middleware/rateLimiter.js";
import { validateBody } from "../../middleware/validate.js";
import {
  changePasswordSchema,
  createUserSchema,
  loginSchema,
  updateUserSchema,
} from "../../helpers/schemas.js";
import type { AuditClient } from "../../helpers/auditClient.js";

export interface AuthRouterDeps {
  iamBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
  loginLimiter: SlidingWindowRateLimiter;
  changePasswordLimiter?: SlidingWindowRateLimiter;
  auditClient: AuditClient;
}

export function createAuthRouter(deps: AuthRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireRoles = createAuditedRoleGuard((ev) => deps.auditClient.emit(ev));
  const ctrl = createAuthController(deps);

  router.post("/login", deps.loginLimiter.middleware(), validateBody(loginSchema), ctrl.login);
  router.post("/logout", ctrl.logout);
  const cpLimit = deps.changePasswordLimiter ? [deps.changePasswordLimiter.middleware()] : [];
  router.post("/change-password", requireAuth, ...cpLimit, validateBody(changePasswordSchema), ctrl.changePassword);
  router.get("/me", requireAuth, ctrl.me);
  router.get("/users", requireAuth, requireRoles("master", "administrador"), ctrl.listUsers);
  router.post("/users", requireAuth, requireRoles("master", "administrador"), validateBody(createUserSchema), ctrl.createUser);
  router.patch("/users/:id", requireAuth, requireRoles("master", "administrador"), validateBody(updateUserSchema), ctrl.updateUser);
  router.patch("/users/:id/status", requireAuth, requireRoles("master", "administrador"), ctrl.setUserStatus);
  router.delete("/users/:id", requireAuth, requireRoles("master", "administrador"), ctrl.deleteUser);

  return router;
}
