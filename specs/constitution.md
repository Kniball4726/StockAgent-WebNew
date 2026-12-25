# Constitución Técnica de StockAgent API

Este documento define los **principios arquitectónicos, de seguridad y de calidad no negociables** de **StockAgent API** (Backend Monolito Modular MVC).
Todo `plan.md`, ADR e implementación debe validarse explícitamente contra esta constitución antes de escribir código. Cualquier excepción requiere un **ADR aprobado** en `specs/adrs/`.

---

## Principio I · Monolito Modular y Aislamiento de Schemas Postgres

1. **Un schema por módulo de dominio, cero joins cross-schema:** Cada módulo en `src/modules/` es dueño exclusivo de su schema en PostgreSQL 17 (`iam`, `inventory`, `orders`, `chat`, `audit`) mediante `src/connection/db.ts` (`SET search_path`). Está prohibido crear claves foráneas o consultas `JOIN` entre schemas distintos.
2. **Concurrencia determinista y sagas:**
   - Dentro de un módulo: reemplazar `BEGIN IMMEDIATE` del escritorio por transacciones Postgres explícitas con `SELECT ... FOR UPDATE` en orden determinista para evitar deadlocks.
   - Entre módulos (`inventory` ↔ `orders`): usar patrón Saga con idempotencia por `tx_id` (`orders.transacciones_procesadas`) y cola persistente de compensaciones (`orders.tx_compensaciones_pendientes`), despachado en memoria (`inProcessTransport.ts`).
3. **Migraciones versionadas:** Todo cambio de DDL debe registrarse en `db/migrations/NNNN_<nombre>.sql`, revisarse antes de aplicarse y cumplir las reglas de seguridad de Supabase (`security_invoker = true` en vistas, `SET search_path = ''` en funciones).
4. **Rendimiento y prevención de N+1:** Prohibido consultar catálogos o líneas de pedido en bucles N+1. Usar consultas batch (`ANY($1)`), pooling de conexiones y vistas de lectura.

---

## Principio II · Segregación de Funciones (IAM / SoD) y Seguridad por Defecto

1. **IAM propio y matriz de 9 roles:** Respetar estrictamente la segregación de funciones entre `superadmin` (gestión multi-tenant) y los 8 roles operativos (`master`, `administrador`, `logistica`, `operador`, `picker`, `despachador`, `cadete`, `consulta`):
   - `superadmin`: creación y habilitación/suspensión de empresas (`iam.tenants`, `tenant_id IS NULL`).
   - `master`: IAM, auditoría forense y administración de sistema; nunca opera pedidos ni altera stock.
   - `administrador`: supervisión operativa, RMA y usuarios operativos; sin acceso a auditoría exclusiva `master` ni mutación de reparto.
   - `logistica`: único rol habilitado para asignar/reasignar/desasignar `Domicilio`/`Transporte` a `cadete`, editar/geocodificar direcciones y registrar demoras.
   - `despachador`: exclusivo entregas locales (`Centro de distribución`, `Comisionista`, `Mabel`, `Canje`); `403` en `Domicilio`/`Transporte`.
   - `cadete`: exclusivo reparto externo asignado a su cuenta, con geofencing auditado.
2. **Validación en servidor y defensa en profundidad:** La autorización SoD se valida siempre en el servidor API (`createRequireAuth`, `createAuditedRoleGuard`) y con políticas **RLS** en Postgres (`app.current_tenant_id`). Los schemas de servicio permanecen revocados para `public`, `anon` y `authenticated` en Supabase.
3. **Criptografía, validación y perímetro:**
   - Contraseñas con `PBKDF2-HMAC-SHA256` (`600_000` iteraciones) y `crypto.timingSafeEqual`, longitud mínima de 10 caracteres, bloqueo tras 5 fallos / 15 minutos, tokens Bearer almacenados como hash SHA-256 en `iam.api_sessions` y purga periódica de sesiones expiradas.
   - Validación declarativa con **Zod** (`validateBody`), rate limiting (`SlidingWindowRateLimiter` global, login y cambio de contraseña), cabeceras `helmet`, CORS estricto, límites anti-DoS (25 MB) y trazabilidad `X-Request-Id`.
   - Secretos gestionados por variables de entorno (`assertProductionSecurityConfig` en `NODE_ENV=production`); prohibido versionar `.env` o credenciales en código.

---

## Principio III · Modularidad Estricta MVC y Contratos Tipados

1. **Sin acoplamiento circular:** Cada capa dentro de `src/` (`server/`, `connection/`, `routes/v1/`, `controllers/v1/`, `views/`, `middleware/`, `helpers/`, `docs/`, `modules/`) mantiene responsabilidades acotadas (SRP) y grafo de dependencias acíclico.
2. **Separación por capas:** Separar rutas HTTP + validación Zod, middlewares SoD/rate-limit/logging, controladores MVC, vista `apiView`, helpers puros y repositorios SQL parametrizados (`pg`).
3. **Excepciones tipadas:** Usar exclusivamente la jerarquía `StockAgentError` (`src/helpers/errors.ts`: `code`, `statusCode`, `context`). Prohibido silenciar errores en backend o capa de datos.
4. **Refactorización obligatoria tras cada feature:** Al terminar las pruebas de una funcionalidad, revisar el código nuevo/modificado para extraer helpers cohesivos, eliminar duplicación y preservar contratos públicos.

---

## Principio IV · Aislamiento de Ambientes (Prod vs. QA) y Trazabilidad Forense

1. **Ambientes separados:** Las pruebas automatizadas deben ejecutarse contra Postgres efímero o mocks aislados, nunca contra la base de producción (`stockagent`).
2. **Auditoría inmutable (*append-only*):** Toda acción crítica de negocio, cambio IAM y denegación `403` SoD debe registrarse en `audit.logs_auditoria`, donde `svc_audit` no posee permisos de `UPDATE`, `DELETE` ni `TRUNCATE`.

---

## Principio V · Calidad Verificable y API Independiente del Cliente

1. **Puertas de verificación obligatorias:** Ningún cambio se cierra sin ejecutar y aprobar `npm run typecheck`, `npm run build` y `npm run test`.
2. **Desacoplamiento cliente-servidor:** Este repositorio provee exclusivamente la API REST (`/api/v1/*`, `/api/v1/openapi.json`, `/api/v1/docs`) para ser consumida por cualquier cliente externo (web, móvil o escritorio) desarrollado en repositorio separado.
