# Plan Técnico · Spec 045

1. **`db/migrations/0008_formas_ingreso.sql`:** Definir `inventory.formas_ingreso`, índices por `tenant_id`, RLS y seed inicial por tenant.
2. **`src/modules/inventory/catalogRepository.ts`:** Agregar `createProduct(input)` y `listFormasIngreso` / `upsertFormaIngreso` / `setFormaIngresoActive`.
3. **`src/helpers/schemas.ts`:** Esquemas Zod `createProductSchema`, `upsertFormaIngresoSchema`.
4. **`src/controllers/v1/inventarioController.ts` y `src/routes/v1/inventarioRouter.ts`:** Exponer rutas con SoD y actualizar `src/docs/openapi.ts`.
5. **Pruebas:** Tests unitarios de `createProduct` y `formasIngreso` + integración HTTP/MVC.
