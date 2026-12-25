import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool, PoolClient } from "pg";
import { ForbiddenError, ValidationError } from "../../helpers/shared.js";
import { DispatchRepository } from "./dispatchRepository.js";
import { RepartoRepository } from "./repartoRepository.js";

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

describe("Dispatch & Reparto SoD", () => {
  it("bloquea con 403 ACCESO_DESPACHO_DENEGADO si despachador opera pedido Domicilio", async () => {
    const pool = createMockPool((sql) => {
      if (sql.includes("FROM orders.pedidos")) {
        return { rows: [{ id: 10, nota_pedido: "PED-10", bultos: 2, logistica: "Domicilio" }] };
      }
      return { rows: [] };
    });
    const repo = new DispatchRepository(pool);
    await assert.rejects(
      () => repo.scanPackage({ pedidoId: 10, bultoNum: 1, usuario: "desp1", role: "despachador" }),
      (err) => err instanceof ForbiddenError && err.code === "ACCESO_DESPACHO_DENEGADO"
    );
  });

  it("impide asignar pedidos locales a cadete", async () => {
    const pool = createMockPool((sql) => {
      if (sql.includes("FROM orders.pedidos")) {
        return { rows: [{ id: 11, nota_pedido: "PED-11", logistica: "Comisionista" }] };
      }
      return { rows: [] };
    });
    const repo = new RepartoRepository(pool);
    await assert.rejects(
      () => repo.assignOrder({ pedidoId: 11, cadeteUsername: "cadete1", asignadoPor: "log1" }),
      ValidationError
    );
  });
});
