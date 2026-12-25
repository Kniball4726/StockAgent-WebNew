import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ValidationError } from "./errors.js";
import { evaluateGeofence, haversineDistanceMeters } from "./geofence.js";

describe("Geofence Haversine & policy", () => {
  it("calcula distancia aproximada correcta entre dos puntos cercanos", () => {
    const dist = haversineDistanceMeters(-34.6037, -58.3816, -34.6042, -58.3816);
    assert.ok(dist > 40 && dist < 70);
  });

  it("permite entrega dentro del radio y exige motivo fuera del radio", () => {
    const ok = evaluateGeofence({
      clientLat: -34.6037,
      clientLng: -58.3816,
      deliveryLat: -34.604,
      deliveryLng: -58.3816,
      radiusMeters: 200,
    });
    assert.equal(ok.estado, "DENTRO_DE_RADIO");
    assert.equal(ok.requiresAuditWarning, false);

    assert.throws(
      () =>
        evaluateGeofence({
          clientLat: -34.6037,
          clientLng: -58.3816,
          deliveryLat: -34.62,
          deliveryLng: -58.3816,
          radiusMeters: 200,
          motivoExcepcion: "",
        }),
      (err) => err instanceof ValidationError && err.code === "GEOFENCE_EXCEPTION_REQUIRED"
    );

    const excepcion = evaluateGeofence({
      clientLat: -34.6037,
      clientLng: -58.3816,
      deliveryLat: -34.62,
      deliveryLng: -58.3816,
      radiusMeters: 200,
      motivoExcepcion: "Cliente recibió en depósito alternativo",
    });
    assert.equal(excepcion.estado, "FUERA_DE_RADIO");
    assert.equal(excepcion.requiresAuditWarning, true);
  });
});
