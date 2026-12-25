# Spec 042 · Lotes FEFO, Multi-Ubicación y Planes (Mercado Envíos Full / Ingreso de Fábrica)

- **Estado:** `Implemented`
- **Servicios afectados:** `services/inventory`, `services/orders`, `services/gateway`
- **Esquemas Postgres:** `inventory` (`product_locations`, `stock_lots`), `orders` (`planes_mercado_full`, `plan_mercado_full_items`, `cierres_parciales_full`, `planes_ingreso_fabrica`, `plan_ingreso_fabrica_items`, `cierres_parciales_fabrica`)

## 1. Propósito

Completar en la API MVC las capacidades operativas de almacén y planificación existentes en el proyecto de escritorio:
1. **Multi-ubicación (`product_locations`):** consultar ubicaciones por SKU o depósito, crear/actualizar ubicaciones y ejecutar transferencias atómicas bin-a-bin con bloqueo `SELECT ... FOR UPDATE`.
2. **Lotes FEFO (`stock_lots`):** registrar lotes con fecha de vencimiento, listar lotes ordenados por **FEFO** (*First-Expired, First-Out*: `fecha_vencimiento ASC NULLS LAST, id ASC`) y consumir stock descontando automáticamente en orden FEFO dentro de una transacción.
3. **Planes de Trabajo (`planes_mercado_full` y `planes_ingreso_fabrica`):** crear planes con ítems, listar/consultar detalle, registrar avance de picking/control por ítem y ejecutar cierres parciales o finales auditados.

## 2. Roles y Segregación de Funciones (SoD)

- **Consulta (`GET /api/v1/ubicaciones`, `GET /api/v1/lotes`, `GET /api/v1/planes/*`):** todos los roles operativos autenticados (`consulta`, `operador`, `picker`, `despachador`, `logistica`, `administrador`, `master`, `superadmin`).
- **Gestión de ubicaciones y lotes (`POST /api/v1/ubicaciones`, `POST /api/v1/ubicaciones/transferir`, `POST /api/v1/lotes`):** `administrador`, `operador`, `logistica` (y `master`/`superadmin` vía bypass SoD controlado).
- **Consumo FEFO (`POST /api/v1/lotes/consumir`):** `administrador`, `operador`, `picker`, `despachador`.
- **Creación de planes (`POST /api/v1/planes/full`, `POST /api/v1/planes/fabrica`):** `administrador`, `logistica`, `operador`.
- **Ejecución de picking/control y cierres (`PATCH /api/v1/planes/*/:id/items/:itemId`, `POST /api/v1/planes/*/:id/cierre`):** `administrador`, `operador`, `picker`.

## 3. Requisitos Funcionales

- **RF-01 (Ubicaciones y Transferencias Bin-a-Bin):** `LocationsLotsRepository` debe permitir listar ubicaciones filtradas por `productCode` o `ubicacion`, hacer upsert de ubicación y transferir cantidad positiva entre `origenUbicacion` y `destinoUbicacion` bloqueando ambas filas en orden determinístico (`ORDER BY ubicacion ASC FOR UPDATE`) para evitar deadlocks.
- **RF-02 (Lotes FEFO y Consumo Transaccional):** `LocationsLotsRepository` debe registrar lotes (`product_code`, `lote`, `ubicacion`, `fecha_vencimiento`, `stock`, `notas`), listar lotes disponibles ordenados por FEFO y consumir una cantidad solicitada recorriendo los lotes disponibles con `FOR UPDATE`, actualizando su `stock` y marcando `estado = 'agotado'` cuando llegue a `0`. Si el stock disponible en lotes es insuficiente, debe fallar con `INSUFFICIENT_STOCK` (`409`).
- **RF-03 (Planes Mercado Envíos Full e Ingreso Fábrica):** `PlansRepository` debe crear planes Full y de Fábrica con sus ítems en una sola transacción, actualizar el progreso por ítem recalculando `porcentaje` y `estado` (`pendiente` -> `en_proceso`), y registrar cierres parciales/finales en `cierres_parciales_full` / `cierres_parciales_fabrica` marcando el plan `completado` en cierre final.
- **RF-04 (Gateway MVC y OpenAPI 3.0):** Exponer `ubicacionesController.ts`, `planesController.ts`, `ubicacionesRouter.ts` y `planesRouter.ts` en `services/gateway`, retornando respuestas con `X-API-Version: 1` y documentando todas las rutas en `/api/v1/openapi.json`.

## 4. Criterios de Aceptación (Given / When / Then)

- **Given** un SKU con dos lotes disponibles (lote A vence antes que lote B) **When** se solicita consumir `N` unidades **Then** el sistema descuenta primero del lote A y luego del lote B dentro de una transacción `FOR UPDATE`.
- **Given** una transferencia bin-a-bin donde el origen tiene menos stock que el solicitado **When** se invoca `POST /api/v1/ubicaciones/transferir` **Then** se revierte la transacción y responde `409 Conflict`.
- **Given** un rol `consulta` **When** intenta transferir ubicaciones o cerrar un plan **Then** el Gateway responde `403 Forbidden` y registra el intento en auditoría.
