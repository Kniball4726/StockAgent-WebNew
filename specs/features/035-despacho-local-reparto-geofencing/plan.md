# Plan Técnico · Spec 035

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por schema (`orders` ↔ `svc_orders`)
  - [x] Concurrencia (`SELECT ... FOR UPDATE` en despacho, asignación y entrega)
  - [x] SoD estricto (`despachador` local, `logistica` asignación, `cadete` entrega, `administrador` solo lectura)
  - [x] Diseño modular SRP

## 1. Arquitectura Modular

- **`@stockagent/shared-types`:** `src/geofence.ts` (`haversineDistanceMeters`, `evaluateGeofence`, tipos de despacho y reparto).
- **`services/orders`:**
  - `src/dispatchRepository.ts`: pedidos locales, escaneo de bultos, confirmación de despacho.
  - `src/repartoRepository.ts`: asignaciones de reparto, ciclo del cadete, geofencing y GPS en vivo.
  - `src/app.ts`: rutas `/dispatch/*` y `/reparto/*`.
- **`services/gateway`:**
  - `src/routes/v1/despachoRouter.ts` (`/api/v1/despacho/*`)
  - `src/routes/v1/repartoRouter.ts` (`/api/v1/reparto/*`)
- **`apps/web`:** `src/api/reparto.ts`, `DispatchView.tsx`, `RepartoView.tsx`.
