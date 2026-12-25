# ADR-0003 · Arquitectura Multi-Tenant por `tenant_id` y RLS con Superusuario de Plataforma

- **Estado:** Aprobado
- **Fecha:** 2026-12-25
- **Contexto:** StockAgent Web (`StockAgent-Web`).

## Contexto y Problema

StockAgent Web necesita soportar múltiples empresas independientes sobre la misma instancia de Supabase (`stockagent`), permitiendo que un **superusuario de plataforma (`superadmin`)** dé de alta empresas, las habilite o suspenda, y cree sus administradores iniciales, garantizando aislamiento estricto de datos entre empresas.

## Decisión

1. **Catálogo de empresas (`iam.tenants`):**
   - Cada empresa posee un `id`, `slug` (`citext` único), `nombre` y flag `activo` (`boolean`).
   - Los datos iniciales migrados desde el escritorio pertenecen a la empresa por defecto (`id = 1`, `slug = 'default'`).

2. **Rol de plataforma `superadmin` (`tenant_id IS NULL`):**
   - Se incorpora `'superadmin'` en `iam.users` con `tenant_id IS NULL`, mientras que los 8 roles de empresa (`master`, `administrador`, `logistica`, `operador`, `picker`, `despachador`, `cadete`, `consulta`) exigen `tenant_id IS NOT NULL` mediante restricción `CHECK`.
   - `superadmin` gestiona exclusivamente `iam.tenants` y el alta de cuentas iniciales de cada empresa; no opera inventario, pedidos ni auditoría interna de empresas.

3. **Aislamiento por `tenant_id` + RLS como defensa en profundidad:**
   - Todas las tablas operativas de `iam`, `inventory`, `orders`, `chat` y `audit` incorporan `tenant_id bigint not null default 1`.
   - `withTransaction` y `withTenantPool` en `@stockagent/shared-db` configuran `app.current_tenant_id` en la sesión Postgres.
   - Se habilita Row-Level Security (RLS) en las tablas multi-tenant para que los roles `svc_*` queden restringidos automáticamente al `tenant_id` de la transacción.

4. **Bloqueo inmediato de empresas deshabilitadas:**
   - Al deshabilitar una empresa (`activo = false`), `iam-service` rechaza nuevos logins y revoca/invalida sesiones activas de ese `tenant_id` (`403 TENANT_DISABLED`).

## Consecuencias

- **Positivas:** Aislamiento garantizado a nivel de aplicación y de motor Postgres (RLS), onboarding instantáneo de nuevas empresas sin desplegar nuevas bases.
- **Negativas / Riesgos:** Todo nuevo repositorio debe propagar `tenantId` en consultas y transacciones; las pruebas deben cubrir aislamiento cross-tenant.
