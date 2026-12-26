# Memoria Viva del Proyecto · StockAgent Web

> **Propósito:** Memoria táctica y concisa entre sesiones (lecciones aprendidas, trampas reales del código, particularidades del entorno y estado en curso).
> **Reglas de mantenimiento:**
> - Mantener este archivo **compacto (`< 150` líneas / `< 8 KB`)** porque se incluye siempre desde `AGENTS.md`.
> - **NO** guardar contraseñas, tokens, claves API ni datos reales de clientes o stock.
> - **NO** duplicar `specs/constitution.md` ni `README.md`; registrar solo hallazgos operativos y decisiones tácticas concretas.
> - Al cerrar una feature (`sdd-verify`) o resolver un bug sutil, actualizar este archivo y podar entradas obsoletas.

---

## 1. Trampas Conocidas y Convenciones del Monorepo

- **Orden de compilación en workspaces npm:** `services/*` consumen `@stockagent/shared-types` y `@stockagent/shared-db` vía `dist/`. Si se limpian artefactos o se modifican paquetes compartidos, ejecutar `npm run build --workspace=@stockagent/shared-types --workspace=@stockagent/shared-db` **antes** de `npm run typecheck`.
- **Instalación npm en Windows sandbox:** `npm install` requiere acceso a `registry.npmjs.org` fuera del sandbox; `typecheck`, `build` y `test` corren normalmente dentro del sandbox.
- **Compatibilidad de hashes con escritorio (`Agentes`):** `services/iam/src/password.ts` usa `pbkdf2:sha256:600000$<32-hex-salt>$<64-hex-derived>` pasando el salt como texto UTF-8 (no bytes crudos) para mantener paridad 1:1 con `src/auth/password.py` del proyecto de escritorio.
- **Aislamiento de schemas en Postgres:** `packages/shared-db` configura `SET search_path TO <schema>, extensions` en cada conexión del pool. Nunca hacer joins ni FKs entre `iam`, `inventory`, `orders`, `chat` y `audit`.
- **Vistas y funciones en Supabase:** Usar `WITH (security_invoker = true)` en vistas y `SET search_path = ''` en funciones de trigger para pasar limpio los advisors de seguridad de Supabase.

---

## 2. Entorno y Base de Datos

- **Proyecto de referencia (solo lectura):** `C:\Users\glrd4\Desktop\Universidad\Antigravity\Agentes` (NO modificar).
- **Base de datos Supabase:** organización `stockagent` (`pjuxqrefcrmxrjhfljoa`), proyecto `stockagent`, ref `nyrdxjvvobgrjxigpkxy` (`us-east-1`, Postgres 17).
- **Migraciones aplicadas (`0001`–`0006`):** `iam` (4 tablas), `inventory` (12 tablas + 2 vistas), `orders` (23 tablas), `chat` (3 tablas), `audit` (1 tabla *append-only*).
- **Tests:** Usar siempre Postgres efímero o mocks en memoria; nunca apuntar pruebas automatizadas a producción.

---

## 3. Estado Activo y Decisiones Tomadas

- **2026-12-24 · Fundación (`Spec 031`, `ADR-0001`, `ADR-0002`):**
  - Confirmado **IAM propio** (8 roles SoD: `master`, `administrador`, `logistica`, `operador`, `picker`, `despachador`, `cadete`, `consulta`), sin Supabase Auth en esta etapa.
  - Confirmado stack **React + TypeScript** (`apps/web`) y **Node.js + Express + TypeScript** (`services/gateway`, `services/iam`, paquetes `@stockagent/shared-*`).
  - Migraciones `0001`–`0006` aplicadas y verificadas en Supabase (`get_advisors` sin alertas en los 5 schemas) y datos iniciales migrados desde SQLite (`db/etl/`).
