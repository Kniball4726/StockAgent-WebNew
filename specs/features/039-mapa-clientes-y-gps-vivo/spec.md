# Spec 039 · Mapa Interactivo de Clientes (OSM/Leaflet) y GPS en Vivo

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`specs/constitution.md`](../../constitution.md), `Agentes/specs/features/025`, `026`, `030`

---

## 1. Objetivo y Alcance

Incorporar el **Mapa Interactivo de Clientes** sobre OpenStreetMap/Leaflet en `@stockagent/web` con:
1. Punto fijo del depósito (**Pasteur 731**).
2. Marcadores de clientes geolocalizados con distancia Haversine desde el depósito y edición/geocodificación persistente en `orders.clientes`.
3. Visualización en vivo de cadetes activos (`orders.cadete_ubicaciones`) restringida por SoD a `logistica` y `administrador`.

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| `logistica`, `administrador` | Ver mapa de clientes, editar coordenadas/direcciones y visualizar GPS en vivo de cadetes. | `administrador` supervisa GPS sin mutar asignaciones de reparto. |
| `operador`, `consulta` | Ver mapa de clientes y editar coordenadas (`operador`). | No reciben ubicación GPS en vivo de cadetes; `consulta` es solo lectura (`403` al editar). |
| `master`, `picker`, `despachador`, `cadete`, `superadmin` | Sin acceso al mapa administrativo de clientes. | `403` (`ACCESO_DENEGADO_SOD`). |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Persistencia de geocodificación (`PATCH /api/v1/mapa/clientes/:id/geocode`):** Actualizar `direccion`, `lat`, `lng`, `direccion_normalizada`, `geocode_estado` y `geocoded_at` en `orders.clientes` dentro del `tenant_id`.
- **RF-02 · Endpoint consolidado `/api/v1/mapa/datos`:** Retornar punto del depósito, clientes del tenant y ubicaciones en vivo de cadetes únicamente para `logistica` y `administrador`.
- **RF-03 · Vista `ClientsMapView.tsx`:** Mapa Leaflet + OSM responsive con marcadores de depósito, clientes y cadetes, más formulario lateral para actualizar coordenadas de clientes pendientes.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (SoD GPS en vivo):** Given un usuario `operador` o `consulta`, When consulta `GET /api/v1/mapa/datos`, Then `ubicacionesCadetes` se retorna vacío (`[]`).
- **Escenario 2 (Validación de coordenadas):** Given coordenadas fuera de rango (`lat > 90` o `lng < -180`), When se intenta `PATCH /api/v1/mapa/clientes/:id/geocode`, Then responde `400` (`VALIDATION_ERROR`).
