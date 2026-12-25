import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool, PoolClient } from "pg";
import { InsufficientStockError, computeInventoryStatus } from "../../helpers/shared.js";
import { CatalogRepository } from "./catalogRepository.js";
import { ReservationsRepository } from "./reservationsRepository.js";

function createMockPool(queries: (sql: string, params?: unknown[]) => { rows: unknown[]; rowCount?: number }): Pool {
  const client = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
      return queries(sql, params);
    },
    release: () => undefined,
  } as unknown as PoolClient;

  return {
    connect: async () => client,
    query: async (sql: string, params?: unknown[]) => queries(sql, params),
  } as unknown as Pool;
}

describe("Inventory domain logic", () => {
  it("calcula el estado de reposición correctamente", () => {
    assert.equal(computeInventoryStatus(0, 5, 100), "AGOTADO");
    assert.equal(computeInventoryStatus(5, 5, 100), "QUIEBRE_INMINENTE");
    assert.equal(computeInventoryStatus(20, 5, 100), "OPTIMO");
    assert.equal(computeInventoryStatus(120, 5, 100), "SOBRESTOCK");
  });

  it("impide dejar stock negativo en adjustStock", async () => {
    const pool = createMockPool((sql) => {
      if (sql.includes("FROM inventory.products")) return { rows: [{ stock: 2 }] };
      return { rows: [] };
    });
    const repo = new CatalogRepository(pool);
    await assert.rejects(
      () => repo.adjustStock({ code: "SKU-1", delta: -5, usuario: "op1" }),
      (err) => err instanceof InsufficientStockError && err.statusCode === 409
    );
  });

  it("rechaza reserva si disponible neto es menor al solicitado", async () => {
    const pool = createMockPool((sql) => {
      if (sql.includes("FROM inventory.products")) {
        return { rows: [{ code: "SKU-1", stock: 10, ubicacion: "A1" }] };
      }
      if (sql.includes("FROM inventory.stock_reservations")) {
        return { rows: [{ product_code: "SKU-1", reservado: 7 }] };
      }
      return { rows: [] };
    });
    const repo = new ReservationsRepository(pool);
    await assert.rejects(
      () =>
        repo.reserveStock({
          referenciaId: "PED-100",
          items: [{ code: "SKU-1", cantidad: 4 }],
          usuario: "op1",
        }),
      (err) => err instanceof InsufficientStockError
    );
  });
});
