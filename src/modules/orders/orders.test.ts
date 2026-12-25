import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool, PoolClient } from "pg";
import { ConflictError, ValidationError } from "../../helpers/shared.js";
import { OrdersRepository } from "./ordersRepository.js";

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

describe("OrdersRepository", () => {
  it("rechaza transacciones duplicadas por txId", async () => {
    const pool = createMockPool((sql) => {
      if (sql.includes("orders.transacciones_procesadas")) {
        return { rows: [], rowCount: 0 };
      }
      return { rows: [] };
    });
    const repo = new OrdersRepository(pool);
    await assert.rejects(
      () =>
        repo.createOrder({
          txId: "uuid-dup",
          notaPedido: "PED-001",
          cliente: "Cliente A",
          bultos: 1,
          logistica: "Domicilio",
          armador: "op1",
          items: [],
        }),
      (err) => err instanceof ConflictError && err.code === "DUPLICATE_TRANSACTION"
    );
  });

  it("valida transición OMS en transitionState con bloqueo FOR UPDATE", async () => {
    const pool = createMockPool((sql) => {
      if (sql.includes("SELECT id, nota_pedido, estado_ciclo")) {
        return {
          rows: [{ id: 1, nota_pedido: "PED-001", estado_ciclo: "despachado", estado_despacho: "despachado" }],
        };
      }
      return { rows: [] };
    });
    const repo = new OrdersRepository(pool);
    await assert.rejects(
      () =>
        repo.transitionState({
          pedidoId: 1,
          estadoNuevo: "anulado",
          usuario: "admin1",
          role: "administrador",
        }),
      ValidationError
    );
  });
});
