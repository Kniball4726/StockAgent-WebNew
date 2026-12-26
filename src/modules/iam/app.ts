import express, { type NextFunction, type Request, type Response } from "express";
import { StockAgentError, isValidUserRole, verifyInternalSecretToken } from "../../helpers/shared.js";
import type { IamRepository } from "./iamRepository.js";
import type { TenantsRepository } from "./tenantsRepository.js";

export function createIamApp(
  repo: IamRepository,
  tenantsRepo: TenantsRepository,
  sessionTtlMinutes = 480,
  internalSecret = process.env.INTERNAL_SERVICE_SECRET
): express.Express {
  const app = express();
  app.use(express.json({ limit: "256kb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "iam" });
  });

  app.use((req, res, next) => {
    if (!verifyInternalSecretToken(internalSecret, req.header("x-internal-token"))) {
      return res.status(401).json({
        code: "INTERNAL_AUTH_REQUIRED",
        message: "Token de servicio interno inválido o ausente.",
      });
    }
    return next();
  });

  app.post("/auth/login", async (req, res, next) => {
    try {
      const { username, password, tenantSlug } = req.body ?? {};
      const result = await repo.authenticate(
        String(username ?? ""),
        String(password ?? ""),
        String(tenantSlug ?? "")
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/auth/logout", async (req, res, next) => {
    try {
      const authHeader = req.header("authorization") ?? "";
      const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
      if (token) await repo.revokeToken(token);
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.post("/auth/change-password", async (req, res, next) => {
    try {
      const userId = Number(req.body?.userId ?? 0);
      await repo.changePassword(
        userId,
        String(req.body?.currentPassword ?? ""),
        String(req.body?.newPassword ?? "")
      );
      res.status(204).end();
    } catch (err) {
      next(err);
    }
  });

  app.post("/auth/verify", async (req, res, next) => {
    try {
      const { bearerToken, apiKey } = req.body ?? {};
      if (typeof bearerToken === "string" && bearerToken) {
        const principal = await repo.verifyBearerToken(bearerToken, sessionTtlMinutes);
        if (principal) return res.json({ principal });
      }
      if (typeof apiKey === "string" && apiKey) {
        const principal = await repo.verifyApiKey(apiKey);
        if (principal) return res.json({ principal });
      }
      return res.status(401).json({ code: "AUTH_INVALID", message: "Sesión o API Key inválida." });
    } catch (err) {
      next(err);
    }
  });

  app.get("/users", async (req, res, next) => {
    try {
      const actorRole = req.header("x-actor-role") ?? "";
      const rawTenant = req.header("x-tenant-id");
      const tenantId = rawTenant !== undefined ? Number(rawTenant) : null;
      if (!isValidUserRole(actorRole) || (actorRole !== "master" && actorRole !== "administrador" && actorRole !== "superadmin")) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso restringido." });
      }
      if (actorRole === "administrador" && (!Number.isFinite(tenantId) || (tenantId ?? 0) < 1)) {
        return res.status(400).json({ code: "TENANT_REQUIRED", message: "Tenant inválido." });
      }
      const users = await repo.listUsers({
        actorRole,
        tenantId: tenantId && Number.isFinite(tenantId) && tenantId >= 1 ? tenantId : null,
      });
      return res.json({ users });
    } catch (err) {
      next(err);
    }
  });

  app.post("/users", async (req, res, next) => {
    try {
      const actorRole = req.header("x-actor-role") ?? "";
      const isMaster = actorRole === "master" || actorRole === "superadmin";
      const tenantId = isMaster
        ? Number(req.body?.tenantId ?? 0)
        : Number(req.header("x-tenant-id") ?? 0);
      if (!isValidUserRole(actorRole) || (actorRole !== "master" && actorRole !== "administrador" && actorRole !== "superadmin")) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso restringido." });
      }
      if (!Number.isFinite(tenantId) || tenantId < 1) {
        return res.status(400).json({ code: "TENANT_REQUIRED", message: "Debes seleccionar una empresa válida." });
      }
      const created = await repo.createUser({
        tenantId,
        username: String(req.body?.username ?? ""),
        password: String(req.body?.password ?? ""),
        role: String(req.body?.role ?? ""),
        nombre: req.body?.nombre ? String(req.body.nombre) : undefined,
        email: req.body?.email ? String(req.body.email) : undefined,
        actorRole,
      });
      return res.status(201).json({ user: created });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/users/:id/status", async (req, res, next) => {
    try {
      const actorRole = req.header("x-actor-role") ?? "";
      const actorUserId = Number(req.header("x-actor-id") ?? 0);
      const rawTenant = req.header("x-tenant-id");
      const tenantId = rawTenant !== undefined ? Number(rawTenant) : null;
      if (!isValidUserRole(actorRole) || (actorRole !== "master" && actorRole !== "administrador" && actorRole !== "superadmin")) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso restringido." });
      }
      if (actorRole === "administrador" && (!Number.isFinite(tenantId) || (tenantId ?? 0) < 1)) {
        return res.status(400).json({ code: "TENANT_REQUIRED", message: "Tenant inválido." });
      }
      const user = await repo.setUserActive({
        tenantId: tenantId && Number.isFinite(tenantId) && tenantId >= 1 ? tenantId : null,
        userId: Number(req.params.id),
        active: Boolean(req.body?.active),
        actorUserId,
        actorRole,
      });
      return res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/users/:id", async (req, res, next) => {
    try {
      const actorRole = req.header("x-actor-role") ?? "";
      const rawTenant = req.header("x-tenant-id");
      const tenantId = rawTenant !== undefined ? Number(rawTenant) : null;
      if (!isValidUserRole(actorRole) || (actorRole !== "master" && actorRole !== "administrador" && actorRole !== "superadmin")) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso restringido." });
      }
      if (actorRole === "administrador" && (!Number.isFinite(tenantId) || (tenantId ?? 0) < 1)) {
        return res.status(400).json({ code: "TENANT_REQUIRED", message: "Tenant inválido." });
      }
      const user = await repo.updateUser({
        tenantId: tenantId && Number.isFinite(tenantId) && tenantId >= 1 ? tenantId : null,
        userId: Number(req.params.id),
        actorRole,
        nombre: req.body?.nombre !== undefined ? String(req.body.nombre) : undefined,
        email: req.body?.email !== undefined ? String(req.body.email) : undefined,
        password: req.body?.password !== undefined ? String(req.body.password) : undefined,
        role: req.body?.role !== undefined ? String(req.body.role) : undefined,
        targetTenantId: req.body?.tenantId !== undefined ? Number(req.body.tenantId) : undefined,
      });
      return res.json({ user });
    } catch (err) {
      next(err);
    }
  });

  app.delete("/users/:id", async (req, res, next) => {
    try {
      const actorRole = req.header("x-actor-role") ?? "";
      const actorUserId = Number(req.header("x-actor-id") ?? 0);
      const rawTenant = req.header("x-tenant-id");
      const tenantId = rawTenant !== undefined ? Number(rawTenant) : null;
      if (!isValidUserRole(actorRole) || (actorRole !== "master" && actorRole !== "administrador" && actorRole !== "superadmin")) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso restringido." });
      }
      if (actorRole === "administrador" && (!Number.isFinite(tenantId) || (tenantId ?? 0) < 1)) {
        return res.status(400).json({ code: "TENANT_REQUIRED", message: "Tenant inválido." });
      }
      const deleted = await repo.deleteUser({
        tenantId: tenantId && Number.isFinite(tenantId) && tenantId >= 1 ? tenantId : null,
        userId: Number(req.params.id),
        actorUserId,
        actorRole,
      });
      return res.json({ deleted });
    } catch (err) {
      next(err);
    }
  });

  app.get("/tenants/public", async (_req, res, next) => {
    try {
      const tenants = await tenantsRepo.listActivePublicTenants();
      return res.json({ tenants });
    } catch (err) {
      next(err);
    }
  });

  app.get("/tenants", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      if (role !== "superadmin" && role !== "master") {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Exclusivo superadmin o master." });
      }
      const tenants = await tenantsRepo.listTenants();
      return res.json({ tenants });
    } catch (err) {
      next(err);
    }
  });

  app.post("/tenants", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      if (role !== "superadmin" && role !== "master") {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Exclusivo superadmin o master." });
      }
      const tenant = await tenantsRepo.createTenant({
        slug: String(req.body?.slug ?? ""),
        nombre: String(req.body?.nombre ?? ""),
        adminUsername: req.body?.adminUsername ? String(req.body.adminUsername) : undefined,
        adminPassword: req.body?.adminPassword ? String(req.body.adminPassword) : undefined,
        adminRole: req.body?.adminRole === "administrador" ? "administrador" : "master",
      });
      return res.status(201).json({ tenant });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/tenants/:id", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      if (role !== "superadmin" && role !== "master") {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Exclusivo superadmin o master." });
      }
      const tenant = await tenantsRepo.updateTenantName(
        Number(req.params.id),
        String(req.body?.nombre ?? "")
      );
      return res.json({ tenant });
    } catch (err) {
      next(err);
    }
  });

  app.get("/tenants/:id/integrations", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      const actorTenantId = Number(req.header("x-tenant-id") ?? 0);
      const targetTenantId = Number(req.params.id);
      const isGlobal = role === "superadmin" || role === "master";
      if (!isGlobal && !(role === "administrador" && actorTenantId === targetTenantId)) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso denegado a integraciones de otra empresa." });
      }
      const integrations = await tenantsRepo.getTenantIntegrations(targetTenantId);
      return res.json({ integrations });
    } catch (err) {
      next(err);
    }
  });

  app.put("/tenants/:id/integrations", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      const actorTenantId = Number(req.header("x-tenant-id") ?? 0);
      const targetTenantId = Number(req.params.id);
      const isGlobal = role === "superadmin" || role === "master";
      if (!isGlobal && !(role === "administrador" && actorTenantId === targetTenantId)) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso denegado a integraciones de otra empresa." });
      }
      const integrations = await tenantsRepo.upsertTenantIntegrations(targetTenantId, req.body ?? {});
      return res.json({ integrations });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/tenants/:id/status", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      if (role !== "superadmin" && role !== "master") {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Exclusivo superadmin o master." });
      }
      const tenant = await tenantsRepo.setTenantActive(
        Number(req.params.id),
        Boolean(req.body?.activo)
      );
      return res.json({ tenant });
    } catch (err) {
      next(err);
    }
  });

  app.get("/tenants/:id/integrations", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      const actorTenantId = Number(req.header("x-tenant-id") ?? 0);
      const targetTenantId = Number(req.params.id);
      const isGlobal = role === "superadmin" || role === "master";
      if (!isGlobal && !(role === "administrador" && actorTenantId === targetTenantId)) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso denegado a integraciones de otra empresa." });
      }
      const integrations = await tenantsRepo.getTenantIntegrations(targetTenantId);
      return res.json({ integrations });
    } catch (err) {
      next(err);
    }
  });

  app.put("/tenants/:id/integrations", async (req, res, next) => {
    try {
      const role = req.header("x-actor-role") ?? "";
      const actorTenantId = Number(req.header("x-tenant-id") ?? 0);
      const targetTenantId = Number(req.params.id);
      const isGlobal = role === "superadmin" || role === "master";
      if (!isGlobal && !(role === "administrador" && actorTenantId === targetTenantId)) {
        return res.status(403).json({ code: "FORBIDDEN_SOD", message: "Acceso denegado a integraciones de otra empresa." });
      }
      const integrations = await tenantsRepo.upsertTenantIntegrations(targetTenantId, req.body ?? {});
      return res.json({ integrations });
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof StockAgentError) {
      return res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
        context: err.context,
      });
    }
    return res.status(500).json({ code: "INTERNAL_ERROR", message: "Error interno en servicio IAM." });
  });

  return app;
}
