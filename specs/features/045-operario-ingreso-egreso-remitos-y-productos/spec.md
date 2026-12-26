# Spec 045 · Formas de Ingreso Configurables y Alta de Productos para Operario

- **Estado:** `Implemented`
- **Servicios / Módulos afectados:** `src/modules/inventory/`, `src/controllers/v1/`, `src/routes/v1/`, `src/helpers/schemas.ts`, `src/docs/openapi.ts`, `db/migrations/0008_formas_ingreso.sql`

## 1. Propósito

Soportar en el backend los flujos dedicados del rol `operador` y configuración por `administrador`:
1. **Formas de ingreso preconfiguradas (`inventory.formas_ingreso`):** catálogo por tenant administrado por `administrador`/`master` (ej. *Ingreso de Fábrica*, *Compra Proveedor*, *Devolución*, *Ajuste positivo*) y consultado por `operador`.
2. **Alta rápida de producto (`POST /api/v1/inventario/productos`):** permitir crear un SKU nuevo en `inventory.products` (con `code`, `name`, `codBarras`, `stock`, `ubicacion`, `stockMinimo`, `stockMaximo`) cuando un remito de egreso o ingreso referencia un producto aún no registrado.

## 2. Requisitos Funcionales

- **RF-01 (`db/migrations/0008_formas_ingreso.sql`):** Crear tabla `inventory.formas_ingreso (id, tenant_id, codigo, nombre, tipo_flujo, requiere_lote, activo, created_at)` con RLS por `app.current_tenant_id`.
- **RF-02 (Endpoints `formas-ingreso`):** `GET /api/v1/inventario/formas-ingreso` (lectura `operador`, `administrador`, `logistica`, `picker`, `consulta`) y `POST`/`PATCH /api/v1/inventario/formas-ingreso` (exclusivo `administrador`, `master`).
- **RF-03 (Alta de producto `POST /api/v1/inventario/productos`):** Permitido para `administrador` y `operador`, validado con Zod (`createProductSchema`), respetando unicidad por `code` y `tenant_id`.

## 3. Criterios de Aceptación (Given / When / Then)

- **Given** un `administrador` **When** crea o desactiva una forma de ingreso **Then** el `operador` solo ve las formas activas de su empresa.
- **Given** un `operador` procesando un remito con un SKU inexistente **When** invoca `POST /api/v1/inventario/productos` **Then** el producto queda creado en `inventory.products` y disponible inmediatamente para ajustar o preparar pedidos.
