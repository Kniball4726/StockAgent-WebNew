# Plan Técnico · Spec 037

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por `tenant_id` en `iam.users`
  - [x] Protección SoD en backend (`setUserActive`) y Gateway
  - [x] Sanitización anti-fórmulas CSV
  - [x] Diseño modular SRP

## 1. Arquitectura Modular

- **`services/iam`:** `IamRepository.setUserActive` + ruta `PATCH /users/:id/status` + prueba unitaria SoD.
- **`services/gateway`:** `PATCH /api/v1/auth/users/:id/status` con auditoría `USUARIO_ESTADO_ACTUALIZADO`.
- **`apps/web`:**
  - `src/utils/csvExport.ts`: `sanitizeCsvCell` y `buildAuditCsv` puros.
  - `src/api/audit.ts` y `src/api/users.ts`.
  - `src/components/AuditView.tsx`, `src/components/UsersView.tsx`, `src/components/DashboardView.tsx`.
