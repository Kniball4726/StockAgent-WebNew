# Spec 041 · Arquitectura MVC en API Gateway y Contrato OpenAPI 3.0 Agnóstico al Cliente

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`specs/constitution.md`](../../constitution.md), [`AGENTS.md`](../../../AGENTS.md)

---

## 1. Objetivo y Alcance

Estructurar `@stockagent/gateway` bajo el patrón **Modelo / Vista (Representación JSON + OpenAPI) / Controlador** para que la API REST `/api/v1/*` sea limpia, modular y consumible por **cualquier cliente en cualquier lenguaje** (React, Flutter/Dart, Python, cURL, etc.) mediante un contrato **OpenAPI 3.0** completo.

---

## 2. Roles y Segregación de Funciones (SoD)

La matriz SoD vigente (8 roles de empresa + `superadmin`) se mantiene intacta en los middlewares de ruta (`createRequireAuth`, `createAuditedRoleGuard`).

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Capa Vista JSON (`views/apiView.ts`):** Centralizar la serialización de respuestas y errores HTTP en `@stockagent/gateway` con cabeceras estándar (`X-API-Version: 1`) y formato uniforme `{ code, message, context }` en errores.
- **RF-02 · Capa Controladores (`controllers/v1/*`):** Extraer la lógica de request/response y orquestación HTTP fuera de `routes/v1/*` hacia controladores dedicados por dominio (`auth`, `tenants`, `auditoria`, `inventario`, `pedidos`, `backorders`, `despacho`, `reparto`, `mapa`, `chat`).
- **RF-03 · Contrato OpenAPI 3.0 (`GET /api/v1/openapi.json`):** Exponer especificación OpenAPI 3.0.3 con todos los endpoints `/api/v1/*`, esquemas de seguridad (`BearerAuth` y `ApiKeyAuth`) y modelos JSON cuando `API_DOCS_ENABLED=true` (o fuera de producción), deshabilitado por defecto en `NODE_ENV=production`.
- **RF-04 · Retrocompatibilidad 100 %:** Conservar todas las URLs, códigos HTTP y payloads JSON consumidos por `@stockagent/web` y clientes móviles/externos.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Contrato OpenAPI):** Given `API_DOCS_ENABLED=true`, When un cliente solicita `GET /api/v1/openapi.json`, Then recibe un documento OpenAPI 3.0.3 válido con `openapi: "3.0.3"`, `securitySchemes` y todos los endpoints `/api/v1/*`.
- **Escenario 2 (Seguridad en producción):** Given `NODE_ENV=production` y `API_DOCS_ENABLED` sin definir o `false`, When se solicita `GET /api/v1/openapi.json`, Then responde `404`.
- **Escenario 3 (Separación MVC):** Given cualquier dominio en `services/gateway`, When se inspeccionan `routes/v1/*.ts`, Then solo declaran middlewares y delegan en `controllers/v1/*.ts` sin llamadas `fetch` directas.
