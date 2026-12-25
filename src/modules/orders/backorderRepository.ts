import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import { NotFoundError, ValidationError } from "../../helpers/shared.js";

export const BACKORDER_PRIORITIES = ["normal", "alta", "urgente"] as const;
export type BackorderPriority = (typeof BACKORDER_PRIORITIES)[number];

export class BackorderRepository {
  constructor(private readonly pool: Pool) {}

  async listBackorders(tenantIdRaw = 1, estado?: string) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const params: unknown[] = [tenantId];
    let estadoSql = "AND estado IN ('pendiente', 'parcialmente_asignado')";
    if (estado?.trim()) {
      params.push(estado.trim());
      estadoSql = `AND estado = $${params.length}`;
    }

    const res = await this.pool.query(
      `SELECT id, pedido_id, pedido_item_id, nota_pedido, cliente, product_code, descripcion,
              cantidad_pendiente, cantidad_asignada, prioridad, estado, eta_estimada, created_at
       FROM orders.pedido_backorders
       WHERE tenant_id = $1 ${estadoSql}
       ORDER BY CASE prioridad WHEN 'urgente' THEN 1 WHEN 'alta' THEN 2 ELSE 3 END ASC,
                created_at ASC, id ASC
       LIMIT 200`,
      params
    );
    return res.rows;
  }

  async registerBackorder(input: {
    tenantId?: number;
    pedidoId: number;
    pedidoItemId: number;
    cantidad: number;
    prioridad?: string;
    etaEstimada?: string;
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const cantidad = Math.trunc(Number(input.cantidad));
    if (cantidad < 1) {
      throw new ValidationError("La cantidad en backorder debe ser al menos 1.");
    }
    const prio = (input.prioridad ?? "normal").trim().toLowerCase();
    if (!(BACKORDER_PRIORITIES as readonly string[]).includes(prio)) {
      throw new ValidationError(`Prioridad inválida: '${prio}'.`);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const pedRes = await client.query<{ nota_pedido: string; cliente: string }>(
          `SELECT nota_pedido, cliente FROM orders.pedidos WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
          [tenantId, input.pedidoId]
        );
        const ped = pedRes.rows[0];
        if (!ped) throw new NotFoundError(`Pedido #${input.pedidoId} no encontrado.`);

        const itemRes = await client.query<{ codigo: string; descripcion: string }>(
          `SELECT codigo, descripcion FROM orders.pedido_items WHERE id = $1 AND pedido_id = $2`,
          [input.pedidoItemId, input.pedidoId]
        );
        const item = itemRes.rows[0];
        if (!item) throw new NotFoundError(`Ítem #${input.pedidoItemId} no encontrado.`);

        const ins = await client.query(
          `INSERT INTO orders.pedido_backorders (
             tenant_id, pedido_id, pedido_item_id, nota_pedido, cliente,
             product_code, descripcion, cantidad_pendiente, prioridad, estado, eta_estimada
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pendiente', $10)
           RETURNING *`,
          [
            tenantId,
            input.pedidoId,
            input.pedidoItemId,
            ped.nota_pedido,
            ped.cliente,
            item.codigo,
            item.descripcion,
            cantidad,
            prio,
            (input.etaEstimada ?? "").trim(),
          ]
        );
        return ins.rows[0];
      },
      { tenantId }
    );
  }

  async allocateFifo(input: {
    tenantId?: number;
    productCode: string;
    cantidadDisponible: number;
    usuario: string;
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const code = input.productCode.trim();
    let remaining = Math.trunc(Number(input.cantidadDisponible));
    if (!code) throw new ValidationError("El código SKU es obligatorio.");
    if (remaining < 1) {
      return { productCode: code, cantidadAsignada: 0, asignaciones: [] };
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const rowsRes = await client.query<{
          id: number;
          pedido_id: number;
          nota_pedido: string;
          cliente: string;
          cantidad_pendiente: number;
          cantidad_asignada: number;
        }>(
          `SELECT id, pedido_id, nota_pedido, cliente, cantidad_pendiente, cantidad_asignada
           FROM orders.pedido_backorders
           WHERE tenant_id = $1
             AND product_code = $2
             AND estado IN ('pendiente', 'parcialmente_asignado')
           ORDER BY CASE prioridad WHEN 'urgente' THEN 1 WHEN 'alta' THEN 2 ELSE 3 END ASC,
                    created_at ASC, id ASC
           FOR UPDATE`,
          [tenantId, code]
        );

        const asignaciones: Array<{
          backorderId: number;
          pedidoId: number;
          notaPedido: string;
          cliente: string;
          cantidadAsignada: number;
        }> = [];
        let totalAsignado = 0;

        for (const bo of rowsRes.rows) {
          if (remaining <= 0) break;
          const falta = Math.max(0, Number(bo.cantidad_pendiente) - Number(bo.cantidad_asignada));
          if (falta <= 0) continue;

          const tomar = Math.min(falta, remaining);
          const nextAsignada = Number(bo.cantidad_asignada) + tomar;
          const nextEstado =
            nextAsignada >= Number(bo.cantidad_pendiente) ? "asignado" : "parcialmente_asignado";

          await client.query(
            `UPDATE orders.pedido_backorders
             SET cantidad_asignada = $2, estado = $3, updated_at = now()
             WHERE id = $1`,
            [bo.id, nextAsignada, nextEstado]
          );

          remaining -= tomar;
          totalAsignado += tomar;
          asignaciones.push({
            backorderId: Number(bo.id),
            pedidoId: Number(bo.pedido_id),
            notaPedido: bo.nota_pedido,
            cliente: bo.cliente,
            cantidadAsignada: tomar,
          });
        }

        return { productCode: code, cantidadAsignada: totalAsignado, asignaciones };
      },
      { tenantId, username: input.usuario }
    );
  }
}
