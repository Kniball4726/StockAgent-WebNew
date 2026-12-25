# Plan Técnico · Spec 034

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por schema (`orders` ↔ `svc_orders`, cero joins/FKs con `inventory` o `iam`)
  - [x] Concurrencia (`SELECT ... FOR UPDATE` en transiciones OMS e idempotencia `ON CONFLICT DO NOTHING` por `tx_id`)
  - [x] Saga con compensación ante fallo cross-servicio
  - [x] Diseño modular SRP

## 1. Arquitectura Modular

- **`@stockagent/shared-types`:** `src/orders.ts` (estados OMS, logísticas, `validateOmsTransition`, tipos).
- **`services/orders` (`@stockagent/orders-service`, puerto `3003`):**
  - `src/clientsRepository.ts`: CRUD acotado de clientes.
  - `src/ordersRepository.ts`: listado paginado, detalle, creación idempotente y transición OMS `FOR UPDATE`.
  - `src/app.ts` / `src/index.ts`: Express app con `verifyInternalSecretToken`.
- **`services/gateway`:**
  - `src/routes/v1/pedidosRouter.ts`: endpoints `/api/v1/pedidos/*`, Saga con `inventory-service` y auditoría SoD.
- **`apps/web`:**
  - `src/api/orders.ts` y `src/components/OrdersView.tsx`.
