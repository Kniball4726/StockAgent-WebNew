# Plan Técnico · Spec 032

- **Fecha:** 2026-12-24
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por schema Postgres (`iam` ↔ `svc_iam`, `audit` ↔ `svc_audit`, sin joins/FKs cross-schema)
  - [x] Concurrencia determinista (`SELECT ... FOR UPDATE` en IAM, *append-only* en Audit)
  - [x] Validación SoD en Gateway (`requireExactRoles("master")` en `/api/v1/auditoria`)
  - [x] Diseño modular SRP (sin monolitos: middlewares, repositorios y vistas separados)

## 1. Arquitectura Modular

- **Paquete `@stockagent/shared-types`:**
  - Agregar `RateLimitError` (`429`, `RATE_LIMIT_EXCEEDED`) si aplica, y tipos `AuditEventInput` / `AuditLogEntry`.
- **Servicio `services/audit` (`@stockagent/audit-service`, puerto `3005`):**
  - `src/internalAuth.ts`: middleware de validación en tiempo constante de `X-Internal-Token`.
  - `src/auditRepository.ts`: `recordEvent(...)` y `listEvents(filters)` sobre `audit.logs_auditoria`.
  - `src/app.ts` / `src/index.ts`: Express app (`/health`, `/events`).
- **Servicio `services/iam` (`@stockagent/iam-service`):**
  - Reutilizar validación `X-Internal-Token` en rutas internas (`/auth/*`, `/users`).
  - `IamRepository.changePassword(userId, currentPassword, newPassword)`.
  - Ruta `POST /auth/change-password`.
- **Servicio `services/gateway` (`@stockagent/gateway`):**
  - `src/middleware/rateLimiter.ts`: `SlidingWindowRateLimiter` puro y testeable.
  - `src/services/auditClient.ts`: cliente HTTP con `X-Internal-Token` para emitir eventos a `audit-service`.
  - `src/middleware/auth.ts`: integrar notificación de `ACCESO_DENEGADO_SOD` al responder `403`.
  - `src/routes/v1/authRouter.ts`: rate limit en `/login`, auditoría de login y ruta `/change-password`.
  - `src/routes/v1/auditoriaRouter.ts`: `GET /api/v1/auditoria` protegido con `requireAuth` + `requireExactRoles("master")`.
- **Frontend `apps/web`:**
  - `src/api/client.ts`: `changePassword(token, currentPassword, newPassword)`.
  - `src/components/ChangePasswordView.tsx`: formulario accesible cuando `user.mustChangePassword === true`.

## 2. Estrategia de Pruebas y Rollback

- Pruebas unitarias con `node:test` para `SlidingWindowRateLimiter`, `verifyInternalToken`, `AuditRepository` (mock de `Pool`), `IamRepository.changePassword` y `requireExactRoles` con auditoría `403`.
- Sin cambios de DDL (las tablas `iam.users` y `audit.logs_auditoria` ya existen en Supabase).
