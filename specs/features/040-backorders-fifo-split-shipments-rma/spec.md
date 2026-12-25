# Spec 040 · Backorders FIFO, Envíos Parciales (Split Shipments) y Devoluciones RMA

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`specs/constitution.md`](../../constitution.md), `Agentes/src/orders/backorder_repo.py`, `fulfillment_repo.py`, `rma_repo.py`

---

## 1. Objetivo y Alcance

Completar en el backend (`@stockagent/orders-service` y `@stockagent/gateway`) la lógica OMS avanzada del escritorio:
1. **Cola de Backorders FIFO** (`orders.pedido_backorders`) ordenada por prioridad (`urgente > alta > normal`) y antigüedad (`created_at ASC, id ASC`).
2. **Envíos Parciales (`Split Shipments`)** (`orders.pedido_envios`, `orders.pedido_envio_items`) para despachar lo disponible mientras el faltante queda en backorder.
3. **Inspección de Devoluciones RMA** (`orders.pedido_devoluciones_rma`) por línea (`vendible`, `cuarentena`, `merma`), exclusivo `administrador`, con reposición de unidades vendibles en `@stockagent/inventory-service`.

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `administrador` | Consultar/registrar backorders, crear envíos parciales, asignar FIFO y registrar inspecciones RMA. | Ninguna dentro de este alcance. |
| `operador` | Consultar/registrar backorders, crear envíos parciales y disparar asignación FIFO. | `403` (`ACCESO_DENEGADO_SOD`) al intentar registrar inspección RMA (`devuelto`). |
| `picker`, `consulta` | Solo lectura de backorders y envíos parciales. | `403` al intentar mutar. |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Cola FIFO de Backorders:** Registrar faltantes por línea, listar pendientes y ejecutar `asignarFifo(productCode, cantidadDisponible)` bloqueando filas con `SELECT ... FOR UPDATE` en orden `urgente > alta > normal`, `created_at ASC, id ASC`.
- **RF-02 · Envíos parciales (`Split Shipments`):** Crear un envío físico (`pedido_envios` + `pedido_envio_items`) sin exceder la cantidad pendiente de cada línea y actualizar `estado_linea` y `estado_ciclo`.
- **RF-03 · Inspección RMA (`administrador` exclusivo):** Registrar `cantidad_vendible`, `cantidad_cuarentena` y `cantidad_merma` con motivo obligatorio; si `cantidad_vendible > 0`, el Gateway reingresa ese stock en `inventory-service` vía Saga.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Orden FIFO):** Given dos backorders del mismo SKU, uno `normal` más antiguo y uno `urgente` más reciente, When ingresan unidades para asignar FIFO, Then se asigna primero al backorder `urgente`.
- **Escenario 2 (SoD RMA):** Given un usuario `operador`, When intenta `POST /api/v1/pedidos/:id/rma`, Then el Gateway responde `403` y audita `ACCESO_DENEGADO_SOD`.
- **Escenario 3 (Validación Split):** Given una línea con `5` unidades solicitadas, When se intenta crear un envío parcial por `6`, Then responde `400` (`ORDER_VALIDATION_ERROR`).
