import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import { ForbiddenError, NotFoundError, ValidationError } from "../../helpers/shared.js";

export interface RmaLineInput {
  pedidoItemId: number;
  cantidadVendible: number;
  cantidadCuarentena: number;
  cantidadMerma: number;
}

export class RmaRepository {
  constructor(private readonly pool: Pool) {}

  async listRma(pedidoId: number, tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const res = await this.pool.query(
      `SELECT * FROM orders.pedido_devoluciones_rma
       WHERE tenant_id = $1 AND pedido_id = $2
       ORDER BY id ASC`,
      [tenantId, pedidoId]
    );
    return res.rows;
  }

  async registerRma(input: {
    tenantId?: number;
    pedidoId: number;
    usuario: string;
    role: string;
    motivo: string;
    lineas: RmaLineInput[];
  }) {
    if (input.role !== "administrador") {
      throw new ForbiddenError(
        "Solo un administrador puede registrar inspecciones RMA.",
        "FORBIDDEN_SOD"
      );
    }
    const motivo = input.motivo.trim();
    if (!motivo) {
      throw new ValidationError("El motivo de devolución RMA es obligatorio.");
    }
    if (!input.lineas || input.lineas.length === 0) {
      throw new ValidationError("Debes incluir al menos una línea inspeccionada.");
    }

    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));

    return withTransaction(
      this.pool,
      async (client) => {
        const pedRes = await client.query<{
          id: number;
          nota_pedido: string;
          estado_ciclo: string;
        }>(
          `SELECT id, nota_pedido, estado_ciclo
           FROM orders.pedidos WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
          [tenantId, input.pedidoId]
        );
        const ped = pedRes.rows[0];
        if (!ped) throw new NotFoundError(`Pedido #${input.pedidoId} no encontrado.`);

        if (!["parcialmente_despachado", "despachado", "entregado"].includes(ped.estado_ciclo)) {
          throw new ValidationError(
            `Solo pueden recibir RMA pedidos despachados o entregados (actual: '${ped.estado_ciclo}').`,
            "ORDER_VALIDATION_ERROR"
          );
        }

        const vendiblesPorSku: Array<{ code: string; delta: number }> = [];

        for (const linea of input.lineas) {
          const itemRes = await client.query<{ codigo: string; descripcion: string }>(
            `SELECT codigo, descripcion FROM orders.pedido_items WHERE id = $1 AND pedido_id = $2`,
            [linea.pedidoItemId, input.pedidoId]
          );
          const item = itemRes.rows[0];
          if (!item) throw new NotFoundError(`Ítem #${linea.pedidoItemId} no encontrado.`);

          const vendible = Math.max(0, Math.trunc(Number(linea.cantidadVendible || 0)));
          const cuarentena = Math.max(0, Math.trunc(Number(linea.cantidadCuarentena || 0)));
          const merma = Math.max(0, Math.trunc(Number(linea.cantidadMerma || 0)));
          if (vendible + cuarentena + merma <= 0) continue;

          await client.query(
            `INSERT INTO orders.pedido_devoluciones_rma (
               tenant_id, pedido_id, pedido_item_id, nota_pedido, product_code, descripcion,
               cantidad_vendible, cantidad_cuarentena, cantidad_merma, motivo, usuario
             ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
            [
              tenantId,
              input.pedidoId,
              linea.pedidoItemId,
              ped.nota_pedido,
              item.codigo,
              item.descripcion,
              vendible,
              cuarentena,
              merma,
              motivo,
              input.usuario,
            ]
          );

          if (vendible > 0) {
            vendiblesPorSku.push({ code: item.codigo, delta: vendible });
          }
        }

        await client.query(
          `UPDATE orders.pedidos
           SET estado_ciclo = 'devuelto', estado_despacho = 'devuelto'
           WHERE id = $1`,
          [input.pedidoId]
        );

        await client.query(
          `INSERT INTO orders.pedido_eventos (pedido_id, nota_pedido, tipo_evento, estado_anterior, estado_nuevo, usuario, rol, motivo)
           VALUES ($1, $2, 'INSPECCION_RMA', $3, 'devuelto', $4, $5, $6)`,
          [input.pedidoId, ped.nota_pedido, ped.estado_ciclo, input.usuario, input.role, motivo]
        );

        return { pedidoId: input.pedidoId, notaPedido: ped.nota_pedido, vendiblesPorSku };
      },
      { tenantId, username: input.usuario, role: input.role }
    );
  }
}
