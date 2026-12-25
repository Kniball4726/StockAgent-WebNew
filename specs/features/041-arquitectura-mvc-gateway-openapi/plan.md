# Plan Técnico · Spec 041

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Separación estricta Vista (JSON/OpenAPI) / Controlador / Rutas / Servicios
  - [x] OpenAPI deshabilitado por defecto en producción (`API_DOCS_ENABLED=false`)
  - [x] Retrocompatibilidad 100 % de `/api/v1/*`

## 1. Arquitectura MVC en `services/gateway/src/`

```text
services/gateway/src/
├── views/
│   └── apiView.ts              # Respuestas y errores JSON uniformes + X-API-Version
├── docs/
│   └── openapi.ts              # Documento OpenAPI 3.0.3 completo de /api/v1/*
├── controllers/v1/
│   ├── authController.ts
│   ├── tenantsController.ts
│   ├── auditoriaController.ts
│   ├── inventarioController.ts
│   ├── pedidosController.ts
│   ├── backordersController.ts
│   ├── despachoController.ts
│   ├── repartoController.ts
│   ├── mapaController.ts
│   └── chatController.ts
└── routes/v1/                  # Solo binding de rutas + middlewares Auth/SoD/RateLimit
```
