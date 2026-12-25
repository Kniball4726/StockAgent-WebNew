# Spec 032 · Endurecimiento de Seguridad Gateway/IAM y Auditoría Forense

- **Estado:** `Implemented`
- **Fecha:** 2026-12-24
- **Referencias:** [`specs/constitution.md`](../../constitution.md), [`ADR-0002`](../../adrs/ADR-0002-iam-propio-y-rls.md), `Agentes/specs/features/001`, `003`, `027`

---

## 1. Objetivo y Alcance

Endurecer la capa de autenticación, comunicación interna entre microservicios y trazabilidad forense de **StockAgent Web**, asegurando que:
1. Los microservicios internos (`iam`, `audit`) rechacen peticiones directas sin secreto interno compartido.
2. El endpoint de login esté protegido contra fuerza bruta por IP mediante rate limiting de ventana deslizante.
3. Los usuarios con `mustChangePassword = true` deban actualizar su contraseña antes de acceder a la aplicación.
4. Todo evento de autenticación (`LOGIN_OK`, `LOGIN_FALLIDO`, `LOGIN_BLOQUEADO`, `PASSWORD_CAMBIADA`) y toda denegación SoD (`403` `ACCESO_DENEGADO_SOD`) queden registrados en `audit.logs_auditoria` (*append-only*) y consultables exclusivamente por `master`.

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `master` | Consultar `GET /api/v1/auditoria` y gestionar su propia clave. | Único rol autorizado para leer la bitácora forense (`403` al resto). |
| Todos (`8 roles`) | Iniciar sesión y cambiar su propia contraseña (`POST /api/v1/auth/change-password`). | No pueden cambiar claves de terceros desde este endpoint. |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Secreto interno entre Gateway y servicios:** Las rutas internas de `iam-service` y `audit-service` deben validar `X-Internal-Token` en tiempo constante (`crypto.timingSafeEqual`) cuando `INTERNAL_SERVICE_SECRET` esté configurado (obligatorio en producción).
- **RF-02 · Rate Limiting por IP en Login:** `POST /api/v1/auth/login` debe aplicar un limitador de ventana deslizante por IP y responder `429 RATE_LIMIT_EXCEEDED` con cabecera `Retry-After` al superar el umbral.
- **RF-03 · Cambio obligatorio de contraseña:** `POST /api/v1/auth/change-password` debe verificar la contraseña actual, exigir la política mínima (>= 10 caracteres, distinta a la actual), actualizar `iam.users.password_hash` y limpiar `must_change_password = false`. En `apps/web`, si `user.mustChangePassword === true`, bloquear el shell operativo hasta completar el cambio.
- **RF-04 · Servicio `audit` append-only:** Crear `services/audit` conectado al schema `audit` para insertar eventos (`POST /events` interno) y consultarlos (`GET /events` interno, expuesto como `GET /api/v1/auditoria` solo para `master`).
- **RF-05 · Trazabilidad automática en Gateway:** Registrar `LOGIN_OK`, `LOGIN_FALLIDO`, `LOGIN_BLOQUEADO`, `PASSWORD_CAMBIADA` y `ACCESO_DENEGADO_SOD` (`403`) en `audit.logs_auditoria` con `usuario`, `rol` e `ip_origen`.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Secreto interno):** Given `INTERNAL_SERVICE_SECRET` configurado en `iam-service` o `audit-service`, When llega un request sin `X-Internal-Token` válido, Then responde `401` (`INTERNAL_AUTH_REQUIRED`).
- **Escenario 2 (Rate limit):** Given un cliente que supera el límite de intentos por IP en `/api/v1/auth/login`, When realiza un nuevo intento dentro de la ventana, Then el Gateway responde `429` sin consultar la base de datos.
- **Escenario 3 (Cambio de clave obligatorio):** Given un usuario con `mustChangePassword = true`, When inicia sesión en `apps/web`, Then ve exclusivamente el formulario de cambio de contraseña hasta actualizarla.
- **Escenario 4 (Auditoría SoD):** Given un usuario con rol `administrador` o `operador`, When solicita `GET /api/v1/auditoria`, Then el Gateway responde `403` y registra `ACCESO_DENEGADO_SOD` en `audit.logs_auditoria`.
