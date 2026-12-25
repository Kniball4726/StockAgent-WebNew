# Plan Técnico · Spec 044 (Monolito Modular)

1. **Exports limpios por módulo:** Agregar `src/module.ts` (o exportar desde `src/app.ts` + repositorios) en `iam`, `inventory`, `orders`, `chat` y `audit`, configurando `main: "dist/module.js"` (o `exports`) en cada `package.json` para que `@stockagent/gateway` pueda importarlos sin disparar `app.listen()`.
2. **Despachador Express in-process:** Crear `services/gateway/src/services/inProcessTransport.ts` que ejecute una petición `(method, path, headers, body)` directamente sobre una instancia Express (`IncomingMessage`/`ServerResponse` en memoria), y conectarlo en `internalHttp.ts` cuando el destino sea `inprocess://<service>`.
3. **Auditoría directa y verificación directa de principal:** `createDirectAuditClient(auditRepo)` y `createDirectVerifyPrincipal(iamRepo)` en el Gateway para evitar serialización innecesaria en el camino crítico de auth y auditoría.
4. **Entrypoint único:** `services/gateway/src/monolith.ts` (y `index.ts` usando modo monolito por defecto cuando `MONOLITH_MODE !== "false"`), con `DATABASE_URL_<X> ?? DATABASE_URL`.
5. **Docker y scripts raíz:** Actualizar `package.json` (`"start": "npm run start --workspace=@stockagent/gateway"`), `Dockerfile.service` / `Dockerfile` y `docker-compose.yml` a un único servicio `api`.
