import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { validateOmsTransition } from "./orders.js";
import { ValidationError } from "./errors.js";

describe("OMS state machine", () => {
  it("permite transiciones válidas hacia adelante", () => {
    assert.equal(validateOmsTransition("reservado", "armado", { role: "operador" }), "armado");
    assert.equal(validateOmsTransition("armado", "despachado", { role: "despachador" }), "despachado");
    assert.equal(validateOmsTransition("despachado", "entregado", { role: "cadete" }), "entregado");
  });

  it("bloquea anulación post-despacho", () => {
    assert.throws(
      () => validateOmsTransition("despachado", "anulado", { role: "administrador" }),
      (err) => err instanceof ValidationError && err.code === "ORDER_VALIDATION_ERROR"
    );
  });

  it("exige rol administrador y motivo para devolución RMA", () => {
    assert.throws(
      () => validateOmsTransition("entregado", "devuelto", { role: "operador", motivo: "roto" }),
      ValidationError
    );
    assert.throws(
      () => validateOmsTransition("entregado", "devuelto", { role: "administrador", motivo: "" }),
      ValidationError
    );
    assert.equal(
      validateOmsTransition("entregado", "devuelto", { role: "administrador", motivo: "Caja dañada" }),
      "devuelto"
    );
  });
});
