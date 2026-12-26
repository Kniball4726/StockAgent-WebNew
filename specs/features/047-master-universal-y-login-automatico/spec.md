# Spec 047 · Master Universal, Detección Automática de Empresa y Reglas SoD de Usuarios

- **Estado:** `Implemented`
- **Migración:** `db/migrations/0009_universal_master_and_global_username.sql`
- **Módulos:** `iam` (`iamRepository.ts`, `app.ts`), `controllers/v1/authController.ts`, `helpers/schemas.ts`

## 1. Propósito

Convertir `master` en el rol universal de plataforma (`tenant_id IS NULL`), permitir el login únicamente con `username` + `password` (detección automática de empresa por `username` globalmente único) y aplicar separación estricta en creación y visibilidad de usuarios.

## 2. Requisitos Funcionales

- **RF-01 (`master` universal):** `iam.users` asigna `tenant_id IS NULL` a `master` (y `superadmin`).
- **RF-02 (`master` solo crea `administrador`):** `POST /api/v1/auth/users` con actor `master` exige `role === 'administrador'` y `tenantId >= 1` destino; rechaza cualquier otro rol con `403`.
- **RF-03 (`administrador` crea roles operativos sin `master`):** `administrador` crea cualquier rol operativo de su empresa excepto `master` / `superadmin`.
- **RF-04 (Visibilidad oculta de `master`):** `GET /api/v1/auth/users` oculta cuentas `master` / `superadmin` cuando el actor no es `master`.
