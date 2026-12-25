# Spec 033 · Servicio de Inventario, Reservas Atómicas y Vista Web de Stock

- **Estado:** `Implemented`
- **Fecha:** 2026-12-24
- **Referencias:** [`specs/constitution.md`](../../constitution.md), [`ADR-0001`](../../adrs/ADR-0001-sqlite-a-postgres.md), `Agentes/src/products/`

---

## 1. Objetivo y Alcance

Implementar el microservicio `@stockagent/inventory-service` (schema `inventory`), su exposición segura en `@stockagent/gateway` (`/api/v1/productos`, `/api/v1/inventario`) y la vista responsive de **Stock e Inventario** en `@stockagent/web` para consultar los productos migrados, operar ajustes con trazabilidad y gestionar reservas atómicas (`FOR UPDATE`).

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `administrador`, `operador` | Consultar catálogo, movimientos, realizar ajustes de stock y reservar/liberar stock. | Ninguna dentro de inventario. |
| `picker`, `consulta` | Consultar catálogo y movimientos (solo lectura). | `403` (`ACCESO_DENEGADO_SOD`) al intentar ajustar o reservar stock. |
| `master`, `logistica`, `despachador`, `cadete` | Sin acceso operativo al módulo de inventario. | `403` (`ACCESO_DENEGADO_SOD`). |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Consulta paginada de catálogo y disponible neto:** Listar productos desde `inventory.products` + `inventory.v_stock_disponible` filtrando por texto (SKU, nombre o código de barras) y estado, con paginación SQL (`LIMIT`/`OFFSET`).
- **RF-02 · Detalle de producto con ubicaciones y lotes:** Retornar producto, `product_locations` y `stock_lots` en consultas acotadas sin N+1.
- **RF-03 · Ajuste atómico de stock (`FOR UPDATE`):** Bloquear la fila en `inventory.products` con `SELECT ... FOR UPDATE`, impedir stock negativo y enriquecer `usuario`/`detalle` en `inventory.stock_movements`.
- **RF-04 · Reservas atómicas ordenadas:** Bloquear múltiples SKUs en orden alfabético (`ORDER BY code FOR UPDATE`) para evitar deadlocks, validar `stock_disponible` e insertar/actualizar `inventory.stock_reservations`.
- **RF-05 · Auditoría y SoD en Gateway:** Exigir roles permitidos en rutas de lectura y escritura, auditando `AJUSTE_STOCK`, `RESERVA_STOCK` y `ACCESO_DENEGADO_SOD`.
- **RF-06 · Vista web responsive:** Mostrar tabla en escritorio y tarjetas en móvil en `apps/web` con búsqueda y ajuste rápido para roles habilitados.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Stock disponible neto):** Given un SKU con `stock = 10` y reserva activa de `3`, When se consulta el catálogo, Then muestra `stockFisico = 10`, `stockReservado = 3` y `stockDisponible = 7`.
- **Escenario 2 (Bloqueo negativo):** Given un SKU con `stock = 2`, When se intenta ajustar `-5`, Then responde `409` (`INSUFFICIENT_STOCK`) sin modificar el saldo.
- **Escenario 3 (SoD lectura vs escritura):** Given un usuario `consulta` o `picker`, When envía `POST /api/v1/inventario/ajustes`, Then el Gateway responde `403` y audita `ACCESO_DENEGADO_SOD`.
