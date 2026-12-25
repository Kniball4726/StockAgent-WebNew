# ADR-0001 · Migración de SQLite WAL a PostgreSQL 17 (Supabase) por Schemas de Servicio

- **Estado:** Aprobado (migraciones `0001`–`0006` aplicadas en Supabase `stockagent` el 2026-12-24)
- **Fecha:** 2026-12-24
- **Contexto:** StockAgent Web (proyecto nuevo en `StockAgent-Web`, referencia de lectura en `Agentes`).

## Contexto y Problema

El proyecto de escritorio (`Agentes`) persiste sus datos en tres bases SQLite locales en modo WAL (`usuarios.sqlite3` v5, `productos.sqlite3` v4, `pedidos.sqlite3` v14), con migraciones idempotentes mediante `PRAGMA user_version` (`src/core/sqlite_migrations.py`), bloqueo de escritura `BEGIN IMMEDIATE` y coordinación cross-DB en Python (`src/core/stock_order_tx.py`, `src/core/order_partial_tx.py`, `src/core/backorder_allocator.py`) con cola de compensaciones (`tx_compensaciones_pendientes`).

Para la versión web multiplataforma con arquitectura de microservicios sobre Supabase (`stockagent`, Postgres 17 en `us-east-1`), SQLite local impide el escalado horizontal, la concurrencia multi-instancia y la separación de servicios.

## Decisión

1. **Un schema Postgres por servicio, sin joins ni FKs cross-schema:**
   - `iam` (`svc_iam`) ← `usuarios.sqlite3`
   - `inventory` (`svc_inventory`) ← `productos.sqlite3`
   - `orders` (`svc_orders`) ← `pedidos.sqlite3` (pedidos, OMS, clientes, cierres, planes, backorders, RMA, reparto)
   - `chat` (`svc_chat`) ← `mensajes_chat`, `mensajes_chat_leidos`, `chat_bot_eventos`
   - `audit` (`svc_audit`) ← `logs_auditoria` (*append-only*, sin `UPDATE`/`DELETE` para `svc_audit`)
   - Las referencias entre dominios (`product_code`, `username`, `nota_pedido`) se almacenan como claves lógicas (`text`), nunca como `FOREIGN KEY` entre schemas.

2. **Reemplazo de `BEGIN IMMEDIATE` por concurrencia Postgres:**
   - Dentro de un mismo servicio: transacciones explícitas con `SELECT ... FOR UPDATE` sobre las filas afectadas (por ejemplo `inventory.products`, `inventory.stock_reservations`, `orders.pedido_backorders`, `orders.pedidos_bloqueos`) o nivel `SERIALIZABLE` donde aplique.
   - Entre servicios (`inventory` ↔ `orders`): patrón Saga con idempotencia (`orders.transacciones_procesadas` por `tx_id` UUID) y cola persistente de compensaciones (`orders.tx_compensaciones_pendientes`) / outbox, preservando la semántica de `stock_order_tx.py` y `backorder_allocator.py`.

3. **Migraciones versionadas:**
   - Reemplazar `PRAGMA user_version` por archivos SQL ordenados y versionados en `db/migrations/NNNN_<nombre>.sql` aplicados mediante runner transaccional con tabla de historial por proyecto.
   - Ninguna migración se ejecuta contra `stockagent` sin aprobación explícita del usuario.

4. **Mitigación de latencia (`us-east-1`) y N+1:**
   - Pooling de conexiones (PgBouncer en modo transacción / pooler de Supabase) con *prepared statements* compatibles.
   - Prohibido resolver catálogos o líneas de pedido en bucles N+1: usar consultas batch (`WHERE code = ANY($1)`), `jsonb_to_recordset` / `UNNEST` para inserciones y actualizaciones masivas, y vistas de lectura (`inventory.v_stock_disponible`, `inventory.v_analisis_reposicion`).

5. **Tipos y compatibilidad de datos:**
   - `COLLATE NOCASE` en `username`, `nota_pedido`, `clientes.nombre`, `cadete_username` → `extensions.citext`.
   - Enteros booleanos (`0/1`) → `boolean`.
   - Timestamps `TEXT` / epoch `REAL` → `timestamptz`.
   - Cadenas JSON (`items_sin_coincidencia`, `lotes_asignados`, `detalle_items`, `items_json`) → `jsonb`.

6. **Ambientes Prod vs. QA:**
   - Las pruebas automatizadas deben correr contra un Postgres efímero (contenedor local o rama QA de Supabase), nunca contra la base de producción.

## Consecuencias

- **Positivas:** Aislamiento real entre microservicios, escalado independiente, integridad referencial dentro de cada dominio y eliminación de bloqueos globales de archivo SQLite.
- **Negativas / Riesgos:** Mayor complejidad en operaciones cross-servicio (requieren sagas y compensación asíncrona) y sensibilidad a la latencia de red hacia `us-east-1`, lo que exige batching estricto en repositorios.
