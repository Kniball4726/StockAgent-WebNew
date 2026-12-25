# Spec 035 · Despacho Local, Reparto a Cadetes y Geofencing Auditado

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`specs/constitution.md`](../../constitution.md), `Agentes/specs/features/028..030`

---

## 1. Objetivo y Alcance

Implementar en `@stockagent/orders-service`, `@stockagent/gateway` y `@stockagent/web` los flujos de **Despacho Local** (logísticas locales con escaneo de bultos) y **Reparto Externo** (asignación exclusiva por `logistica` a `cadete`, aceptación, reporte GPS y entrega con validación geofencing Haversine).

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `despachador` | Consultar y operar despacho local (`Centro de distribución`, `Comisionista`, `Mabel`, `Canje`) y escaneo de bultos. | `403` (`ACCESO_DESPACHO_DENEGADO`) en `Domicilio` / `Transporte`. |
| `logistica` | Asignar/reasignar/desasignar `Domicilio`/`Transporte` a cadetes y ver ubicaciones GPS en vivo. | Sin acceso a despacho local ni a mutar entregas de cadete. |
| `cadete` | Ver sus pedidos asignados, aceptar reparto, reportar GPS y confirmar entrega con geofencing. | Solo sobre pedidos asignados a su `username`. |
| `administrador` | Supervisión en solo lectura de despacho local, asignaciones de reparto y GPS. | `403` (`ACCESO_DENEGADO_SOD`) si intenta asignar/reasignar reparto. |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Despacho local y bultos:** Listar pedidos locales pendientes de despacho, registrar escaneo de bulto (`despacho_bultos_escaneados`) y confirmar despacho/entrega bloqueando logísticas externas (`Domicilio`/`Transporte`) para `despachador`.
- **RF-02 · Asignación exclusiva por `logistica`:** Permitir a `logistica` asignar, reasignar o desasignar pedidos `Domicilio`/`Transporte` en `orders.pedido_asignaciones_reparto`.
- **RF-03 · Ciclo del `cadete` y geofencing Haversine:** Calcular distancia GPS en servidor respecto a `orders.clientes (lat, lng)` con radio `200m` (configurable `50..1000m`). Si excede el radio, exigir `motivoExcepcion` obligatorio y registrar `ENTREGA_FUERA_DE_RADIO` en auditoría.
- **RF-04 · Ubicación GPS en vivo:** Permitir a `cadete` actualizar `orders.cadete_ubicaciones` y a `logistica`/`administrador` consultarlo.
- **RF-05 · Vistas web responsive:** `DispatchView.tsx` y `RepartoView.tsx` en `apps/web` filtradas por rol.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (SoD Despachador):** Given un pedido con logística `Domicilio`, When un `despachador` intenta despacharlo o escanear sus bultos, Then el sistema responde `403` (`ACCESO_DESPACHO_DENEGADO`) y audita el rechazo.
- **Escenario 2 (SoD Logística vs Administrador):** Given un `administrador`, When intenta `POST /api/v1/reparto/asignar`, Then el Gateway responde `403` (`ACCESO_DENEGADO_SOD`).
- **Escenario 3 (Geofencing fuera de radio):** Given un cliente con coordenadas y un cadete a > `200m`, When confirma entrega sin `motivoExcepcion`, Then responde `400` (`GEOFENCE_EXCEPTION_REQUIRED`); si incluye motivo, completa la entrega marcando `FUERA_DE_RADIO` y audita `ENTREGA_FUERA_DE_RADIO`.
