# Inventario de Acceso a Datos y Transacciones (Escritorio → PostgreSQL 17)

- **Fecha:** 2026-12-24
- **Fuente de verdad leída:** `Agentes/src/` (`auth/schema.py`, `auth/lockout_repo.py`, `auth/api_tokens_repo.py`, `products/schema.py`, `products/catalog_read_repo.py`, `products/reservations_repo.py`, `orders/schema.py`, `orders/concurrency_repo.py`, `orders/backorder_repo.py`, `orders/fulfillment_repo.py`, `orders/audit_repo.py`, `orders/chat_repo.py`, `orders/state_machine.py`, `core/sqlite_utils.py`, `core/stock_order_tx.py`, `core/order_partial_tx.py`, `core/backorder_allocator.py`).

---

## 1. Bases SQLite Originales y Destino Postgres

| Base SQLite Escritorio | Versión `PRAGMA user_version` | Schema(s) Postgres Destino | Rol de Servicio |
| :--- | :--- | :--- | :--- |
| `usuarios.sqlite3` | `AUTH_SCHEMA_VERSION = 5` | `iam` | `svc_iam` |
| `productos.sqlite3` | `PRODUCTS_SCHEMA_VERSION = 4` | `inventory` | `svc_inventory` |
| `pedidos.sqlite3` | `ORDERS_SCHEMA_VERSION = 14` | `orders`, `chat`, `audit` | `svc_orders`, `svc_chat`, `svc_audit` |

---

## 2. Inventario por Dominio, Consultas Críticas y Concurrencia

### 2.1 `iam` (`src/auth/` → `0002_iam.sql`)
- **Tablas:** `users`, `login_attempts`, `api_sessions`, `api_keys`.
- **Patrón transaccional observado:**
  - `LockoutRepository.registrar_fallo` (`src/auth/lockout_repo.py`): usa `BEGIN IMMEDIATE` + `INSERT ... ON CONFLICT(username) DO UPDATE` sobre `login_attempts` para evitar condiciones de carrera en conteo de 5 intentos / 15 minutos.
  - **En Postgres:** `SELECT failed_count, first_failed_at FROM iam.login_attempts WHERE username = $1 FOR UPDATE` seguido de `INSERT ... ON CONFLICT (username) DO UPDATE`.
- **Sesiones y API keys (`src/auth/api_tokens_repo.py`):**
  - `api_sessions` usa `token_hash` (SHA-256), `last_active` y purga periódica de expiradas. En Postgres: índice en `last_active` y `DELETE WHERE last_active < now() - interval ...`.

### 2.2 `inventory` (`src/products/` → `0003_inventory.sql`)
- **Tablas y vistas:** `products`, `product_catalog_rows`, `product_catalog_metadata`, `stock_movements`, `despachos`, `despacho_detalles`, `admin_notifications`, `inventario_fisico`, `inventario_fisico_detalles`, `product_locations`, `stock_lots`, `stock_reservations`, vistas `v_analisis_reposicion` y `v_stock_disponible`, trigger `trg_auditoria_stock`.
- **Patrón transaccional observado:**
  - `StockReservationsRepository.reservar_stock`, `consolidar_reserva`, `liberar_reserva` (`src/products/reservations_repo.py`): usan `BEGIN IMMEDIATE` para leer `products.stock`, sumar `stock_reservations` activas de otros pedidos, planificar/consumir `stock_lots` en orden FEFO (`idx_stock_lots_fefo`), descontar `product_locations` y hacer upsert en `stock_reservations` (`ON CONFLICT(referencia_tipo, referencia_id, product_code)`).
  - **En Postgres:** dentro de una transacción (`BEGIN`), bloquear en orden determinista por `code` (`SELECT code, stock, ubicacion FROM inventory.products WHERE code = ANY($1) ORDER BY code FOR UPDATE`) para evitar deadlocks entre peticiones concurrentes; calcular disponible y bloquear lotes FEFO con `FOR UPDATE`.
  - **Trigger `trg_auditoria_stock`:** En Postgres usa `AFTER UPDATE OF stock ON inventory.products FOR EACH ROW WHEN (NEW.stock IS DISTINCT FROM OLD.stock)`. Como el trigger inserta en `stock_movements` con `usuario='sistema'`, el servicio puede actualizar la última fila o pasar el contexto vía `SET LOCAL app.current_user`.
- **Prevención de N+1:**
  - `CatalogReadRepository.load_catalog_fast` carga metadatos y el catálogo completo con `JOIN` ordenado en una sola lectura. En Postgres se mantiene la consulta única y se usa `WHERE code = ANY($1)` para batching.

