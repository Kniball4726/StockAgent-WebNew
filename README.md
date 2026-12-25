# StockAgent API (Backend MVC)

API REST de **StockAgent**, construida como **Monolito Modular MVC** (**Node.js + Express + TypeScript**), contrato OpenAPI 3.0.3 (`/api/v1/openapi.json` y Swagger UI en `/api/v1/docs`) y **PostgreSQL 17 (Supabase)**, siguiendo **Spec-Driven Development (SDD)**.

> El cliente web/escritorio se desarrolla en un repositorio separado que consume esta API.

## Principios del proyecto

- **Flujo SDD y Contrato Modular:** Regido por [`AGENTS.md`](AGENTS.md), [`specs/constitution.md`](specs/constitution.md) y [`MEMORY.md`](MEMORY.md).
- **Aislamiento total del escritorio:** el repositorio original (`Agentes`) es solo referencia de lectura y no se modifica.
- **Un schema Postgres por servicio:** `iam`, `inventory`, `orders`, `chat`, `audit`. Sin joins ni foreign keys entre schemas; consistencia cross-servicio mediante sagas e idempotencia.
- **Seguridad y SoD en backend/gateway:** 9 roles (`superadmin`, `master`, `administrador`, `logistica`, `operador`, `picker`, `despachador`, `cadete`, `consulta`), IAM propio compatible con hashes del escritorio, multi-tenancy con RLS y auditoría forense append-only.

## Estructura del proyecto

```text
StockAgent-Web/
├── AGENTS.md                         # Guía SDD, contrato modular y registro progresivo de specs
├── MEMORY.md                         # Memoria viva del proyecto (< 150 líneas)
├── package.json                      # Proyecto único Node.js + Express + TypeScript
├── tsconfig.json
├── nodemon.json                      # Recarga automática en desarrollo (tsx + .env)
├── db/
│   ├── README.md
│   └── migrations/                   # Migraciones SQL 0001..0007 aplicadas en Supabase
├── src/
│   ├── index.ts                      # Arranque único del servidor Express (PORT 3000)
│   ├── server/                       # app.ts, monolith.ts y batería de integración HTTP/MVC
│   ├── connection/                   # db.ts (pool PostgreSQL aislado por schema y TLS)
│   ├── controllers/v1/               # 12 controladores MVC
│   ├── routes/v1/                    # 13 routers Express con validación Zod y SoD
│   ├── views/                        # apiView.ts (respuestas JSON/204 + X-API-Version)
│   ├── middleware/                   # auth, rateLimiter, requestLogger, validate, security
│   ├── docs/                         # OpenAPI 3.0.3 (/api/v1/openapi.json) y Swagger UI (/api/v1/docs)
│   ├── helpers/                      # errores, roles, schemas Zod, geofence, OMS, chatbot, password, transporte
│   └── modules/                      # Módulos aislados por schema (iam, inventory, orders, chat, audit)
└── specs/
    ├── README.md
    ├── constitution.md               # Principios arquitectónicos y de seguridad no negociables
    ├── templates/                    # Plantillas SDD (spec, plan, tasks, adr)
    ├── adrs/                         # ADR-0001..ADR-0003
    └── features/                     # Especificaciones numeradas (031-044)
```

## Comandos principales

```powershell
npm run dev
npm run typecheck
npm run build
npm run test
npm start
```

> `npm start` levanta el **Monolito Modular** en un único servidor Express en el puerto `3000` (usando `DATABASE_URL` o `DATABASE_URL_<SERVICIO>`).

La documentación OpenAPI 3.0.3 queda disponible en `/api/v1/openapi.json` y la interfaz interactiva Swagger UI en `/api/v1/docs` (habilitable en producción con `API_DOCS_ENABLED=true`).

## CI/CD con GitHub Actions

El workflow [ci-cd.yml](.github/workflows/ci-cd.yml) ejecuta automáticamente `npm ci`, `npm run typecheck`, `npm run build` y `npm run test` en cada `push` o `pull_request` hacia `main`. Al pasar CI en `main`, el job `cd` compila `dist/`, empaqueta `stockagent-api-v1.0.<run>.zip`, publica un **GitHub Release** y (si existe `DEPLOY_HOOK_URL` en Secrets) dispara el webhook de despliegue.
