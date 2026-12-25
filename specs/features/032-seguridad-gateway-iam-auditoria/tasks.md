# Tareas · Spec 032

- [x] **T1:** Agregar tipos de auditoría y `RateLimitError` en `@stockagent/shared-types` (`RF-02`, `RF-04`).
- [x] **T2:** Implementar `services/audit` (`@stockagent/audit-service`) con `AuditRepository`, middleware `X-Internal-Token` y pruebas unitarias (`RF-01`, `RF-04`).
- [x] **T3:** Endurecer `services/iam` con middleware `X-Internal-Token` y `changePassword` (`RF-01`, `RF-03`).
- [x] **T4:** Endurecer `services/gateway` con `SlidingWindowRateLimiter`, cliente `auditClient`, ruta `/api/v1/auth/change-password`, `/api/v1/auditoria` (`master` SoD) y pruebas unitarias (`RF-01`, `RF-02`, `RF-03`, `RF-05`).
- [x] **T5:** Agregar `ChangePasswordView` y flujo `mustChangePassword` en `apps/web` (`RF-03`).
- [x] **T6 · Refactorización modular obligatoria:** Revisar código nuevo/modificado en verde, eliminar duplicación y validar límites SRP.
- [x] **T7 · Verificación final:** Ejecutar `typecheck`, `build` y `test` en todo el monorepo.
- [x] **T8 · Cierre SDD:** Actualizar estado en `spec.md`, `specs/features/README.md`, `AGENTS.md` y `MEMORY.md`.
