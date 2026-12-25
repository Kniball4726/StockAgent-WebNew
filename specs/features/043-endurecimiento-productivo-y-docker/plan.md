# Plan Técnico · Spec 043

1. **`packages/shared-types/src/audit.ts`:** Agregar `assertProductionSecurityConfig(env = process.env): void` y exportarla en `packages/shared-types/src/index.ts` + tests en `packages/shared-types/test/securityConfig.test.ts`.
2. **`packages/shared-db/src/pool.ts`:** Extraer helper puro `resolvePoolSslConfig(isLocal, env)` que soporte `PG_SSL_CA_FILE` y `PG_SSL_REJECT_UNAUTHORIZED` + test en `packages/shared-db/test/poolSsl.test.ts` (añadiendo script `test` a `packages/shared-db/package.json`).
3. **Entrypoints `services/*/src/index.ts`:** Invocar `assertProductionSecurityConfig()` al inicio de `gateway`, `iam`, `inventory`, `orders`, `chat`, `audit`.
4. **Docker:** Crear `.dockerignore`, `Dockerfile.service` (multi-stage Node 22 Alpine) y `docker-compose.yml` en raíz, y actualizar `README.md` con instrucciones de despliegue Docker.
