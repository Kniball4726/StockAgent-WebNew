# Plan · Spec 046

1. Agregar `listActivePublicTenants()` en `TenantsRepository`.
2. Exponer `GET /tenants/public` en `src/modules/iam/app.ts` y `GET /api/v1/tenants/public` en `tenantsController.ts` / `tenantsRouter.ts` + `openapi.ts`.
3. Ejecutar `typecheck`, `build` y `test` y cerrar SDD.
