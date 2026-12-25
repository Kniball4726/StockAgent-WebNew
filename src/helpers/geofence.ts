import { ValidationError } from "./errors.js";
import { LOGISTICAS_CADETE, LOGISTICAS_LOCAL_DESPACHADOR } from "./roles.js";

export const DEFAULT_GEOFENCE_RADIUS_METERS = 200;
const EARTH_RADIUS_METERS = 6_371_000;

export function isCadeteLogistica(logistica: string): boolean {
  return (LOGISTICAS_CADETE as readonly string[]).includes(logistica.trim());
}

export function isLocalDespachadorLogistica(logistica: string): boolean {
  return (LOGISTICAS_LOCAL_DESPACHADOR as readonly string[]).includes(logistica.trim());
}

export function clampGeofenceRadius(radiusMeters = DEFAULT_GEOFENCE_RADIUS_METERS): number {
  const r = Math.trunc(Number(radiusMeters));
  if (!Number.isFinite(r)) return DEFAULT_GEOFENCE_RADIUS_METERS;
  return Math.min(1000, Math.max(50, r));
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_METERS * c;
}

export type GeofenceEstado =
  | "DENTRO_DE_RADIO"
  | "FUERA_DE_RADIO"
  | "SIN_GEOCODE"
  | "SIN_GPS_CON_MOTIVO";

export interface GeofenceResult {
  estado: GeofenceEstado;
  distanciaMetros: number | null;
  requiresAuditWarning: boolean;
}

export function evaluateGeofence(input: {
  clientLat: number | null;
  clientLng: number | null;
  deliveryLat: number | null;
  deliveryLng: number | null;
  radiusMeters?: number;
  motivoExcepcion?: string;
}): GeofenceResult {
  const motivo = (input.motivoExcepcion ?? "").trim();

  if (input.clientLat === null || input.clientLng === null) {
    return { estado: "SIN_GEOCODE", distanciaMetros: null, requiresAuditWarning: false };
  }

  if (input.deliveryLat === null || input.deliveryLng === null) {
    if (!motivo) {
      throw new ValidationError(
        "Se requiere ubicación GPS o un motivo de excepción para confirmar la entrega.",
        "GEOFENCE_EXCEPTION_REQUIRED"
      );
    }
    return { estado: "SIN_GPS_CON_MOTIVO", distanciaMetros: null, requiresAuditWarning: true };
  }

  const distanciaMetros = Math.round(
    haversineDistanceMeters(
      input.clientLat,
      input.clientLng,
      input.deliveryLat,
      input.deliveryLng
    )
  );
  const radius = clampGeofenceRadius(input.radiusMeters);

  if (distanciaMetros <= radius) {
    return { estado: "DENTRO_DE_RADIO", distanciaMetros, requiresAuditWarning: false };
  }

  if (!motivo) {
    throw new ValidationError(
      `Entrega fuera de radio (${distanciaMetros}m > ${radius}m). Debes indicar un motivo de excepción.`,
      "GEOFENCE_EXCEPTION_REQUIRED",
      { distanciaMetros, radiusMeters: radius }
    );
  }

  return { estado: "FUERA_DE_RADIO", distanciaMetros, requiresAuditWarning: true };
}
