# Base de Datos y Migraciones (`db/`)

Este directorio contiene las migraciones SQL versionadas para **StockAgent Web** sobre **PostgreSQL 17 (Supabase)**.

> **IMPORTANTE:** Estas migraciones **no se han aplicado** al proyecto Supabase `stockagent` (`nyrdxjvvobgrjxigpkxy`). Deben revisarse y aprobarse explícitamente antes de ejecutarse.

## Arquitectura de Schemas por Servicio

Cada microservicio es dueño exclusivo de su schema y cuenta con un rol dedicado `NOLOGIN` (al que se le asigna `LOGIN` y contraseña fuera del repositorio):

| Servicio | Schema | Rol Postgres | Equivalente Escritorio |
| :--- | :--- | :--- | :--- |
| IAM / Auth | `iam` | `svc_iam` | `usuarios.sqlite3` (`AUTH_SCHEMA_VERSION = 5`) |
| Inventario y Catálogo | `inventory` | `svc_inventory` | `productos.sqlite3` (`PRODUCTS_SCHEMA_VERSION = 4`) |
| Pedidos, OMS, Reparto | `orders` | `svc_orders` | `pedidos.sqlite3` (`ORDERS_SCHEMA_VERSION = 14`, tablas operativas) |
| Chat Equipo y Bot | `chat` | `svc_chat` | `pedidos.sqlite3` (`mensajes_chat`, `mensajes_chat_leidos`, `chat_bot_eventos`) |
| Auditoría Forense | `audit` | `svc_audit` | `pedidos.sqlite3` (`logs_auditoria`) — *append-only* |

## Reglas de Diseño

1. **Cero joins y cero FKs entre schemas:** Las referencias entre dominios (por ejemplo `product_code` en `orders.pedido_items` o `username` en `orders.pedidos`) se almacenan como claves lógicas (`text`), no como `REFERENCES` cross-schema.
2. **Aislamiento en Supabase:** Todos los schemas de servicio están revocados para `public`, `anon` y `authenticated` para no quedar expuestos vía PostgREST.
3. **Concurrencia:** En reemplazo de `BEGIN IMMEDIATE` de SQLite, las operaciones críticas de reserva, descuento, asignación FIFO y transiciones OMS usan `SELECT ... FOR UPDATE` dentro de transacciones Postgres y bloqueos/idempotencia persistentes.
4. **Tests:** Las pruebas automatizadas deben ejecutarse contra un Postgres efímero (por ejemplo contenedor Docker local o rama de Supabase QA) y nunca contra producción.
