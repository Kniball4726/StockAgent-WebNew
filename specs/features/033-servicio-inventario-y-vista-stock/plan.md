# Plan Técnico · Spec 033

- **Fecha:** 2026-12-24
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por schema (`inventory` ↔ `svc_inventory`, sin joins cross-schema)
  - [x] Concurrencia determinista (`SELECT ... FOR UPDATE` ordenado por `code`)
  - [x] Validación SoD en Gateway (`createAuditedRoleGuard`)
  - [x] Diseño modular SRP (repositorios, rutas, cliente HTTP y componentes UI separados)

## 1. Arquitectura Modular

- **Servicio `services/inventory` (`@stockagent/inventory-service`, puerto `3002`):**
  - `src/catalogRepository.ts`: consultas de catálogo/detalle, movimientos y `adjustStock` (`FOR UPDATE`).
  - `src/reservationsRepository.ts`: `reserveStock` (bloqueo ordenado `ORDER BY code FOR UPDATE`) y `releaseReservation`.
  - `src/app.ts` / `src/index.ts`: Express app con `verifyInternalSecretToken`.
- **Gateway `services/gateway`:**
  - `src/services/inventoryClient.ts`: cliente HTTP hacia `inventory-service` con `X-Internal-Token`.
  - `src/routes/v1/inventarioRouter.ts`: `/api/v1/productos/*` y `/api/v1/inventario/*` con SoD auditado.
- **Frontend `apps/web`:**
  - `src/api/inventory.ts`: llamadas tipadas a `/api/v1/inventario/*`.
  - `src/components/StockView.tsx`: listado responsive y modal/formulario de ajuste para `administrador`/`operador`.
