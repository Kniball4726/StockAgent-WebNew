# Catálogo de Especificaciones de Features · StockAgent Web

Cada funcionalidad vive en `specs/features/NNN-<slug>/` y **debe mantenerse sincronizada** con la tabla de **Registro Progresivo de Specs** en [`AGENTS.md`](../../AGENTS.md).

## Índice de Features

| ID | Feature | Estado | Spec | Notas |
| :--- | :--- | :--- | :--- | :--- |
| `031` | Inventario de Paridad Funcional Web y Migración a Microservicios/Postgres | `Approved` | [spec.md](./031-paridad-web-y-migracion-postgres/spec.md) | Incluye [data-access-inventory.md](./031-paridad-web-y-migracion-postgres/data-access-inventory.md) |
| `032` | Endurecimiento de Seguridad Gateway/IAM y Auditoría Forense | `Implemented` | [spec.md](./032-seguridad-gateway-iam-auditoria/spec.md) | Secreto interno, rate limit, `change-password`, `svc-audit` |
| `033` | Servicio de Inventario, Reservas Atómicas y Vista Web de Stock | `Implemented` | [spec.md](./033-servicio-inventario-y-vista-stock/spec.md) | `services/inventory`, reservas `FOR UPDATE`, `StockView` |
| `034` | Servicio de Pedidos, Máquina de Estados OMS y Clientes | `Implemented` | [spec.md](./034-servicio-pedidos-oms-reparto/spec.md) | `services/orders`, máquina OMS, Saga inventario, `OrdersView` |
| `035` | Despacho Local, Reparto a Cadetes y Geofencing Auditado | `Implemented` | [spec.md](./035-despacho-local-reparto-geofencing/spec.md) | Despacho local, reparto `logistica`/`cadete`, geofencing Haversine |
| `036` | Arquitectura Multi-Tenant, Superadmin de Plataforma y RLS | `Implemented` | [spec.md](./036-multitenancy-superadmin-rls/spec.md) | `iam.tenants`, `superadmin`, `tenant_id` + RLS Postgres |
| `037` | Panel Web de Auditoría Forense, Gestión de Usuarios y Dashboard | `Implemented` | [spec.md](./037-panel-auditoria-usuarios-dashboard/spec.md) | `AuditView` CSV/JSON, `UsersView`, `DashboardView` |
| `038` | Servicio de Chat de Equipo y Chatbot Interno SoD | `Implemented` | [spec.md](./038-servicio-chat-y-chatbot-sod/spec.md) | `services/chat`, Chatbot SoD, `FloatingChat` |
| `039` | Mapa Interactivo de Clientes (OSM/Leaflet) y GPS en Vivo | `Implemented` | [spec.md](./039-mapa-clientes-y-gps-vivo/spec.md) | Leaflet/OSM, geocode clientes, GPS cadetes |
| `040` | Backorders FIFO, Envíos Parciales (Split Shipments) y Devoluciones RMA | `Implemented` | [spec.md](./040-backorders-fifo-split-shipments-rma/spec.md) | Cola FIFO, envíos parciales, inspección RMA |
| `041` | Arquitectura MVC en API Gateway y Contrato OpenAPI 3.0 | `Implemented` | [spec.md](./041-arquitectura-mvc-gateway-openapi/spec.md) | Controladores MVC, `apiView`, `/api/v1/openapi.json` |
| `042` | Lotes FEFO, Multi-Ubicación y Planes Full/Fábrica | `Implemented` | [spec.md](./042-lotes-fefo-ubicaciones-y-planes/spec.md) | `product_locations`, `stock_lots`, `planes_mercado_full`, `planes_ingreso_fabrica` |
| `043` | Endurecimiento Productivo y Despliegue Docker | `Implemented` | [spec.md](./043-endurecimiento-productivo-y-docker/spec.md) | Fail-fast `INTERNAL_SERVICE_SECRET`, TLS CA `shared-db`, Docker Compose |
| `044` | Monolito Modular en Un Solo Servidor Express | `Implemented` | [spec.md](./044-monolito-modular-unico-servidor/spec.md) | Un solo servidor Express (`3000`) con despacho in-process |
| `045` | Formas de Ingreso Configurables y Alta de Productos para Operario | `Implemented` | [spec.md](./045-operario-ingreso-egreso-remitos-y-productos/spec.md) | `inventory.formas_ingreso`, `POST /inventario/productos` |
| `046` | Selector Público de Empresas Activas (Multi-Tenant SaaS) | `Implemented` | [spec.md](./046-selector-publico-empresas/spec.md) | `GET /api/v1/tenants/public` para selector de login |
| `047` | Master Universal, Detección Automática de Empresa y Reglas SoD de Usuarios | `Implemented` | [spec.md](./047-master-universal-y-login-automatico/spec.md) | `0009_universal_master_and_global_username.sql` |
| `048` | Configuración de Integraciones por Empresa en PostgreSQL | `Implemented` | [spec.md](./048-integraciones-por-empresa/spec.md) | `0010_tenant_integrations.sql` |
