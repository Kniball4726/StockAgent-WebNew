# Spec 036 · Arquitectura Multi-Tenant, Superadmin de Plataforma y RLS

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`ADR-0003`](../../adrs/ADR-0003-arquitectura-multitenant-rls.md), [`specs/constitution.md`](../../constitution.md)

---

## 1. Objetivo y Alcance

Habilitar soporte **multi-tenant** en **StockAgent Web** con un superusuario de plataforma (`superadmin`) que cree, habilite y suspenda empresas (`iam.tenants`) y dé de alta su primer usuario `master` / `administrador`, aislando los datos de `iam`, `inventory`, `orders`, `chat` y `audit` por `tenant_id` + **RLS en Postgres**.

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `superadmin` | Listar/crear empresas, habilitar/suspender empresas (`activo`) y crear el primer usuario de una empresa. | No accede a inventario, pedidos, despacho, reparto ni auditoría operativa de empresas (`403`). |
| Roles de empresa (`8 roles`) | Operan exclusivamente dentro de su `tenant_id` asignado. | `403` si intentan acceder a `/api/v1/tenants` o si su empresa está deshabilitada (`TENANT_DISABLED`). |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Esquema Multi-Tenant y RLS (`0007_multitenancy.sql`):** Crear `iam.tenants`, agregar `tenant_id` a las tablas operativas de los 5 schemas con backfill al tenant inicial (`id = 1`), actualizar `CHECK` de `iam.users` para `superadmin` y habilitar políticas RLS usando `app.current_tenant_id`.
- **RF-02 · Propagación de `tenantId` en `shared-db` y `shared-types`:** Incluir `tenantId` en `AuthenticatedPrincipal`, `UserSummary`, `ForbiddenError` (`TENANT_DISABLED`) y `withTransaction(..., { tenantId })`.
- **RF-03 · Gestión de empresas en `iam-service` y `gateway`:** Endpoints `/api/v1/tenants` exclusivos para `superadmin` (listar, crear empresa + usuario inicial opcional, habilitar/deshabilitar empresa) y validación de `tenant.activo` en login y `verifyBearerToken`.
- **RF-04 · Aislamiento en `inventory`, `orders` y `audit`:** Filtrar y persistir `tenant_id` en todas las consultas e inserciones de `CatalogRepository`, `ReservationsRepository`, `ClientsRepository`, `OrdersRepository`, `DispatchRepository`, `RepartoRepository` y `AuditRepository`.
- **RF-05 · Panel `superadmin` en React (`apps/web`):** Vista `TenantsView.tsx` para crear empresas, alternar habilitación (`Activa` / `Suspendida`) y crear el usuario administrador/master inicial de cada empresa.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Empresa deshabilitada):** Given una empresa con `activo = false`, When un usuario de esa empresa intenta iniciar sesión o usar un token existente, Then el sistema responde `403` (`TENANT_DISABLED`).
- **Escenario 2 (Aislamiento SoD de `superadmin`):** Given un usuario `administrador` o `master` de una empresa, When solicita `GET /api/v1/tenants`, Then el Gateway responde `403` (`ACCESO_DENEGADO_SOD`).
- **Escenario 3 (Aislamiento de datos):** Given dos empresas `tenantId = 1` y `tenantId = 2`, When se consultan productos, pedidos o auditoría desde `tenantId = 1`, Then nunca se retornan registros de `tenantId = 2`.
