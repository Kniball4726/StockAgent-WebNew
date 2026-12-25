# Plan Técnico · Spec 042 (Lotes FEFO, Multi-Ubicación y Planes)

## 1. Alineación con `specs/constitution.md`

- **Aislamiento por schema:** `LocationsLotsRepository` opera exclusivamente sobre `inventory.*`; `PlansRepository` opera exclusivamente sobre `orders.*`. Cero joins cross-schema.
- **Multi-tenancy:** Todas las lecturas e inserciones propagan `tenant_id` desde `req.header('x-tenant-id')` / sesión JWT (usando `withTransaction` / `withPoolClient` con `tenantId`).
- **MVC en Gateway:** Controladores finos en `services/gateway/src/controllers/v1/`, rutas con middlewares SoD en `services/gateway/src/routes/v1/`, vistas en `views/apiView.ts` y documentación en `docs/openapi.ts`.

## 2. Diseño Modular

1. **`services/inventory/src/locationsLotsRepository.ts`:**
   - `listLocations(tenantId, filter)`
   - `upsertLocation(tenantId, input)`
   - `transferLocationStock(tenantId, input)` -> `FOR UPDATE` ordenado por `ubicacion ASC`
   - `listLotsFefo(tenantId, productCode?)` -> `ORDER BY fecha_vencimiento ASC NULLS LAST, id ASC`
   - `createOrAddLot(tenantId, input)`
   - `consumeLotsFefo(tenantId, productCode, quantity, ubicacion?)` -> `FOR UPDATE` en orden FEFO
   - Helper puro `allocateFefoConsumption(lots, quantity)` exportado y cubierto por unit tests.
2. **`services/orders/src/plansRepository.ts`:**
   - `listFullPlans(tenantId)`, `getFullPlanDetail(tenantId, planId)`, `createFullPlan(tenantId, input)`, `recordFullItemProgress(tenantId, planId, itemId, deltaPick, deltaDesc)`, `closeFullPlan(tenantId, planId, tipo, picker)`
   - `listFactoryPlans(tenantId)`, `getFactoryPlanDetail(tenantId, planId)`, `createFactoryPlan(tenantId, input)`, `recordFactoryItemProgress(tenantId, planId, itemId, deltaCtrl, deltaIng)`, `closeFactoryPlan(tenantId, planId, tipo, picker)`
   - Helper puro `calculatePlanPercentage(total, completed)` exportado y cubierto por unit tests.
3. **`services/gateway/src/`:**
   - `controllers/v1/ubicacionesController.ts`
   - `controllers/v1/planesController.ts`
   - `routes/v1/ubicacionesRouter.ts`
   - `routes/v1/planesRouter.ts`
   - Registro en `app.ts` y `docs/openapi.ts`.
