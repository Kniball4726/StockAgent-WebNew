# Plan · Spec 048

1. Aplicar `0010_tenant_integrations.sql` en Supabase.
2. Agregar `getTenantIntegrations` y `upsertTenantIntegrations` en `TenantsRepository`.
3. Exponer `GET/PUT /api/v1/tenants/:id/integrations` con Zod, SoD y OpenAPI.
4. Añadir test unitario y ejecutar `typecheck`, `build`, `test`.
