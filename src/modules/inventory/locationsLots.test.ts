import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { StockAgentError } from "../../helpers/shared.js";
import { allocateFefoConsumption, LocationsLotsRepository } from "./locationsLotsRepository.js";

describe("Locations & Lots FEFO domain", () => {
  it("asigna consumo en orden FEFO agotando el primer lote antes de pasar al siguiente", () => {
    const result = allocateFefoConsumption(
      [
        { id: 10, lote: "L-PROX", ubicacion: "A1", stock: 4 },
        { id: 11, lote: "L-LEJANO", ubicacion: "A2", stock: 10 },
      ],
      7
    );

    assert.equal(result.length, 2);
    assert.deepEqual(result[0], { lotId: 10, lote: "L-PROX", ubicacion: "A1", deducted: 4, remaining: 0 });
    assert.deepEqual(result[1], { lotId: 11, lote: "L-LEJANO", ubicacion: "A2", deducted: 3, remaining: 7 });
  });

  it("rechaza con 409 INSUFFICIENT_STOCK cuando la suma de lotes no alcanza", () => {
    assert.throws(
      () => allocateFefoConsumption([{ id: 1, lote: "L1", ubicacion: "A1", stock: 3 }], 5),
      (err: unknown) => err instanceof StockAgentError && err.code === "INSUFFICIENT_STOCK" && err.statusCode === 409
    );
  });

  it("rechaza transferencia bin-a-bin si origen y destino son iguales", async () => {
    const repo = new LocationsLotsRepository({} as never);
    await assert.rejects(
      () =>
        repo.transferLocationStock(1, {
          productCode: "SKU-1",
          origenUbicacion: "a1",
          destinoUbicacion: "A1",
          cantidad: 2,
        }),
      (err: unknown) => err instanceof StockAgentError && err.statusCode === 400
    );
  });
});
