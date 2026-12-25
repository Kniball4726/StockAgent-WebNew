# Plan Técnico · Spec NNN

- **Fecha:** YYYY-MM-DD
- **Validación contra `specs/constitution.md`:**
  - [ ] Aislamiento por schema Postgres (sin joins/FKs cross-schema)
  - [ ] Concurrencia con `SELECT ... FOR UPDATE` o Saga + idempotencia
  - [ ] Validación SoD en Gateway y servicio
  - [ ] Diseño modular SRP (sin monolitos)

## 1. Arquitectura Modular

- **Servicio(s) afectado(s):** `services/...`
- **Rutas API `/api/v1/...`:** ...
- **Migraciones SQL (`db/migrations/`):** ...
- **Frontend (`apps/web/src/`):** ...

## 2. Estrategia de Pruebas y Rollback

- Pruebas unitarias / integración (Postgres efímero o mocks aislados).
- Plan de rollback seguro.
