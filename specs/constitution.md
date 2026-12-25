# Constitución Técnica de StockAgent Web

Este documento define los **principios arquitectónicos, de seguridad y de calidad no negociables** de **StockAgent Web**.
Todo `plan.md`, ADR e implementación debe validarse explícitamente contra esta constitución antes de escribir código. Cualquier excepción requiere un **ADR aprobado** en `specs/adrs/`.

---

## Principio I · Arquitectura de Microservicios y Aislamiento de Schemas Postgres

1. **Un schema por servicio, cero joins cross-schema:** Cada servicio es dueño exclusivo de su schema en PostgreSQL 17 (`iam`, `inventory`, `orders`, `chat`, `audit`) y accede con su rol dedicado (`svc_*`). Está prohibido crear claves foráneas o consultas `JOIN` entre schemas distintos.
2. **Concurrencia determinista y sagas:**
   - Dentro de un servicio: reemplazar `BEGIN IMMEDIATE` del escritorio por transacciones Postgres explícitas con `SELECT ... FOR UPDATE` en orden determinista para evitar deadlocks.
   - Entre servicios (`inventory` ↔ `orders`): usar patrón Saga con idempotencia por `tx_id` (`orders.transacciones_procesadas`) y cola persistente de compensaciones (`orders.tx_compensaciones_pendientes`).
3. **Migraciones versionadas:** Todo cambio de DDL debe registrarse en `db/migrations/NNNN_<nombre>.sql`, revisarse antes de aplicarse y cumplir las reglas de seguridad de Supabase (`security_invoker = true` en vistas, `SET search_path = ''` en funciones).
4. **Rendimiento y prevención de N+1:** Prohibido consultar catálogos o líneas de pedido en bucles N+1. Usar consultas batch (`ANY($1)`), pooling de conexiones y vistas de lectura.

---

## Principio II · Segregación de Funciones (IAM / SoD) y Seguridad por Defecto

1. **IAM propio y matriz de 8 roles:** Respetar estrictamente la segregación de funciones entre `master`, `administrador`, `logistica`, `operador`, `picker`, `despachador`, `cadete` y `consulta` (heredada de `Agentes/specs/constitution.md`):
   - `master`: IAM, auditoría forense y administración de sistema; nunca opera pedidos ni altera stock.
   - `administrador`: supervisión operativa, RMA y usuarios operativos; sin acceso a auditoría exclusiva `master` ni mutación de reparto.
   - `logistica`: único rol habilitado para asignar/reasignar/desasignar `Domicilio`/`Transporte` a `cadete`, editar/geocodificar direcciones y registrar demoras.
   - `despachador`: exclusivo entregas locales (`Centro de distribución`, `Comisionista`, `Mabel`, `Canje`); `403` en `Domicilio`/`Transporte`.
   - `cadete`: exclusivo reparto externo asignado a su cuenta, con geofencing auditado.
2. **Validación en servidor y defensa en profundidad:** La autorización SoD se valida siempre en el API Gateway (`requireExactRoles`) y en los servicios de dominio, nunca solo en el frontend React. Los schemas de servicio permanecen revocados para `public`, `anon` y `authenticated` en Supabase.
3. **Criptografía y perímetro:**
   - Contraseñas con `PBKDF2-HMAC-SHA256` (`600_000` iteraciones) y `crypto.timingSafeEqual`, longitud mínima de 10 caracteres, bloqueo tras 5 fallos / 15 minutos y tokens de sesión almacenados como hash SHA-256.
   - Cabeceras de seguridad HTTP (`helmet`), CORS estricto, límites anti-DoS en carga de archivos (25 MB) y validación anti-SSRF en webhooks.
   - Secretos gestionados por variables de entorno / Secret Manager; prohibido versionar `.env` o credenciales en código.

---

## Principio III · Modularidad Estricta, Anti-Monolito y Contratos Tipados

1. **Sin monolitos ni acoplamiento circular:** Cada paquete (`packages/*`), servicio (`services/*`) y módulo frontend (`apps/web/src/*`) mantiene responsabilidades acotadas (SRP) y grafo de dependencias acíclico.
2. **Separación por capas:** En backend Node/Express, separar rutas HTTP, middleware de validación/SoD, lógica de negocio/casos de uso y repositorios SQL (`pg`). En frontend React, separar clientes API, hooks/estado, tipos y componentes presentacionales.
3. **Excepciones tipadas:** Usar exclusivamente la jerarquía `StockAgentError` de `@stockagent/shared-types` (`code`, `statusCode`, `context`). Prohibido silenciar errores en backend o capa de datos.
4. **Refactorización obligatoria tras cada feature:** Al terminar las pruebas de una funcionalidad, revisar el código nuevo/modificado para extraer helpers cohesivos, eliminar duplicación y preservar contratos públicos.

---

## Principio IV · Aislamiento de Ambientes (Prod vs. QA) y Trazabilidad Forense

1. **Ambientes separados:** Las pruebas automatizadas deben ejecutarse contra Postgres efímero o mocks aislados, nunca contra la base de producción (`stockagent`).
2. **Auditoría inmutable (*append-only*):** Toda acción crítica de negocio, cambio IAM y denegación `403` SoD debe registrarse en `audit.logs_auditoria`, donde `svc_audit` no posee permisos de `UPDATE`, `DELETE` ni `TRUNCATE`.

---

## Principio V · Calidad Verificable y Paridad Web Responsive

1. **Puertas de verificación obligatorias:** Ningún cambio se cierra sin ejecutar y aprobar `typecheck`, `build` y `test` en todo el monorepo.
2. **Paridad y diseño responsive:** Toda funcionalidad migrada desde `Agentes` debe conservar su semántica de negocio y operar de forma fluida en escritorio, tablet y móvil en `@stockagent/web`, manteniendo compatibilidad `/api/v1/` para clientes externos.
