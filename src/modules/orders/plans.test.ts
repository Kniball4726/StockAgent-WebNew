import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { StockAgentError } from "../../helpers/shared.js";
import { calculatePlanPercentage, PlansRepository } from "./plansRepository.js";

describe("PlansRepository (Mercado Full & Ingreso Fábrica)", () => {
  it("calcula porcentaje de avance acotado entre 0 y 100", () => {
    assert.equal(calculatePlanPercentage(0, 10), 0);
    assert.equal(calculatePlanPercentage(8, 3), 37.5);
    assert.equal(calculatePlanPercentage(5, 8), 100);
  });

  it("rechaza creación de plan Full sin ítems o con total cero", async () => {
    const repo = new PlansRepository({} as never);
    await assert.rejects(
      () =>
        repo.createFullPlan(1, {
          nombreEnvio: "Envio ML #1",
          creadoPor: "admin",
          items: [],
        }),
      (err: unknown) => err instanceof StockAgentError && err.statusCode === 400
    );
  });

  it("rechaza avance de plan de fábrica con delta cero", async () => {
    const repo = new PlansRepository({} as never);
    await assert.rejects(
      () =>
        repo.recordFactoryItemProgress(1, {
          planId: 1,
          itemId: 1,
          deltaControlada: 0,
          deltaIngresada: 0,
        }),
      (err: unknown) => err instanceof StockAgentError && err.statusCode === 400
    );
  });
});
