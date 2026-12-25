# Plan Técnico · Spec 040

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por schema (`orders` ↔ `svc_orders`, `inventory` ↔ `svc_inventory`)
  - [x] Concurrencia `SELECT ... FOR UPDATE` en FIFO, Split Shipments y RMA
  - [x] Saga `orders ↔ inventory` para reingreso vendible de RMA
  - [x] Diseño modular SRP

## 1. Arquitectura Modular

- **`services/orders`:**
  - `src/backorderRepository.ts`: `listBackorders`, `registerBackorder`, `allocateFifo`.
  - `src/fulfillmentRepository.ts`: `listShipments`, `createPartialShipment`.
  - `src/rmaRepository.ts`: `listRma`, `registerRmaInspection`.
  - `src/app.ts` / `src/index.ts`: rutas internas `/backorders/*`, `/orders/:id/shipments`, `/orders/:id/rma`.
- **`services/gateway`:**
  - `src/routes/v1/backordersRouter.ts` (`/api/v1/backorders/*`).
  - Ampliar `pedidosRouter.ts` con `GET/POST /:id/envios` y `GET/POST /:id/rma` (con Saga hacia `inventory`).
