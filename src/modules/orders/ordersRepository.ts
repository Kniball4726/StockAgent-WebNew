import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import {
  ConflictError,
  LOGISTICA_OPCIONES,
  NotFoundError,
  ValidationError,
  validateOmsTransition,
  type OmsEstadoCiclo,
  type OrderItemInput,
  type OrderSummary,
} from "../../helpers/shared.js";

export interface OrderFilter {
  tenantId?: number;
  search?: string;
  estadoCiclo?: string;
  limit?: number;
  offset?: number;
}

export interface CreateOrderInput {
  tenantId?: number;
  txId?: string;
  notaPedido: string;
  numeroPedido?: string;
  cliente: string;
  bultos: number;
  logistica: string;
  armador: string;
  tipoArchivo?: "pdf" | "excel" | "docx";
  nombreArchivo?: string;
  estadoCiclo?: OmsEstadoCiclo;
  items: OrderItemInput[];
  rol?: string;
}

export class OrdersRepository {
  constructor(private readonly pool: Pool) {}

  async listOrders(filter: OrderFilter = {}): Promise<{ items: OrderSummary[]; total: number }> {
    const tenantId = Math.max(1, Math.trunc(Number(filter.tenantId ?? 1)));
    const conditions: string[] = [`tenant_id = $1`];
    const params: unknown[] = [tenantId];

    if (filter.search?.trim()) {
      params.push(`%${filter.search.trim()}%`);
      const idx = params.length;
      conditions.push(`(nota_pedido ILIKE $${idx} OR cliente ILIKE $${idx} OR numero_pedido ILIKE $${idx})`);
    }
    if (filter.estadoCiclo?.trim()) {
      params.push(filter.estadoCiclo.trim().toLowerCase());
      conditions.push(`estado_ciclo = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRes = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM orders.pedidos ${whereClause}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const limit = Math.min(200, Math.max(1, Number(filter.limit ?? 50)));
    const offset = Math.max(0, Number(filter.offset ?? 0));
    params.push(limit, offset);

    const res = await this.pool.query<{
      id: number;
      nota_pedido: string;
      numero_pedido: string;
      cliente: string;
      bultos: number;
      logistica: string;
      armador: string;
      estado: string;
      estado_despacho: string;
      estado_ciclo: OmsEstadoCiclo;
      articulos_descontados: number;
      created_at: Date;
    }>(
      `SELECT id, nota_pedido, numero_pedido, cliente, bultos, logistica, armador,
              estado, estado_despacho, estado_ciclo, articulos_descontados, created_at
       FROM orders.pedidos
       ${whereClause}
       ORDER BY id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const items: OrderSummary[] = res.rows.map((r) => ({
      id: Number(r.id),
      notaPedido: r.nota_pedido,
      numeroPedido: r.numero_pedido,
      cliente: r.cliente,
      bultos: Number(r.bultos),
      logistica: r.logistica,
      armador: r.armador,
      estado: r.estado,
      estadoDespacho: r.estado_despacho,
      estadoCiclo: r.estado_ciclo || "armado",
      articulosDescontados: Number(r.articulos_descontados),
      createdAt: r.created_at.toISOString(),
    }));

    return { items, total };
  }

  async getOrderDetail(pedidoId: number, tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const id = Math.trunc(Number(pedidoId));
    if (!Number.isFinite(id) || id < 1) {
      throw new ValidationError("Identificador de pedido inválido.");
    }

    const pedRes = await this.pool.query(
      `SELECT id, nota_pedido, numero_pedido, cliente, bultos, logistica, armador,
              estado, estado_despacho, estado_ciclo, articulos_descontados, created_at
       FROM orders.pedidos WHERE tenant_id = $1 AND id = $2`,
      [tenantId, id]
    );
    const p = pedRes.rows[0];
    if (!p) throw new NotFoundError(`Pedido #${id} no encontrado.`);

    const [itemsRes, eventsRes] = await Promise.all([
      this.pool.query(
        `SELECT id, codigo, descripcion, cantidad, cantidad_solicitada, cantidad_despachada, estado_linea
         FROM orders.pedido_items WHERE pedido_id = $1 ORDER BY id ASC`,
        [id]
      ),
      this.pool.query(
        `SELECT id, tipo_evento, estado_anterior, estado_nuevo, usuario, rol, motivo, created_at
         FROM orders.pedido_eventos WHERE pedido_id = $1 ORDER BY id ASC`,
        [id]
      ),
    ]);

    return {
      order: {
        id: Number(p.id),
        notaPedido: p.nota_pedido,
        numeroPedido: p.numero_pedido,
        cliente: p.cliente,
        bultos: Number(p.bultos),
        logistica: p.logistica,
        armador: p.armador,
        estado: p.estado,
        estadoDespacho: p.estado_despacho,
        estadoCiclo: p.estado_ciclo || "armado",
        articulosDescontados: Number(p.articulos_descontados),
        createdAt: p.created_at.toISOString(),
      },
      items: itemsRes.rows,
      events: eventsRes.rows,
    };
  }

  async createOrder(input: CreateOrderInput): Promise<OrderSummary> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const notaPedido = input.notaPedido.trim();
    const cliente = input.cliente.trim();
    const bultos = Math.trunc(Number(input.bultos || 1));
    const logistica = input.logistica.trim();
    const armador = input.armador.trim() || "sistema";
    const tipoArchivo = input.tipoArchivo ?? "pdf";
    const nombreArchivo = (input.nombreArchivo || `web_${notaPedido}`).trim();
    const estadoCiclo = input.estadoCiclo ?? "reservado";

    if (!notaPedido) throw new ValidationError("La nota de pedido es obligatoria.");
    if (!cliente) throw new ValidationError("El cliente es obligatorio.");
    if (bultos < 1) throw new ValidationError("La cantidad de bultos debe ser al menos 1.");
    if (!(LOGISTICA_OPCIONES as readonly string[]).includes(logistica)) {
      throw new ValidationError(`Logística inválida: '${logistica}'.`);
    }

    const validItems = (input.items ?? []).filter(
      (i) => String(i.codigo ?? "").trim() && Number(i.cantidad) > 0
    );
    const totalArticulos = validItems.reduce((acc, i) => acc + Math.trunc(Number(i.cantidad)), 0);

    return withTransaction(this.pool, async (client) => {
      if (input.txId?.trim()) {
        const txRes = await client.query(
          `INSERT INTO orders.transacciones_procesadas (tx_id, accion, detalle)
           VALUES ($1, 'CREAR_PEDIDO', $2)
           ON CONFLICT (tx_id) DO NOTHING
           RETURNING tx_id`,
          [input.txId.trim(), notaPedido]
        );
        if ((txRes.rowCount ?? 0) === 0) {
          throw new ConflictError(`Transacción duplicada (${input.txId}).`, "DUPLICATE_TRANSACTION");
        }
      }

      const pedRes = await client.query<{
        id: number;
        nota_pedido: string;
        numero_pedido: string;
        cliente: string;
        bultos: number;
        logistica: string;
        armador: string;
        estado: string;
        estado_despacho: string;
        estado_ciclo: OmsEstadoCiclo;
        articulos_descontados: number;
        created_at: Date;
      }>(
        `INSERT INTO orders.pedidos (
           tenant_id, nota_pedido, numero_pedido, cliente, bultos, logistica, armador,
           tipo_archivo, nombre_archivo, articulos_descontados, estado, estado_despacho, estado_ciclo
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'descontado', $11, $11)
         ON CONFLICT (tenant_id, nota_pedido) DO NOTHING
         RETURNING id, nota_pedido, numero_pedido, cliente, bultos, logistica, armador,
                   estado, estado_despacho, estado_ciclo, articulos_descontados, created_at`,
        [
          tenantId,
          notaPedido,
          (input.numeroPedido ?? notaPedido).trim(),
          cliente,
          bultos,
          logistica,
          armador,
          tipoArchivo,
          nombreArchivo,
          totalArticulos,
          estadoCiclo,
        ]
      );

      const p = pedRes.rows[0];
      if (!p) {
        throw new ConflictError(`La nota de pedido '${notaPedido}' ya existe.`);
      }

      if (validItems.length > 0) {
        await client.query(
          `INSERT INTO orders.pedido_items (pedido_id, codigo, descripcion, cantidad, cantidad_solicitada)
           SELECT $1, x.codigo, x.descripcion, x.cantidad, x.cantidad
           FROM jsonb_to_recordset($2::jsonb) AS x(codigo text, descripcion text, cantidad integer)`,
          [
            p.id,
            JSON.stringify(
              validItems.map((i) => ({
                codigo: i.codigo.trim(),
                descripcion: (i.descripcion || i.codigo).trim(),
                cantidad: Math.trunc(Number(i.cantidad)),
              }))
            ),
          ]
        );
      }

      await client.query(
        `INSERT INTO orders.pedido_eventos (pedido_id, nota_pedido, tipo_evento, estado_anterior, estado_nuevo, usuario, rol)
         VALUES ($1, $2, 'CREACION', '', $3, $4, $5)`,
        [p.id, notaPedido, estadoCiclo, armador, input.rol ?? ""]
      );

      return {
        id: Number(p.id),
        notaPedido: p.nota_pedido,
        numeroPedido: p.numero_pedido,
        cliente: p.cliente,
        bultos: Number(p.bultos),
        logistica: p.logistica,
        armador: p.armador,
        estado: p.estado,
        estadoDespacho: p.estado_despacho,
        estadoCiclo: p.estado_ciclo,
        articulosDescontados: Number(p.articulos_descontados),
        createdAt: p.created_at.toISOString(),
      };
    }, { tenantId, username: armador });
  }

  async transitionState(input: {
    tenantId?: number;
    pedidoId: number;
    estadoNuevo: string;
    usuario: string;
    role: string;
    motivo?: string;
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const id = Math.trunc(Number(input.pedidoId));
    if (!Number.isFinite(id) || id < 1) {
      throw new ValidationError("Identificador de pedido inválido.");
    }

    return withTransaction(this.pool, async (client) => {
      const rowRes = await client.query<{
        id: number;
        nota_pedido: string;
        estado_ciclo: string;
        estado_despacho: string;
      }>(
        `SELECT id, nota_pedido, estado_ciclo, estado_despacho
         FROM orders.pedidos WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
        [tenantId, id]
      );
      const row = rowRes.rows[0];
      if (!row) throw new NotFoundError(`Pedido #${id} no encontrado.`);

      const estadoActual = row.estado_ciclo || row.estado_despacho || "armado";
      const estadoNuevo = validateOmsTransition(estadoActual, input.estadoNuevo, {
        role: input.role,
        motivo: input.motivo,
      });

      const nextEstado = estadoNuevo === "anulado" ? "anulado" : "descontado";
      await client.query(
        `UPDATE orders.pedidos
         SET estado_ciclo = $1, estado_despacho = $1, estado = $2
         WHERE tenant_id = $3 AND id = $4`,
        [estadoNuevo, nextEstado, tenantId, id]
      );

      await client.query(
        `INSERT INTO orders.pedido_eventos (pedido_id, nota_pedido, tipo_evento, estado_anterior, estado_nuevo, usuario, rol, motivo)
         VALUES ($1, $2, 'TRANSICION_OMS', $3, $4, $5, $6, $7)`,
        [id, row.nota_pedido, estadoActual, estadoNuevo, input.usuario, input.role, (input.motivo ?? "").trim()]
      );

      return { id, notaPedido: row.nota_pedido, estadoAnterior: estadoActual, estadoNuevo };
    }, { tenantId, username: input.usuario });
  }
}
