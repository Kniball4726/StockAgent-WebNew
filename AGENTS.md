---
description: Reglas de desarrollo Spec-Driven Development (SDD), contrato modular y registro progresivo de specs para StockAgent Web.
---

# StockAgent Web · Guía y Contrato para Agentes (SDD)

Este repositorio sigue **Spec-Driven Development (SDD)**. Antes de escribir código para cualquier funcionalidad nueva o cambio estructural, la especificación en `specs/` es la fuente de verdad.

---

## 1. Flujo SDD Obligatorio

Para cambios no triviales, seguir estrictamente las fases:

1. **Especificar (`sdd-specify`)** → Crear o actualizar `specs/features/NNN-<slug>/spec.md` (qué y por qué, roles SoD, requisitos `RF-XX`, criterios Given/When/Then). Resolver todos los `[NEEDS CLARIFICATION]` antes de avanzar.
2. **Planificar (`sdd-plan`)** → Validar contra [`specs/constitution.md`](specs/constitution.md) y crear `specs/features/NNN-<slug>/plan.md` (+ `contracts/` o ADR en `specs/adrs/` si aplica).
3. **Desglosar (`sdd-tasks`)** → Generar `specs/features/NNN-<slug>/tasks.md` con tareas atómicas trazadas a `RF-XX`, pruebas y refactorización.
4. **Implementar (`sdd-implement`)** → Ejecutar `tasks.md` en orden, escribiendo código modular y pruebas, realizando el **pase obligatorio de refactorización** tras pasar tests en verde, y actualizando `README.md` si cambia la arquitectura o comandos.
5. **Verificar (`sdd-verify`)** → Auditar conformidad 1:1 entre `spec.md`, código, pruebas, puertas de CI y `specs/constitution.md`; marcar la spec como `Implemented`, actualizar el **Registro Progresivo de Specs** en este archivo (`AGENTS.md`) y en [`specs/features/README.md`](specs/features/README.md), y registrar aprendizajes relevantes en [`MEMORY.md`](MEMORY.md).

> **Excepción para cambios triviales:** Typos o ajustes cosméticos aislados que no alteran contratos, esquemas Postgres ni permisos IAM/SoD pueden implementarse directamente, manteniendo obligatorias las pruebas y el typecheck.

---

## 2. Contrato de Ingeniería Modular, Pruebas y Refactorización

Todo desarrollo en este repositorio está sujeto al siguiente contrato no negociable:

1. **Arquitectura modular estricta (prohibido código monolítico):**
   - Aplicar Principio de Responsabilidad Única (SRP) y composición pura dentro de `src/`: separar `server/`, `connection/`, `routes/v1/`, `controllers/v1/`, `views/`, `middleware/`, `helpers/`, `docs/` y `modules/`.
   - Evitar archivos extensos o funciones monolíticas (extraer helpers puros cuando una unidad crezca).
   - Mantener aislamiento estricto entre módulos (`src/modules/{iam,inventory,orders,chat,audit}`): cero imports directos entre repositorios de distintos módulos y cero joins/FKs cross-schema en Postgres.
2. **Pruebas pertinentes obligatorias:**
   - Ninguna feature ni cambio de lógica se da por terminado sin pruebas unitarias/integración que cubran los casos felices, validaciones SoD (`403`), errores tipados y concurrencia/transacciones aplicables.
   - Ejecutar contra Postgres efímero o mocks aislados; **nunca** mutar la base de producción desde tests.
3. **Refactorización obligatoria post-verde:**
   - Una vez que las pruebas pasen en verde, ejecutar un **pase dedicado de refactorización** sobre todo el código nuevo o modificado para eliminar duplicación, reducir anidamiento y verificar límites modulares.
   - Tras refactorizar, volver a ejecutar **todas** las puertas de verificación (`typecheck`, `build` y `test`) antes de cerrar la tarea.

---

## 3. Puertas de Calidad y Verificación (CI)

Antes de dar por finalizada cualquier implementación, ejecutar en la raíz del proyecto:

```powershell
npm run typecheck
npm run build
npm run test
```

---

## 4. Registro Progresivo de Specs (`specs/features/`)

> **Regla obligatoria:** Toda especificación nueva o cambio de estado (`Draft` → `Approved` → `Planned` → `In Progress` → `Implemented`) **debe reflejarse en esta tabla** y en [`specs/features/README.md`](specs/features/README.md) de manera progresiva.