- **2026-12-24 · Endurecimiento (`Spec 032` `Implemented`):**
  - Creado `services/audit` (`audit.logs_auditoria` *append-only*, `GET /api/v1/auditoria` exclusivo `master`), secreto interno `X-Internal-Token` (`INTERNAL_SERVICE_SECRET`, obligatorio en `NODE_ENV=production`), `SlidingWindowRateLimiter` por IP en `/login` y flujo `change-password` + `mustChangePassword` en `apps/web`.
- **2026-12-25 · Inventario (`Spec 033` `Implemented`):**
  - Creado `services/inventory` (`inventory` schema, `SELECT ... FOR UPDATE` ordenado por SKU, `v_stock_disponible`), rutas `/api/v1/inventario/*` con SoD auditado en `services/gateway` y `StockView` en `apps/web`.
- **2026-12-25 · Pedidos y OMS (`Spec 034` `Implemented`):**
  - Creado `services/orders` (`orders` schema, `ClientsRepository`, `OrdersRepository` con idempotencia `tx_id` y `SELECT ... FOR UPDATE`), `validateOmsTransition` en `@stockagent/shared-types`, Saga `orders ↔ inventory` en `/api/v1/pedidos` y `OrdersView` en `apps/web`.
- **2026-12-25 · Despacho y Reparto (`Spec 035` `Implemented`):**
  - Implementado `evaluateGeofence` (Haversine `200m`), `DispatchRepository` (exclusivo local para `despachador`), `RepartoRepository` (asignación exclusiva `logistica`, entrega `cadete` con excepción auditada `ENTREGA_FUERA_DE_RADIO`), rutas `/api/v1/despacho/*` y `/api/v1/reparto/*` en `gateway`, y vistas `DispatchView`/`RepartoView` en `apps/web`.
- **2026-12-25 · Multi-Tenancy y Superadmin (`Spec 036` `Implemented`, `ADR-0003`):**
  - Migración `0007_multitenancy.sql` aplicada en Supabase (`iam.tenants`, rol `superadmin` con `tenant_id IS NULL`, `tenant_id` en tablas operativas y RLS por `app.current_tenant_id`).
  - `TenantsRepository` + `/api/v1/tenants` + `TenantsView` en `apps/web` y propagación `x-tenant-id` en `gateway` y servicios.
- **2026-12-25 · Panel Admin y Dashboard (`Spec 037` `Implemented`):**
  - `setUserActive` (`PATCH /api/v1/auth/users/:id/status`) con protección SoD de `master`, `AuditView` (exportación CSV anti-fórmulas + UTF-8 BOM y JSON), `UsersView` y `DashboardView` en `apps/web`.
- **2026-12-25 · Chat y Chatbot SoD (`Spec 038` `Implemented`):**
  - Creado `services/chat` (`chat` schema, lecturas por usuario en `mensajes_chat_leidos` y `chat_bot_eventos`), motor `classifyBotIntent` en `@stockagent/shared-types`, `/api/v1/chat/*` en `gateway` y `FloatingChat.tsx` en `apps/web`.
- **2026-12-25 · Mapa de Clientes y GPS en Vivo (`Spec 039` `Implemented`):**
  - Ampliado `ClientsRepository` (`updateClientGeocode`), creado `mapaRouter.ts` (`/api/v1/mapa/datos` con GPS en vivo exclusivo `logistica`/`administrador`) y `ClientsMapView.tsx` con Leaflet + OSM en `apps/web`.
- **2026-12-25 · Backorders FIFO, Split Shipments y RMA (`Spec 040` `Implemented`):**
  - Creados `BackorderRepository`, `FulfillmentRepository` y `RmaRepository` en `services/orders` (`FOR UPDATE` FIFO por prioridad/antigüedad), `backordersRouter.ts` y Saga RMA→Inventory en `pedidosRouter.ts` (exclusivo `administrador`).
- **2026-12-25 · MVC Gateway y OpenAPI 3.0 (`Spec 041` `Implemented`):**
  - Refactorizado `services/gateway` a MVC (`views/apiView.ts` con `X-API-Version: 1`, 10 controladores en `controllers/v1/`, rutas puras en `routes/v1/` y contrato `/api/v1/openapi.json`).
