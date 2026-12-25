import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import {
  InsufficientStockError,
  NotFoundError,
  ValidationError,
} from "../../helpers/shared.js";

export interface ReserveItemInput {
  code: string;
  cantidad: number;
}

export interface ReserveStockInput {
  tenantId?: number;
  referenciaTipo?: string;
  referenciaId: string;
  items: ReserveItemInput[];
  usuario: string;
  nota?: string;
}

export class ReservationsRepository {
  constructor(private readonly pool: Pool) {}

  async reserveStock(input: ReserveStockInput) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const refTipo = (input.referenciaTipo || "pedido").trim();
    const refId = input.referenciaId.trim();
    if (!refId) throw new ValidationError("El identificador de referencia es obligatorio.");

    const consolidated = new Map<string, number>();
    for (const item of input.items ?? []) {
      const code = String(item.code ?? "").trim();
      const qty = Math.trunc(Number(item.cantidad));
      if (!code || qty <= 0) continue;
      consolidated.set(code, (consolidated.get(code) ?? 0) + qty);
    }

    if (consolidated.size === 0) {
      return { referenciaTipo: refTipo, referenciaId: refId, reservedCount: 0 };
    }

    // Orden determinista por SKU para evitar deadlocks en transacciones concurrentes.
    const sortedCodes = [...consolidated.keys()].sort();
    const usuario = (input.usuario || "sistema").trim();
    const nota = (input.nota || "").trim();

    return withTransaction(this.pool, async (client) => {
      const prodRes = await client.query<{ code: string; stock: number; ubicacion: string }>(
        `SELECT code, stock, ubicacion
         FROM inventory.products
         WHERE tenant_id = $1 AND code = ANY($2::text[])
         ORDER BY code ASC
         FOR UPDATE`,
        [tenantId, sortedCodes]
      );

      const prodMap = new Map(prodRes.rows.map((r) => [r.code, r]));
      for (const code of sortedCodes) {
        if (!prodMap.has(code)) {
          throw new NotFoundError(`Producto '${code}' no encontrado.`);
        }
      }

      const resOtros = await client.query<{ product_code: string; reservado: number }>(
        `SELECT product_code, COALESCE(SUM(cantidad), 0)::int AS reservado
         FROM inventory.stock_reservations
         WHERE tenant_id = $1
           AND product_code = ANY($2::text[])
           AND estado = 'activa'
           AND NOT (referencia_tipo = $3 AND referencia_id = $4)
         GROUP BY product_code`,
        [tenantId, sortedCodes, refTipo, refId]
      );
      const reservedMap = new Map(resOtros.rows.map((r) => [r.product_code, Number(r.reservado)]));

      for (const code of sortedCodes) {
        const requested = consolidated.get(code)!;
        const prod = prodMap.get(code)!;
        const disponible = Math.max(0, Number(prod.stock) - (reservedMap.get(code) ?? 0));
        if (disponible < requested) {
          throw new InsufficientStockError(code, requested, disponible);
        }

        await client.query(
          `INSERT INTO inventory.stock_reservations (
             tenant_id, referencia_tipo, referencia_id, product_code, cantidad, estado, ubicacion, usuario, nota
           ) VALUES ($1, $2, $3, $4, $5, 'activa', $6, $7, $8)
           ON CONFLICT (referencia_tipo, referencia_id, product_code) DO UPDATE SET
             cantidad = EXCLUDED.cantidad,
             estado = 'activa',
             ubicacion = EXCLUDED.ubicacion,
             usuario = EXCLUDED.usuario,
             nota = EXCLUDED.nota,
             updated_at = now()`,
          [tenantId, refTipo, refId, code, requested, prod.ubicacion, usuario, nota]
        );
      }

      return {
        referenciaTipo: refTipo,
        referenciaId: refId,
        reservedCount: sortedCodes.length,
      };
    }, { tenantId, username: usuario });
  }

  async releaseReservation(referenciaTipo: string, referenciaId: string, tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const refTipo = (referenciaTipo || "pedido").trim();
    const refId = referenciaId.trim();
    if (!refId) throw new ValidationError("El identificador de referencia es obligatorio.");

    const res = await this.pool.query(
      `UPDATE inventory.stock_reservations
       SET estado = 'liberada', updated_at = now()
       WHERE tenant_id = $1 AND referencia_tipo = $2 AND referencia_id = $3 AND estado = 'activa'`,
      [tenantId, refTipo, refId]
    );
    return { referenciaTipo: refTipo, referenciaId: refId, releasedCount: res.rowCount ?? 0 };
  }
}
