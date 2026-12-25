# Spec 031 · Inventario de Paridad Funcional Web y Migración a Microservicios/Postgres

- **Estado:** Approved (IAM propio, migraciones aplicadas en `stockagent` y stack React + TS / Node.js + Express confirmados el 2026-12-24)
- **Fecha:** 2026-12-24
- **Referencias:** `Agentes/specs/constitution.md`, `Agentes/specs/features/001..030`, `ADR-0001-sqlite-a-postgres.md`, `ADR-0002-iam-propio-y-rls.md`

---

## 1. Objetivo

Construir **StockAgent Web**, una aplicación web responsive y multiplataforma con arquitectura de microservicios sobre **Supabase (PostgreSQL 17)**, que conserve **todas las funciones** del sistema de escritorio (`Agentes`) sin modificar el repositorio de escritorio.

---

## 2. Inventario de Funciones y Matriz de Paridad (`001`–`030` + Core)

| Dominio / Feature | Origen en Escritorio | Servicio Web Destino | Estado Paridad / Notas |
| :--- | :--- | :--- | :--- |
| **IAM, 8 Roles SoD, Lockout, API Keys** | `src/auth/`, `AUTH_SCHEMA_VERSION=5` | `svc-iam` (`iam`) | Paridad completa; IAM propio en etapa 1 (`ADR-0002`). |
| **Catálogo, Multi-ubicación y Slotting** | `src/products/`, `src/warehouse_slotting.py` | `svc-inventory` (`inventory`) | Paridad completa; caché distribuida en lugar de lock en memoria. |
| **Lotes FEFO y Vencimientos** | `src/products/lots_fefo_repo.py` | `svc-inventory` (`inventory`) | Paridad completa con índices FEFO Postgres. |
| **Reservas Atómicas (`stock_disponible`)** | `src/products/reservations_repo.py` | `svc-inventory` (`inventory`) | `BEGIN IMMEDIATE` → `SELECT ... FOR UPDATE`. |
| **OMS: Máquina de Estados, Eventos y SLA** | `src/orders/state_machine.py`, `order_events_repo.py` (006) | `svc-orders` (`orders`) | Paridad completa + monitor SLA asíncrono. |
| **Split Shipments, Cancelación Parcial y Backorders FIFO** | `fulfillment_repo.py`, `backorder_repo.py`, `backorder_allocator.py` (007, 008, 011, 012) | `svc-orders` + `svc-inventory` | Saga idempotente + cola `tx_compensaciones_pendientes`. |
| **Inspección RMA (Vendible/Cuarentena/Merma)** | `src/orders/rma_repo.py` (008) | `svc-orders` + `svc-inventory` | Exclusivo `administrador` con motivo obligatorio. |
| **Despacho Local y Escaneo QR de Bultos** | `dispatch_repo.py`, `src/api/v1/despacho.py`, `escaner.py` | `svc-orders` (`orders`) | Paridad completa; exclusivo `despachador` en logísticas locales. |
| **Reparto Cadete, Logística y Geofencing** | `src/api/v1/reparto.py`, `delivery_geofence.py` (028, 029, 030) | `svc-orders` (`orders`) | Exclusivo `logistica` (asignar) y `cadete` (aceptar/entregar con GPS + excepción auditada). |
| **Mapa Interactivo de Clientes (OSM/OSRM)** | `src/api/v1/clientes_mapa.py`, `assets/` (025, 026) | `svc-orders` + Frontend Web | Paridad completa en web responsive (Leaflet + OSRM). |
| **Planes Mercado Envíos Full e Ingreso Fábrica** | `full_plan_repo.py`, `factory_plan_repo.py` (015, 017) | `svc-orders` + `svc-inventory` | Paridad completa con cierres parciales y totales. |
| **Parsers de Comprobantes (PDF, Excel, DOCX)** | `src/parsers/` (`safe_loader.py` anti-DoS) | `svc-ingestion` / `svc-orders` | Paridad completa; almacenamiento de archivos en Storage/bucket, nunca FS local efímero. |
| **Etiquetas QR (Térmicas y A4)** | `src/labels/` (010, 021) | `svc-documents` | Generación PDF descargable/imprimible desde navegador. |
| **Reportes, Cierres y 3 Canales** | `src/stock/reports*.py`, `closure_repo.py` | `svc-documents` + `svc-orders` | Generación PDF/XLS en servidor y descarga protegida (`?dt=` / header). |
| **ACL Documental SoD + Denegaciones 403** | `src/api/v1/documentos.py`, `documentos_acl.py` (002, 003) | `svc-documents` + `svc-audit` | Paridad completa en gateway/API. |
| **Auditoría Forense Exportable (Master)** | `audit_repo.py`, `audit_exporter.py` (001) | `svc-audit` (`audit`) | Tabla append-only; exportación CSV/JSON exclusiva `master`. |
| **Chat Equipo y Chatbot Interno SoD** | `chat_repo.py`, `src/chat/`, `chat_analytics_repo.py` (005) | `svc-chat` (`chat`) | Paridad completa con menciones `#PED-XXXX` y analítica. |
| **Ayuda Interactiva `?` y Manuales por Rol** | `src/ui/help/`, `Documentacion/` (004, 014) | Frontend Web + `svc-documents` | Inspector `?` y manuales PDF/HTML por rol. |
| **Detección de Anomalías, Webhooks y Alertas** | `anomaly_detector.py`, `webhook_manager.py`, `integrations/` (013, 016) | `svc-notifications` | Workers programados + validación anti-SSRF. |
| **Escáner PWA y App Flutter Móvil** | `assets/`, `stockagent_mobile/` (024, 027) | Frontend Web + API Gateway `/api/v1/` | Frontend web responsive unifica escritorio + PWA; mantiene compatibilidad `/api/v1/` para Flutter. |

