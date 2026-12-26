# Plan · Spec 047

1. Aplicar migración `0009_universal_master_and_global_username.sql` en Supabase.
2. Actualizar `iamRepository.ts` (`listUsers`, `createUser`, `setUserActive`), `modules/iam/app.ts`, `authController.ts` y `schemas.ts`.
3. Añadir tests unitarios en `iamRepository.test.ts` y ejecutar `typecheck`, `build`, `test`.