### 2.3 `orders` (`src/orders/` → `0004_orders.sql`)
- **Tablas:** `clientes`, `pedidos`, `pedido_items`, `cierres_jornada`, `cierres_mercado`, `planes_mercado_full`, `plan_mercado_full_items`, `cierres_parciales_full`, `planes_ingreso_fabrica`, `plan_ingreso_fabrica_items`, `cierres_parciales_fabrica`, `pedidos_bloqueos`, `transacciones_procesadas`, `despacho_bultos_escaneados`, `pedido_eventos`, `tx_compensaciones_pendientes`, `pedido_envios`, `pedido_envio_items`, `despacho_envio_bultos_escaneados`, `pedido_backorders`, `pedido_devoluciones_rma`, `pedido_asignaciones_reparto`, `cadete_ubicaciones`.
- **Patrones transaccionales observados:**
  - `ConcurrencyRepository.adquirir_bloqueo_pedido` y `registrar_transaccion_idempotente` (`src/orders/concurrency_repo.py`): usan `BEGIN IMMEDIATE` para limpiar TTL expirados y hacer upsert atómico en `pedidos_bloqueos` o `INSERT` en `transacciones_procesadas` (TTL 7 días).
    - **En Postgres:** `INSERT ... ON CONFLICT (tx_id) DO NOTHING RETURNING tx_id` (sin necesidad de capturar `IntegrityError`) y `SELECT ... FOR UPDATE` / `ON CONFLICT (pedido_id) DO UPDATE` para soft-locks.
  - `BackorderRepository.registrar_backorder` y `aplicar_asignacion_fifo_backorders` (`src/orders/backorder_repo.py`): usan `BEGIN IMMEDIATE` ordenando por prioridad (`urgente > alta > normal`), `created_at ASC, id ASC`.
    - **En Postgres:** `SELECT ... FROM orders.pedido_backorders WHERE product_code = $1 AND estado IN ('pendiente', 'parcialmente_asignado') ORDER BY ... FOR UPDATE SKIP LOCKED` o `FOR UPDATE`.
  - `FulfillmentRepository` (`src/orders/fulfillment_repo.py`): lee `pedido_envios` y carga `pedido_envio_items` en batch con `IN (...)` (evita N+1).
  - `state_machine.py`: transiciones OMS (`reservado`, `en_backorder`, `armado`, `parcialmente_despachado`, `despachado`, `entregado`, `anulado`, `devuelto`) con validación de rol (`administrador` exclusivo para `devuelto` y retrocesos).

### 2.4 `chat` y `audit` (`0005_chat.sql`, `0006_audit.sql`)
- **`chat`:** `mensajes_chat`, `mensajes_chat_leidos` (lectura por usuario sin pisar a terceros) y `chat_bot_eventos`.
- **`audit`:** `logs_auditoria` (*append-only*: `svc_audit` solo tiene `SELECT` e `INSERT`, sin `UPDATE` ni `DELETE` ni `TRUNCATE`).

---

## 3. Orquestadores Cross-DB → Sagas entre Servicios

En el escritorio, `src/core/` coordina transacciones entre `productos.sqlite3` y `pedidos.sqlite3`:

| Orquestador Escritorio | Flujo en Escritorio | Diseño en Microservicios Web |
| :--- | :--- | :--- |
| `stock_order_tx.py` (`ejecutar_descuento_y_registro_atomico`, `ejecutar_reserva_y_registro_atomico`) | 1) Idempotencia `tx_id` en `orders`; 2) Reserva/descuento en `products`; 3) `registrar_pedido` en `orders`; 4) Si falla, compensa reingresando/liberando stock o encola en `tx_compensaciones_pendientes`. | Saga orquestada por `svc-orders` (o gateway/orchestrator): registra `tx_id` en `orders.transacciones_procesadas`, solicita reserva/descuento a `svc-inventory` con el mismo `tx_id`, persiste el pedido; ante fallo compensa vía `svc-inventory` y, si falla la compensación, persiste en `orders.tx_compensaciones_pendientes` para reintento worker. |
| `order_partial_tx.py` (`ejecutar_armado_parcial_y_backorder_atomico`) | Consulta `stock_disponible`, descuenta lo disponible, crea pedido + Envío #1 + cola de `pedido_backorders`. | Saga con lectura batch de `svc-inventory`, descuento atómico de lo disponible y creación local en `svc-orders` de pedido, envío parcial y backorders. |
| `backorder_allocator.py` (`asignar_backorders_fifo_por_ingreso`) | Al ingresar mercadería, asigna FIFO en `orders` y crea reservas `referencia_tipo='pedido'` en `products`; si falla reserva, encola `RESERVA_FIFO_BACKORDER`. | Evento de ingreso de `svc-inventory` → `svc-orders` asigna FIFO y solicita reserva a `svc-inventory`; fallo encola `RESERVA_FIFO_BACKORDER` en `tx_compensaciones_pendientes`. |