---

## 3. Piezas Atadas al Escritorio y Estrategia Web

| Pieza en Escritorio | Limitación en Web / Cloud | Estrategia en StockAgent Web |
| :--- | :--- | :--- |
| **Sincronización con `Descuentos/Productos.xlsx`** (`src/inventory/excel_sync.py`, `template_sync.py`) | No existe disco local compartido ni Excel instalado en servidor Linux/cloud. | Importación/exportación explícita vía subida/descarga `.xlsx` en el navegador y API (`svc-inventory`), manteniendo el formato exacto de plantilla sin depender de `watchdog` de disco local. |
| **Cifrado Windows DPAPI** (`src/secretos.py` `enc:dpapi:`) | Exclusivo de Windows (`CryptProtectData`). | Usar variables de entorno / Secret Manager / KMS o Fernet con clave maestra externa para credenciales SMTP, Telegram y Mercado Libre OAuth. |
| **Bandeja del sistema Windows** (`src/tray/`, `pystray`) | No aplica en aplicaciones web. | Reemplazar por notificaciones en app (WebSocket/SSE), Web Push opcional y panel de estado del servidor en UI web. |
| **Auto-updater de ejecutable** (`StockAgent.spec`, git/exe) | No aplica al cliente web. | Despliegue continuo del frontend/servicios en servidor; los clientes reciben la nueva versión al recargar (PWA service worker). |
| **Impresión directa a impresora local Windows** | El servidor web no ve impresoras USB de la red del usuario. | Descarga/previsualización de PDF vectorial (térmico 100x150 mm o A4) para diálogo de impresión del navegador o agente de impresión local opcional. |

---

## 4. Requisitos Funcionales Clave (`RF-01`..`RF-08`)

- **RF-01 · Paridad de Roles y SoD:** Todo endpoint del Gateway y microservicios debe validar exactamente los 8 roles y reglas SoD de `specs/constitution.md` (`master`, `administrador`, `logistica`, `operador`, `picker`, `despachador`, `cadete`, `consulta`).
- **RF-02 · Aislamiento por Schema:** Ningún servicio consulta tablas de otro schema Postgres; la comunicación entre servicios ocurre vía API interna o eventos/sagas.
- **RF-03 · Atomicidad Transaccional:** Toda reserva, descuento de stock, asignación FIFO y transición OMS usa `SELECT ... FOR UPDATE` en Postgres e idempotencia por `tx_id`.
- **RF-04 · Trazabilidad Forense:** Toda operación crítica y todo rechazo `403` documental/SoD persiste en `audit.logs_auditoria` (append-only).
- **RF-05 · Interfaz Web Responsive:** El frontend web debe operar de forma fluida en escritorio, tablet y móvil (reemplazando Flet desktop y cubriendo el flujo PWA), manteniendo compatibilidad `/api/v1/` para `stockagent_mobile/`.
- **RF-06 · Seguridad Perimetral:** HTTPS obligatorio, Swagger deshabilitado en producción, límites anti-DoS en subida de archivos (25 MB, `defusedxml`), sanitización anti-XSS/fórmulas CSV y protección anti-SSRF en webhooks.
- **RF-07 · Aislamiento Prod vs. QA:** Entornos separados (base/rama QA y Postgres efímero en CI) sin mutar datos de producción.
- **RF-08 · Control de Migraciones:** Las migraciones en `db/migrations/` solo se aplican a `stockagent` con aprobación explícita del usuario (`0001`–`0006` aprobadas y aplicadas el 2026-12-24).

---

## 5. Stack Tecnológico Confirmado

- **Frontend:** React + TypeScript (Vite, diseño responsive multiplataforma).
- **Backend / API / Microservicios:** Node.js + Express + TypeScript (arquitectura modular por servicio, validación SoD en gateway y servicios, pool `pg` por schema).
- **Base de datos:** Supabase PostgreSQL 17 (`stockagent`, `nyrdxjvvobgrjxigpkxy`) con un schema por servicio (`iam`, `inventory`, `orders`, `chat`, `audit`).
