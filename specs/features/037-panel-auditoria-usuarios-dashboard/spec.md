# Spec 037 · Panel Web de Auditoría Forense, Gestión de Usuarios y Dashboard

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`specs/constitution.md`](../../constitution.md), `Agentes/src/orders/audit_formatters.py`, `Agentes/specs/features/001`

---

## 1. Objetivo y Alcance

Completar las vistas administrativas de **StockAgent Web**:
1. **Auditoría Forense (`AuditView.tsx`)** para `master`, con filtros y exportación CSV (sanitización anti-fórmulas Excel + UTF-8 BOM) / JSON.
2. **Gestión de Usuarios (`UsersView.tsx`)** para `master` y `administrador`, incluyendo activación/desactivación con protección SoD de cuentas `master`.
3. **Dashboard (`DashboardView.tsx`)** con tarjetas de estado y accesos rápidos según rol.

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `master` | Ver auditoría forense (`AuditView`), exportar CSV/JSON, crear y activar/desactivar cualquier usuario de su empresa. | No puede desactivar su propia cuenta. |
| `administrador` | Ver/crear usuarios operativos y activar/desactivar usuarios no-`master`. | `403` si intenta crear o modificar cuentas `master`; sin acceso a `AuditView`. |
| Resto de roles | Acceso a `DashboardView` con tarjetas acordes a su rol. | `403` en `/api/v1/auth/users` y `/api/v1/auditoria`. |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Cambio de estado de usuario (`PATCH /api/v1/auth/users/:id/status`):** Permitir activar/desactivar usuarios dentro del mismo `tenant_id`, bloqueando con `403` si un `administrador` intenta modificar un `master` o si alguien intenta desactivarse a sí mismo.
- **RF-02 · Sanitización CSV anti-fórmulas:** Prefijar con `'` cualquier celda CSV que comience con `=`, `+`, `-`, `@`, `\t` o `\r`, y anteponer BOM UTF-8 (`\uFEFF`) al descargar desde `AuditView`.
- **RF-03 · Vistas `AuditView`, `UsersView` y `DashboardView`:** Integrar las tres vistas en `AppShell.tsx` con diseño responsive.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Protección `master`):** Given un `administrador`, When intenta `PATCH /api/v1/auth/users/:id/status` sobre un usuario `master`, Then `iam-service` responde `403` (`FORBIDDEN_SOD`).
- **Escenario 2 (Auto-desactivación):** Given un `master` autenticado, When intenta desactivar su propio `userId`, Then responde `400` (`VALIDATION_ERROR`).
- **Escenario 3 (Anti-fórmulas CSV):** Given un detalle de auditoría `=CMD|' /C calc'!A0`, When se exporta a CSV, Then la celda se serializa escapada con prefijo `'`.
