# Plan Técnico · Spec 036

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por schema + `tenant_id` + RLS Postgres
  - [x] Validación SoD en Gateway (`requireExactRoles("superadmin")`)
  - [x] Diseño modular SRP

## 1. Arquitectura Modular

- **Migración SQL (`db/migrations/0007_multitenancy.sql`):** `iam.tenants`, `tenant_id` en tablas de los 5 schemas, unicidades por tenant, rol `superadmin` y políticas RLS.
- **`@stockagent/shared-types`:** `USER_ROLES` + `PLATFORM_ROLES` (`superadmin`), `tenantId` en `AuthenticatedPrincipal`, `TenantSummary`.
- **`@stockagent/shared-db`:** `SessionAuditContext.tenantId` → `SELECT set_config('app.current_tenant_id', $1, true)` + helper `withTenantQuery`.
- **`services/iam`:** `TenantsRepository`, validación de `tenant.activo` en `authenticate` y `verifyBearerToken`.
- **`services/inventory`, `services/orders`, `services/audit`:** propagación de `tenantId` vía header `x-tenant-id` desde el Gateway hacia los repositorios.
- **`services/gateway`:** `tenantsRouter.ts` (`/api/v1/tenants`) + inyección automática de `x-tenant-id` desde `req.principal.tenantId`.
- **`apps/web`:** `TenantsView.tsx` exclusivo `superadmin`.
