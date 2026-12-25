# Tareas · Spec 034

- [x] **T1:** Agregar tipos OMS y `validateOmsTransition` en `@stockagent/shared-types` (`RF-01`).
- [x] **T2:** Implementar `services/orders` (`clientsRepository`, `ordersRepository`, `app.ts`, pruebas unitarias) (`RF-01`, `RF-02`, `RF-04`).
- [x] **T3:** Integrar `pedidosRouter` y Saga `inventory ↔ orders` en `services/gateway` (`RF-03`).
- [x] **T4:** Implementar `apps/web/src/api/orders.ts` y `OrdersView.tsx` en `AppShell` (`RF-05`).
- [x] **T5 · Refactorización modular obligatoria:** Revisar código nuevo/modificado en verde, eliminar duplicación y validar límites SRP.
- [x] **T6 · Verificación final:** Ejecutar `typecheck`, `build` y `test` en todo el monorepo.
- [x] **T7 · Cierre SDD:** Actualizar `spec.md`, `specs/features/README.md`, `AGENTS.md` y `MEMORY.md`.