- **2026-12-25 · Separación Backend Puro:**
  - Eliminada la carpeta `apps/web` y el workspace `apps/*` de `package.json`; el repositorio queda enfocado 100% como Backend/API MVC para ser consumido desde un cliente en repositorio separado.
- **2026-12-25 · FEFO, Ubicaciones y Planes (`Spec 042` `Implemented`):**
  - Creados `LocationsLotsRepository` en `services/inventory` (transferencias `FOR UPDATE`, consumo FEFO), `PlansRepository` en `services/orders` (Mercado Envíos Full e Ingreso Fábrica), `ubicacionesController`/`planesController` + routers MVC en `gateway` y rutas `/api/v1/almacen/*` y `/api/v1/planes/*` en OpenAPI.
- **2026-12-25 · Endurecimiento Productivo y Docker (`Spec 043` `Implemented`):**
  - Agregado `assertProductionSecurityConfig()` en `@stockagent/shared-types` (fail-fast en los 6 servicios), soporte `PG_SSL_CA_FILE`/`PG_SSL_REJECT_UNAUTHORIZED` en `@stockagent/shared-db`, `Dockerfile.service` y `docker-compose.yml`.
- **2026-12-25 · Monolito Modular en Un Solo Servidor (`Spec 044` `Implemented`):**
  - Unificado todo el código en `src/` único en raíz (`index.ts`, `server/`, `connection/`, `controllers/v1/`, `routes/v1/`, `views/`, `middleware/`, `helpers/`, `docs/`, `modules/`), con un único `package.json`, `tsconfig.json` y `nodemon.json`. Mantiene los 5 schemas Postgres aislados (`iam`, `inventory`, `orders`, `chat`, `audit`) y despacho en memoria (`inProcessTransport.ts`).
- **2026-12-25 · Endurecimiento Final de la API (58/58 tests):**
  - Añadida validación declarativa **Zod** (`validateBody` + `schemas.ts`) en todos los routers `/api/v1/*`, trazabilidad `X-Request-Id` + logs JSON (`requestLogger.ts`), Swagger UI en `/api/v1/docs`, rate limit global + `/auth/change-password`, purga periódica de sesiones (`purgeExpiredSessions`), contrato de migraciones/RLS y batería de integración HTTP/MVC (`apiIntegration.test.ts`). Repositorio inicializado en rama `main`.
- **2026-12-25 · Formas de Ingreso Configurables y Alta de Productos (`Spec 045` `Implemented`):**
  - Migración `0008_formas_ingreso.sql` aplicada en Supabase (`inventory.formas_ingreso` con RLS multi-tenant, sin alertas en `get_advisors`).
  - Añadidos `POST /api/v1/inventario/productos`, `GET/POST /api/v1/inventario/formas-ingreso` y `PATCH /api/v1/inventario/formas-ingreso/:id/status` con validación Zod y SoD (`60/60` tests).
- **2026-12-26 · Selector Público de Empresas (`Spec 046` `Implemented`):**
  - Añadido `GET /api/v1/tenants/public` (`TenantsRepository.listActivePublicTenants`) devolviendo `{ id, slug, nombre }` de empresas activas para el selector SaaS de login.
- **2026-12-26 · Master Universal y Login Automático (`Spec 047` `Implemented`):**
  - Migración `0009_universal_master_and_global_username.sql` aplicada (`master` con `tenant_id IS NULL`, `idx_users_global_username` único global).
  - `master` solo crea cuentas `administrador` asignadas a un `tenantId`; `administrador` no ve ni puede crear cuentas `master`.
- **2026-12-26 · Integraciones por Empresa (`Spec 048` `Implemented`):**
  - Migración `0010_tenant_integrations.sql` aplicada (`iam.tenant_integrations` con RLS); `GET/PUT /api/v1/tenants/:id/integrations` con cifrado AES-256-GCM para secretos.
