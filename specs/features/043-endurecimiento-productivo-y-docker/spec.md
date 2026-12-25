# Spec 043 · Endurecimiento Productivo y Despliegue Docker

- **Estado:** `Implemented`
- **Servicios afectados:** `packages/shared-types`, `packages/shared-db`, `services/gateway`, `services/iam`, `services/inventory`, `services/orders`, `services/chat`, `services/audit`

## 1. Propósito

Garantizar que la API backend de StockAgent pueda desplegarse de forma segura en producción como repositorio independiente, mediante:
1. **Fail-fast en arranque de producción (`assertProductionSecurityConfig`):** ningún microservicio ni el Gateway pueden iniciar en `NODE_ENV=production` sin un `INTERNAL_SERVICE_SECRET` válido (>= 16 caracteres).
2. **TLS configurable en Postgres (`@stockagent/shared-db`):** soporte de `PG_SSL_CA_FILE` y `PG_SSL_REJECT_UNAUTHORIZED` para habilitar verificación estricta de certificados en producción.
3. **Empaquetado Docker reproducible:** `Dockerfile.service` multi-stage parametrizado por `SERVICE_DIR` + `docker-compose.yml` para levantar los 6 servicios (`gateway`, `iam`, `inventory`, `orders`, `chat`, `audit`) con healthchecks.

## 2. Requisitos Funcionales

- **RF-01 (Fail-Fast de Secreto Interno):** `assertProductionSecurityConfig(env)` en `@stockagent/shared-types` debe lanzar `Error` si `NODE_ENV === "production"` y `INTERNAL_SERVICE_SECRET` tiene menos de 16 caracteres o está ausente. Cada `src/index.ts` de los 6 servicios debe invocarlo al arrancar.
- **RF-02 (TLS Configurable en `shared-db`):** `createServicePool` debe leer `PG_SSL_CA_FILE` (archivo PEM opcional) y `PG_SSL_REJECT_UNAUTHORIZED` (default `false` si no hay CA explícito para compatibilidad con Supabase pooler, `true` si se provee `PG_SSL_CA_FILE` o `PG_SSL_REJECT_UNAUTHORIZED=true`).
- **RF-03 (Docker y Compose):** Proveer `.dockerignore`, `Dockerfile.service` y `docker-compose.yml` en la raíz del repositorio para construir y ejecutar los 6 servicios con variables de entorno externas (`.env`).

## 3. Criterios de Aceptación (Given / When / Then)

- **Given** `NODE_ENV=production` y `INTERNAL_SERVICE_SECRET=""` **When** se llama `assertProductionSecurityConfig` **Then** lanza un error descriptivo antes de abrir el puerto HTTP.
- **Given** `PG_SSL_REJECT_UNAUTHORIZED=true` **When** se construye la configuración SSL del pool **Then** `ssl.rejectUnauthorized` es `true`.