| ID | Feature | Estado | Documento |
| :--- | :--- | :--- | :--- |
| `031` | Inventario de Paridad Funcional Web y Migración a Microservicios/Postgres | `Approved` | [spec.md](specs/features/031-paridad-web-y-migracion-postgres/spec.md) |
| `032` | Endurecimiento de Seguridad Gateway/IAM y Auditoría Forense | `Implemented` | [spec.md](specs/features/032-seguridad-gateway-iam-auditoria/spec.md) |
| `033` | Servicio de Inventario, Reservas Atómicas y Vista Web de Stock | `Implemented` | [spec.md](specs/features/033-servicio-inventario-y-vista-stock/spec.md) |
| `034` | Servicio de Pedidos, Máquina de Estados OMS y Clientes | `Implemented` | [spec.md](specs/features/034-servicio-pedidos-oms-reparto/spec.md) |
| `035` | Despacho Local, Reparto a Cadetes y Geofencing Auditado | `Implemented` | [spec.md](specs/features/035-despacho-local-reparto-geofencing/spec.md) |
| `036` | Arquitectura Multi-Tenant, Superadmin de Plataforma y RLS | `Implemented` | [spec.md](specs/features/036-multitenancy-superadmin-rls/spec.md) |
| `037` | Panel Web de Auditoría Forense, Gestión de Usuarios y Dashboard | `Implemented` | [spec.md](specs/features/037-panel-auditoria-usuarios-dashboard/spec.md) |
| `038` | Servicio de Chat de Equipo y Chatbot Interno SoD | `Implemented` | [spec.md](specs/features/038-servicio-chat-y-chatbot-sod/spec.md) |
| `039` | Mapa Interactivo de Clientes (OSM/Leaflet) y GPS en Vivo | `Implemented` | [spec.md](specs/features/039-mapa-clientes-y-gps-vivo/spec.md) |
| `040` | Backorders FIFO, Envíos Parciales (Split Shipments) y Devoluciones RMA | `Implemented` | [spec.md](specs/features/040-backorders-fifo-split-shipments-rma/spec.md) |
| `041` | Arquitectura MVC en API Gateway y Contrato OpenAPI 3.0 | `Implemented` | [spec.md](specs/features/041-arquitectura-mvc-gateway-openapi/spec.md) |
| `042` | Lotes FEFO, Multi-Ubicación y Planes Full/Fábrica | `Implemented` | [spec.md](specs/features/042-lotes-fefo-ubicaciones-y-planes/spec.md) |
| `043` | Endurecimiento Productivo y Despliegue Docker | `Implemented` | [spec.md](specs/features/043-endurecimiento-productivo-y-docker/spec.md) |
| `044` | Monolito Modular en Un Solo Servidor Express | `Implemented` | [spec.md](specs/features/044-monolito-modular-unico-servidor/spec.md) |
| `045` | Formas de Ingreso Configurables y Alta de Productos para Operario | `Implemented` | [spec.md](specs/features/045-operario-ingreso-egreso-remitos-y-productos/spec.md) |
| `046` | Selector Público de Empresas Activas (Multi-Tenant SaaS) | `Implemented` | [spec.md](specs/features/046-selector-publico-empresas/spec.md) |
| `047` | Master Universal, Detección Automática de Empresa y Reglas SoD de Usuarios | `Implemented` | [spec.md](specs/features/047-master-universal-y-login-automatico/spec.md) |
| `048` | Configuración de Integraciones por Empresa en PostgreSQL | `Implemented` | [spec.md](specs/features/048-integraciones-por-empresa/spec.md) |

---

## 5. Referencias Rápidas

- Constitución técnica: [`specs/constitution.md`](specs/constitution.md)
- Guía SDD: [`specs/README.md`](specs/README.md)
- Catálogo de ADRs: [`specs/adrs/README.md`](specs/adrs/README.md)
- Plantillas SDD: [`specs/templates/`](specs/templates/)
- Migraciones SQL: [`db/README.md`](db/README.md)

---

## 6. Memoria Viva del Proyecto

Mantener [`MEMORY.md`](MEMORY.md) conciso (`< 150` líneas, sin secretos ni duplicación de `specs/constitution.md`). Leerlo al inicio y actualizarlo cuando surjan trampas reales del código, aprendizajes técnicos o cambios de estado relevantes entre sesiones.

@[Memoria del Proyecto](MEMORY.md)
