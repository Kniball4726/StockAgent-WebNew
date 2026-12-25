import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import { NotFoundError, ValidationError } from "../../helpers/shared.js";

export interface SplitShipmentItemInput {
  pedidoItemId: number;
  cantidad: number;
}

export class FulfillmentRepository {
  constructor(private readonly pool: Pool) {}

  async listShipments(pedidoId: number, tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const pedRes = await this.pool.query(
      `SELECT id FROM orders.pedidos WHERE tenant_id = $1 AND id = $2`,
      [tenantId, pedidoId]
    );
    if (!pedRes.rows[0]) throw new NotFoundError(`Pedido #${pedidoId} no encontrado.`);

    const enviosRes = await this.pool.query(
      `SELECT * FROM orders.pedido_envios WHERE pedido_id = $1 ORDER BY numero_envio ASC, id ASC`,
      [pedidoId]
    );
    if (enviosRes.rows.length === 0) return [];

    const envioIds = enviosRes.rows.map((e) => Number(e.id));
    const itemsRes = await this.pool.query(
      `SELECT * FROM orders.pedido_envio_items WHERE envio_id = ANY($1::bigint[]) ORDER BY id ASC`,
      [envioIds]
    );

    const byEnvio = new Map<number, unknown[]>();
    for (const it of itemsRes.rows) {
      const eid = Number(it.envio_id);
      const arr = byEnvio.get(eid) ?? [];
      arr.push(it);
      byEnvio.set(eid, arr);
    }

    return enviosRes.rows.map((e) => ({
      ...e,
      items: byEnvio.get(Number(e.id)) ?? [],
    }));
  }

  async createPartialShipment(input: {
    tenantId?: number;
    pedidoId: number;
    logistica?: string;
    bultos?: number;
    items: SplitShipmentItemInput[];
    usuario: string;
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const bultos = Math.max(1, Math.trunc(Number(input.bultos ?? 1)));
    if (!input.items || input.items.length === 0) {
      throw new ValidationError("Debes incluir al menos un ítem en el envío parcial.");
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const pedRes = await client.query<{
          id: number;
          nota_pedido: string;
          logistica: string;
          estado_ciclo: string;
        }>(
          `SELECT id, nota_pedido, logistica, estado_ciclo
           FROM orders.pedidos WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
          [tenantId, input.pedidoId]
        );
        const ped = pedRes.rows[0];
        if (!ped) throw new NotFoundError(`Pedido #${input.pedidoId} no encontrado.`);

        const itemIds = input.items.map((i) => Math.trunc(Number(i.pedidoItemId)));
        const linesRes = await client.query<{
          id: number;
          codigo: string;
          cantidad: number;
          cantidad_solicitada: number;
          cantidad_asignada: number;
          cantidad_cancelada: number;
        }>(
          `SELECT id, codigo, cantidad, cantidad_solicitada, cantidad_asignada, cantidad_cancelada
           FROM orders.pedido_items
           WHERE pedido_id = $1 AND id = ANY($2::bigint[])
           FOR UPDATE`,
          [input.pedidoId, itemIds]
        );
        const linesMap = new Map(linesRes.rows.map((l) => [Number(l.id), l]));

        for (const reqItem of input.items) {
          const line = linesMap.get(Math.trunc(Number(reqItem.pedidoItemId)));
          if (!line) {
            throw new NotFoundError(`Línea de pedido #${reqItem.pedidoItemId} no encontrada.`);
          }
          const qty = Math.trunc(Number(reqItem.cantidad));
          const solicitada =
            Number(line.cantidad_solicitada) > 0
              ? Number(line.cantidad_solicitada)
              : Number(line.cantidad);
          const disponible =
            solicitada - Number(line.cantidad_cancelada) - Number(line.cantidad_asignada);

          if (qty < 1 || qty > disponible) {
            throw new ValidationError(
              `Cantidad inválida (${qty}) para SKU '${line.codigo}' (pendiente: ${disponible}).`,
              "ORDER_VALIDATION_ERROR"
            );
          }
        }

        const numRes = await client.query<{ next_num: number }>(
          `SELECT COALESCE(MAX(numero_envio), 0)::int + 1 AS next_num
           FROM orders.pedido_envios WHERE pedido_id = $1`,
          [input.pedidoId]
        );
        const numeroEnvio = numRes.rows[0]?.next_num ?? 1;

        const envRes = await client.query<{ id: number }>(
          `INSERT INTO orders.pedido_envios (pedido_id, numero_envio, logistica, bultos, estado_envio)
           VALUES ($1, $2, $3, $4, 'armado')
           RETURNING id`,
          [input.pedidoId, numeroEnvio, (input.logistica ?? ped.logistica).trim(), bultos]
        );
        const envioId = Number(envRes.rows[0].id);

        for (const reqItem of input.items) {
          const lineId = Math.trunc(Number(reqItem.pedidoItemId));
          const line = linesMap.get(lineId)!;
          const qty = Math.trunc(Number(reqItem.cantidad));

          await client.query(
            `INSERT INTO orders.pedido_envio_items (envio_id, pedido_item_id, codigo, cantidad)
             VALUES ($1, $2, $3, $4)`,
            [envioId, lineId, line.codigo, qty]
          );

          const nextAsignada = Number(line.cantidad_asignada) + qty;
          const solicitada =
            Number(line.cantidad_solicitada) > 0
              ? Number(line.cantidad_solicitada)
              : Number(line.cantidad);
          const nextEstadoLinea =
            nextAsignada + Number(line.cantidad_cancelada) >= solicitada
              ? "asignada_total"
              : "parcial";

          await client.query(
            `UPDATE orders.pedido_items
             SET cantidad_asignada = $2, estado_linea = $3
             WHERE id = $1`,
            [lineId, nextAsignada, nextEstadoLinea]
          );
        }

        await client.query(
          `UPDATE orders.pedidos
           SET estado_ciclo = 'parcialmente_despachado', estado_despacho = 'parcialmente_despachado'
           WHERE id = $1 AND estado_ciclo IN ('reservado', 'en_backorder', 'armado')`,
          [input.pedidoId]
        );

        return { envioId, pedidoId: input.pedidoId, numeroEnvio };
      },
      { tenantId, username: input.usuario }
    );
  }
}
