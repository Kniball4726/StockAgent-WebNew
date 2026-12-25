# Spec 044 · Monolito Modular en Un Solo Servidor Express

- **Estado:** `Implemented`
- **Servicios afectados:** `services/gateway`, `services/iam`, `services/inventory`, `services/orders`, `services/chat`, `services/audit`, `package.json`, `docker-compose.yml`

## 1. Propósito

Unificar la ejecución del backend en **un único servidor Express** (puerto `3000`, un solo proceso Node.js y un solo contenedor Docker), manteniendo intacta la arquitectura **MVC** del API Gateway, el aislamiento por **schema Postgres** (`iam`, `inventory`, `orders`, `chat`, `audit`) y la modularidad de repositorios.

## 2. Requisitos Funcionales

- **RF-01 (Módulos reutilizables sin efecto secundario):** Cada dominio (`iam`, `inventory`, `orders`, `chat`, `audit`) debe exportar su factory de aplicación/repositorios sin ejecutar `app.listen()` al ser importado.
- **RF-02 (Despacho in-process sin red):** El Gateway debe poder ejecutar peticiones internas contra los 5 módulos de dominio **en memoria** (`in-process`), sin abrir puertos `3001..3005` ni realizar llamadas TCP/HTTP locales.
- **RF-03 (Auditoría directa y `DATABASE_URL` unificada):** El servidor monolítico debe usar `AuditRepository` directamente para emitir/consultar auditoría y aceptar `DATABASE_URL` como fallback unificado para los 5 schemas (manteniendo compatibilidad con `DATABASE_URL_<SERVICIO>` si se definen).
- **RF-04 (Arranque y Docker unificados):** `npm run start` en la raíz y `docker-compose.yml` deben levantar un único servicio (`api`) en el puerto `3000`.

## 3. Criterios de Aceptación (Given / When / Then)

- **Given** un entorno con `DATABASE_URL` configurada **When** se ejecuta `npm run start` **Then** se inicia un único servidor Express en `PORT` (default `3000`) con los 5 módulos activos en memoria.
- **Given** una petición a `/api/v1/openapi.json` o `/api/v1/sistema/health` en modo monolito **When** se despacha contra el servidor unificado **Then** responde sin depender de puertos `3001..3005`.
