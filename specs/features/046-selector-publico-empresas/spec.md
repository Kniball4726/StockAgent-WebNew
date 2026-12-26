# Spec 046 · Selector Público de Empresas Activas (Multi-Tenant SaaS)

- **Estado:** `Implemented`
- **Módulos:** `iam`, `controllers/v1/tenantsController.ts`, `routes/v1/tenantsRouter.ts`, `docs/openapi.ts`

## 1. Propósito

Exponer un endpoint público de solo lectura (`GET /api/v1/tenants/public`) que devuelva únicamente `{ id, slug, nombre }` de las empresas activas (`activo = true`) para alimentar el selector de empresa en la pantalla de login SaaS sin exponer usuarios, métricas ni empresas inactivas.

## 2. Requisitos Funcionales

- **RF-01 (`GET /api/v1/tenants/public`):** Devolver `{ tenants: Array<{ id, slug, nombre }> }` filtrado por `activo = true`, ordenado por `id ASC`.
- **RF-02 (Mínimo privilegio):** No requerir JWT previo (uso en pantalla de login), sin exponer campos sensibles ni `activo = false`.
