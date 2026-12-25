import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool, PoolClient } from "pg";
import { ForbiddenError, ValidationError } from "../../helpers/shared.js";
import { BackorderRepository } from "./backorderRepository.js";
import { FulfillmentRepository } from "./fulfillmentRepository.js";
import { RmaRepository } from "./rmaRepository.js";

function createMockPool(queries: (sql: string, params?: unknown[]) => { rows: unknown[]; rowCount?: number }): Pool {
  const client = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK" || sql.startsWith("SELECT set_config")) {
        return { rows: [] };
      }
      return queries(sql, params);
    },
    release: () => undefined,
  } as unknown as PoolClient;

  return {
    connect: async () => client,
    query: async (sql: string, params?: unknown[]) => queries(sql, params),
  } as unknown as Pool;
}

describe("OMS Advanced: Backorders FIFO, Split Shipments, RMA", () => {
  it("asigna backorders en el orden FIFO devuelto por Postgres", async () => {
    const updates: Array<{ id: number; qty: number; estado: string }> = [];
    const pool = createMockPool((sql, params) => {
      if (sql.includes("FROM orders.pedido_backorders")) {
        return {
          rows: [
            { id: 10, pedido_id: 2, nota_pedido: "PED-URG", cliente: "C2", cantidad_pendiente: 4, cantidad_asignada: 0 },
            { id: 5, pedido_id: 1, nota_pedido: "PED-OLD", cliente: "C1", cantidad_pendiente: 5, cantidad_asignada: 0 },
          ],
        };
      }
      if (sql.includes("UPDATE orders.pedido_backorders")) {
        updates.push({
          id: Number(params?.[0]),
          qty: Number(params?.[1]),
          estado: String(params?.[2]),
        });
      }
      return { rows: [] };
    });

    const repo = new BackorderRepository(pool);
    const res = await repo.allocateFifo({
      productCode: "SKU-1",
      cantidadDisponible: 6,
      usuario: "admin",
    });

    assert.equal(res.cantidadAsignada, 6);
    assert.deepEqual(updates, [
      { id: 10, qty: 4, estado: "asignado" },
      { id: 5, qty: 2, estado: "parcialmente_asignado" },
    ]);
  });

  it("impide envío parcial que exceda la cantidad disponible de la línea", async () => {
    const pool = createMockPool((sql) => {
      if (sql.includes("FROM orders.pedidos")) {
        return { rows: [{ id: 1, nota_pedido: "PED-1", logistica: "Domicilio", estado_ciclo: "armado" }] };
      }
      if (sql.includes("FROM orders.pedido_items")) {
        return {
          rows: [{ id: 9, codigo: "SKU-1", cantidad: 5, cantidad_solicitada: 5, cantidad_asignada: 2, cantidad_cancelada: 0 }],
        };
      }
      return { rows: [] };
    });

    const repo = new FulfillmentRepository(pool);
    await assert.rejects(
      () =>
        repo.createPartialShipment({
          pedidoId: 1,
          items: [{ pedidoItemId: 9, cantidad: 4 }],
          usuario: "op1",
        }),
      ValidationError
    );
  });

  it("bloquea RMA si el rol no es administrador", async () => {
    const repo = new RmaRepository({} as Pool);
    await assert.rejects(
      () =>
        repo.registerRma({
          pedidoId: 1,
          usuario: "op1",
          role: "operador",
          motivo: "Caja rota",
          lineas: [{ pedidoItemId: 1, cantidadVendible: 1, cantidadCuarentena: 0, cantidadMerma: 0 }],
        }),
      ForbiddenError
    );
  });
});
