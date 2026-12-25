# Spec 034 · Servicio de Pedidos, Máquina de Estados OMS y Clientes

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`specs/constitution.md`](../../constitution.md), [`ADR-0001`](../../adrs/ADR-0001-sqlite-a-postgres.md), `Agentes/src/orders/state_machine.py`, `Agentes/src/core/stock_order_tx.py`

---

## 1. Objetivo y Alcance

Implementar el microservicio `@stockagent/orders-service` (schema `orders`), las rutas `/api/v1/pedidos/*` en `@stockagent/gateway` (incluyendo Saga de reserva/compensación con `@stockagent/inventory-service`) y la vista responsive **Pedidos y OMS** en `@stockagent/web`.

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `administrador`, `operador` | Listar pedidos/clientes, crear clientes, crear pedidos y avanzar estados OMS. | Solo `administrador` puede registrar `devuelto` (RMA) o retroceder estado. |
| `picker`, `despachador`, `logistica`, `consulta` | Consultar pedidos (`GET /api/v1/pedidos`). | `consulta` y `picker` reciben `403` al intentar crear pedidos/clientes o cambiar estado OMS. |
| `master`, `cadete` | Sin acceso operativo al panel general de pedidos. | `403` (`ACCESO_DENEGADO_SOD`). |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Máquina de estados OMS:** Validar transiciones entre `reservado`, `en_backorder`, `armado`, `parcialmente_despachado`, `despachado`, `entregado`, `anulado` y `devuelto` con reglas SoD y motivo obligatorio para `devuelto`.
- **RF-02 · Creación idempotente de pedidos:** Soportar `tx_id` en `orders.transacciones_procesadas`, inserción batch de `orders.pedido_items` y registro inicial en `orders.pedido_eventos` dentro de una transacción Postgres.
- **RF-03 · Saga Gateway `orders ↔ inventory`:** Al crear un pedido con reserva, reservar primero en `inventory-service`; si falla `orders-service`, compensar liberando la reserva en `inventory-service`.
- **RF-04 · Gestión básica de clientes:** Listar y crear clientes (`orders.clientes`) respetando unicidad case-insensitive (`citext`).
- **RF-05 · Vista web responsive:** Mostrar pedidos, filtros por texto/estado y detalle/transición OMS en `apps/web`.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Transición OMS inválida):** Given un pedido en estado `despachado`, When un `operador` intenta pasarlo a `anulado` o `devuelto`, Then el sistema rechaza la operación con `400` (`ORDER_VALIDATION_ERROR`).
- **Escenario 2 (Compensación Saga):** Given una reserva exitosa en `inventory-service`, When falla la creación del pedido en `orders-service`, Then el Gateway libera la reserva en `inventory-service` antes de propagar el error.
- **Escenario 3 (SoD):** Given un usuario `consulta`, When intenta `POST /api/v1/pedidos`, Then el Gateway responde `403` y audita `ACCESO_DENEGADO_SOD`.
