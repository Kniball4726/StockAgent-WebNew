import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import {
  ForbiddenError,
  LOGISTICAS_LOCAL_DESPACHADOR,
  NotFoundError,
  ValidationError,
  isLocalDespachadorLogistica,
} from "../../helpers/shared.js";

export class DispatchRepository {
  constructor(private readonly pool: Pool) {}

  async listLocalPending(limit = 100, tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const safeLimit = Math.min(200, Math.max(1, Number(limit || 100)));
    const res = await this.pool.query<{
      id: number;
      nota_pedido: string;
      cliente: string;
      bultos: number;
      logistica: string;
      estado_ciclo: string;
      bultos_escaneados: number;
    }>(
      `SELECT p.id, p.nota_pedido, p.cliente, p.bultos, p.logistica,
              COALESCE(NULLIF(p.estado_ciclo, ''), p.estado_despacho, 'armado') AS estado_ciclo,
              COALESCE(b.escaneados, 0)::int AS bultos_escaneados
       FROM orders.pedidos p
       LEFT JOIN (
         SELECT pedido_id, count(*)::int AS escaneados
         FROM orders.despacho_bultos_escaneados
         GROUP BY pedido_id
       ) b ON b.pedido_id = p.id
       WHERE p.tenant_id = $1
         AND p.estado = 'descontado'
         AND p.logistica = ANY($2::text[])
         AND COALESCE(NULLIF(p.estado_ciclo, ''), p.estado_despacho, 'armado') IN ('armado', 'parcialmente_despachado', 'despachado')
       ORDER BY p.id DESC
       LIMIT $3`,
      [tenantId, [...LOGISTICAS_LOCAL_DESPACHADOR], safeLimit]
    );

    return res.rows.map((r) => ({
      id: Number(r.id),
      notaPedido: r.nota_pedido,
      cliente: r.cliente,
      bultos: Number(r.bultos),
      logistica: r.logistica,
      estadoCiclo: r.estado_ciclo,
      bultosEscaneados: Number(r.bultos_escaneados),
    }));
  }

  async scanPackage(input: {
    tenantId?: number;
    pedidoId: number;
    bultoNum: number;
    usuario: string;
    role: string;
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const pedidoId = Math.trunc(Number(input.pedidoId));
    const bultoNum = Math.trunc(Number(input.bultoNum));
    if (!Number.isFinite(pedidoId) || pedidoId < 1) {
      throw new ValidationError("Identificador de pedido inválido.");
    }

    return withTransaction(this.pool, async (client) => {
      const pedRes = await client.query<{
        id: number;
        nota_pedido: string;
        bultos: number;
        logistica: string;
      }>(
        `SELECT id, nota_pedido, bultos, logistica
         FROM orders.pedidos WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
        [tenantId, pedidoId]
      );
      const ped = pedRes.rows[0];
      if (!ped) throw new NotFoundError(`Pedido #${pedidoId} no encontrado.`);

      if (input.role === "despachador" && !isLocalDespachadorLogistica(ped.logistica)) {
        throw new ForbiddenError(
          `El rol 'despachador' no puede operar pedidos de logística '${ped.logistica}'.`,
          "ACCESO_DESPACHO_DENEGADO",
          { logistica: ped.logistica, pedidoId }
        );
      }

      if (bultoNum < 1 || bultoNum > Number(ped.bultos)) {
        throw new ValidationError(
          `El número de bulto (${bultoNum}) debe estar entre 1 y ${ped.bultos}.`
        );
      }

      await client.query(
        `INSERT INTO orders.despacho_bultos_escaneados (pedido_id, bulto_num, total_bultos, escaneado_por)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (pedido_id, bulto_num) DO NOTHING`,
        [pedidoId, bultoNum, ped.bultos, input.usuario]
      );

      const countRes = await client.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM orders.despacho_bultos_escaneados WHERE pedido_id = $1`,
        [pedidoId]
      );

      return {
        pedidoId,
        notaPedido: ped.nota_pedido,
        bultosEscaneados: countRes.rows[0]?.total ?? 0,
        totalBultos: Number(ped.bultos),
      };
    });
  }

  async confirmLocalDispatch(input: {
    tenantId?: number;
    pedidoId: number;
    usuario: string;
    role: string;
    estadoDestino?: "despachado" | "entregado";
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const pedidoId = Math.trunc(Number(input.pedidoId));
    const destino = input.estadoDestino ?? "despachado";
    if (!Number.isFinite(pedidoId) || pedidoId < 1) {
      throw new ValidationError("Identificador de pedido inválido.");
    }

    return withTransaction(this.pool, async (client) => {
      const pedRes = await client.query<{
        id: number;
        nota_pedido: string;
        logistica: string;
        estado_ciclo: string;
      }>(
        `SELECT id, nota_pedido, logistica, estado_ciclo
         FROM orders.pedidos WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
        [tenantId, pedidoId]
      );
      const ped = pedRes.rows[0];
      if (!ped) throw new NotFoundError(`Pedido #${pedidoId} no encontrado.`);

      if (input.role === "despachador" && !isLocalDespachadorLogistica(ped.logistica)) {
        throw new ForbiddenError(
          `El rol 'despachador' no puede despachar pedidos '${ped.logistica}'.`,
          "ACCESO_DESPACHO_DENEGADO",
          { logistica: ped.logistica, pedidoId }
        );
      }

      const tsField = destino === "entregado" ? "entregado_at = now(), entregado_por = $3" : "despachado_at = now(), despachado_por = $3";
      await client.query(
        `UPDATE orders.pedidos
         SET estado_ciclo = $1, estado_despacho = $1, ${tsField}
         WHERE id = $2`,
        [destino, pedidoId, input.usuario]
      );

      await client.query(
        `INSERT INTO orders.pedido_eventos (pedido_id, nota_pedido, tipo_evento, estado_anterior, estado_nuevo, usuario, rol)
         VALUES ($1, $2, 'DESPACHO_LOCAL', $3, $4, $5, $6)`,
        [pedidoId, ped.nota_pedido, ped.estado_ciclo || "armado", destino, input.usuario, input.role]
      );

      return { pedidoId, notaPedido: ped.nota_pedido, estadoNuevo: destino };
    });
  }
}
