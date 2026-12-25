# Plan Técnico · Spec 039

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por `tenant_id` en `orders.clientes` y `orders.cadete_ubicaciones`
  - [x] SoD en Gateway (`mapaRouter.ts`)
  - [x] Diseño modular SRP

## 1. Arquitectura Modular

- **`services/orders`:** ampliar `ClientsRepository` (`listClients` con `lat`/`lng`, `updateClientGeocode`) + `PATCH /clients/:id/geocode` en `app.ts` + prueba unitaria de rango de coordenadas.
- **`services/gateway`:** `src/routes/v1/mapaRouter.ts` (`/api/v1/mapa/datos` y `/api/v1/mapa/clientes/:id/geocode`).
- **`apps/web`:** `leaflet` + `@types/leaflet`, `src/api/mapa.ts`, `src/components/ClientsMapView.tsx`.
