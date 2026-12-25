# Tareas · Spec 036

- [x] **T1:** Crear y aplicar migración `0007_multitenancy.sql` en Supabase (`RF-01`).
- [x] **T2:** Actualizar `@stockagent/shared-types` y `@stockagent/shared-db` con `tenantId` y `superadmin` (`RF-02`).
- [x] **T3:** Implementar `TenantsRepository` y soporte multi-tenant en `services/iam`, `services/audit`, `services/inventory` y `services/orders` (`RF-03`, `RF-04`).
- [x] **T4:** Integrar `tenantsRouter` y propagación `x-tenant-id` en `services/gateway` (`RF-03`, `RF-04`).
- [x] **T5:** Implementar `TenantsView.tsx` en `apps/web` (`RF-05`).
- [x] **T6 · Refactorización modular y verificación:** Revisar código, ejecutar `typecheck`, `build`, `test` y cerrar SDD.
