import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import {
  DEFAULT_GEOFENCE_RADIUS_METERS,
  ForbiddenError,
  LOGISTICAS_CADETE,
  NotFoundError,
  ValidationError,
  evaluateGeofence,
  isCadeteLogistica,
} from "../../helpers/shared.js";

export class RepartoRepository {
  constructor(private readonly pool: Pool) {}

  async listRepartoOrders(cadeteUsername?: string, tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const params: unknown[] = [tenantId, [...LOGISTICAS_CADETE]];
    let filterSql = "";
    if (cadeteUsername?.trim()) {
      params.push(cadeteUsername.trim());
      filterSql = `AND a.cadete_username = $3`;
    }

    const res = await this.pool.query<{
      pedido_id: number;
      nota_pedido: string;
      cliente: string;
      bultos: number;
      logistica: string;
      estado_ciclo: string;
      cadete_username: string | null;
      estado_asignacion: string | null;
      entrega_geofence_estado: string | null;
      entrega_distancia_m: number | null;
      direccion: string | null;
      lat: number | null;
      lng: number | null;
    }>(
      `SELECT p.id AS pedido_id, p.nota_pedido, p.cliente, p.bultos, p.logistica,
              COALESCE(NULLIF(p.estado_ciclo, ''), p.estado_despacho, 'armado') AS estado_ciclo,
              a.cadete_username, a.estado_asignacion, a.entrega_geofence_estado, a.entrega_distancia_m,
              c.direccion, c.lat, c.lng
       FROM orders.pedidos p
       LEFT JOIN orders.pedido_asignaciones_reparto a ON a.pedido_id = p.id
       LEFT JOIN orders.clientes c ON c.tenant_id = p.tenant_id AND c.nombre = p.cliente
       WHERE p.tenant_id = $1
         AND p.estado = 'descontado'
         AND p.logistica = ANY($2::text[])
         ${filterSql}
       ORDER BY p.id DESC
       LIMIT 150`,
      params
    );

    return res.rows.map((r) => ({
      pedidoId: Number(r.pedido_id),
      notaPedido: r.nota_pedido,
      cliente: r.cliente,
      bultos: Number(r.bultos),
      logistica: r.logistica,
      estadoCiclo: r.estado_ciclo,
      cadeteUsername: r.cadete_username ?? "",
      estadoAsignacion: r.estado_asignacion ?? "sin_asignar",
      geofenceEstado: r.entrega_geofence_estado ?? "",
      distanciaMetros: r.entrega_distancia_m,
      direccion: r.direccion ?? "",
      clientLat: r.lat,
      clientLng: r.lng,
    }));
  }

  async assignOrder(input: {
    tenantId?: number;
    pedidoId: number;
    cadeteUsername: string;
    asignadoPor: string;
    nota?: string;
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const pedidoId = Math.trunc(Number(input.pedidoId));
    const cadete = input.cadeteUsername.trim();
    if (!Number.isFinite(pedidoId) || pedidoId < 1) {
      throw new ValidationError("Identificador de pedido inválido.");
    }
    if (!cadete) {
      throw new ValidationError("El nombre de usuario del cadete es obligatorio.");
    }

    return withTransaction(this.pool, async (client) => {
      const pedRes = await client.query<{ id: number; nota_pedido: string; logistica: string }>(
        `SELECT id, nota_pedido, logistica FROM orders.pedidos WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
        [tenantId, pedidoId]
      );
      const ped = pedRes.rows[0];
      if (!ped) throw new NotFoundError(`Pedido #${pedidoId} no encontrado.`);

      if (!isCadeteLogistica(ped.logistica)) {
        throw new ValidationError(
          `Solo los pedidos 'Domicilio' o 'Transporte' se asignan a cadete (actual: '${ped.logistica}').`
        );
      }

      await client.query(
        `INSERT INTO orders.pedido_asignaciones_reparto (
           tenant_id, pedido_id, cadete_username, asignado_por, nota, estado_asignacion
         ) VALUES ($1, $2, $3, $4, $5, 'pendiente_aceptacion')
         ON CONFLICT (pedido_id) DO UPDATE SET
           cadete_username = EXCLUDED.cadete_username,
           asignado_por = EXCLUDED.asignado_por,
           nota = EXCLUDED.nota,
           estado_asignacion = 'pendiente_aceptacion',
           asignado_at = now(),
           aceptado_at = NULL,
           updated_at = now()`,
        [tenantId, pedidoId, cadete, input.asignadoPor, (input.nota ?? "").trim()]
      );

      return { pedidoId, notaPedido: ped.nota_pedido, cadeteUsername: cadete };
    }, { tenantId, username: input.asignadoPor });
  }

  async acceptAssignment(pedidoId: number, cadeteUsername: string) {
    return withTransaction(this.pool, async (client) => {
      const res = await client.query<{ cadete_username: string; estado_asignacion: string }>(
        `SELECT cadete_username, estado_asignacion
         FROM orders.pedido_asignaciones_reparto
         WHERE pedido_id = $1 FOR UPDATE`,
        [pedidoId]
      );
      const row = res.rows[0];
      if (!row) throw new NotFoundError(`Asignación para pedido #${pedidoId} no encontrada.`);
      if (row.cadete_username.toLowerCase() !== cadeteUsername.trim().toLowerCase()) {
        throw new ForbiddenError("Este pedido está asignado a otro cadete.");
      }

      await client.query(
        `UPDATE orders.pedido_asignaciones_reparto
         SET estado_asignacion = 'aceptado', aceptado_at = now(), updated_at = now()
         WHERE pedido_id = $1`,
        [pedidoId]
      );

      await client.query(
        `UPDATE orders.pedidos
         SET estado_ciclo = 'despachado', estado_despacho = 'despachado', despachado_at = now(), despachado_por = $2
         WHERE id = $1 AND estado_ciclo IN ('reservado', 'armado', 'parcialmente_despachado')`,
        [pedidoId, cadeteUsername]
      );

      return { pedidoId, estadoAsignacion: "aceptado" };
    });
  }

  async deliverWithGeofence(input: {
    pedidoId: number;
    cadeteUsername: string;
    lat: number | null;
    lng: number | null;
    accuracyM?: number | null;
    motivoExcepcion?: string;
    radiusMeters?: number;
  }) {
    return withTransaction(this.pool, async (client) => {
      const res = await client.query<{
        cadete_username: string;
        nota_pedido: string;
        client_lat: number | null;
        client_lng: number | null;
      }>(
        `SELECT a.cadete_username, p.nota_pedido, c.lat AS client_lat, c.lng AS client_lng
         FROM orders.pedido_asignaciones_reparto a
         INNER JOIN orders.pedidos p ON p.id = a.pedido_id
         LEFT JOIN orders.clientes c ON c.nombre = p.cliente
         WHERE a.pedido_id = $1
         FOR UPDATE OF a, p`,
        [input.pedidoId]
      );
      const row = res.rows[0];
      if (!row) throw new NotFoundError(`Asignación para pedido #${input.pedidoId} no encontrada.`);
      if (row.cadete_username.toLowerCase() !== input.cadeteUsername.trim().toLowerCase()) {
        throw new ForbiddenError("No puedes entregar un pedido asignado a otro cadete.");
      }

      const geo = evaluateGeofence({
        clientLat: row.client_lat,
        clientLng: row.client_lng,
        deliveryLat: input.lat,
        deliveryLng: input.lng,
        radiusMeters: input.radiusMeters ?? DEFAULT_GEOFENCE_RADIUS_METERS,
        motivoExcepcion: input.motivoExcepcion,
      });

      await client.query(
        `UPDATE orders.pedido_asignaciones_reparto
         SET estado_asignacion = 'entregado',
             entregado_at = now(),
             entrega_lat = $2,
             entrega_lng = $3,
             entrega_accuracy_m = $4,
             entrega_distancia_m = $5,
             entrega_geofence_estado = $6,
             entrega_excepcion_motivo = $7,
             updated_at = now()
         WHERE pedido_id = $1`,
        [
          input.pedidoId,
          input.lat,
          input.lng,
          input.accuracyM ?? null,
          geo.distanciaMetros,
          geo.estado,
          (input.motivoExcepcion ?? "").trim(),
        ]
      );

      await client.query(
        `UPDATE orders.pedidos
         SET estado_ciclo = 'entregado', estado_despacho = 'entregado', entregado_at = now(), entregado_por = $2
         WHERE id = $1`,
        [input.pedidoId, input.cadeteUsername]
      );

      await client.query(
        `INSERT INTO orders.pedido_eventos (pedido_id, nota_pedido, tipo_evento, estado_anterior, estado_nuevo, usuario, rol, motivo)
         VALUES ($1, $2, 'ENTREGA_CADETE', 'despachado', 'entregado', $3, 'cadete', $4)`,
        [input.pedidoId, row.nota_pedido, input.cadeteUsername, (input.motivoExcepcion ?? geo.estado).trim()]
      );

      return {
        pedidoId: input.pedidoId,
        notaPedido: row.nota_pedido,
        geofenceEstado: geo.estado,
        distanciaMetros: geo.distanciaMetros,
        requiresAuditWarning: geo.requiresAuditWarning,
      };
    });
  }

  async updateCadeteLocation(input: {
    tenantId?: number;
    username: string;
    lat: number;
    lng: number;
    accuracyM?: number | null;
    activo?: boolean;
  }) {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    if (input.lat < -90 || input.lat > 90 || input.lng < -180 || input.lng > 180) {
      throw new ValidationError("Coordenadas GPS fuera de rango.");
    }
    await this.pool.query(
      `INSERT INTO orders.cadete_ubicaciones (tenant_id, username, lat, lng, accuracy_m, reported_at, activo)
       VALUES ($1, $2, $3, $4, $5, now(), $6)
       ON CONFLICT (username) DO UPDATE SET
         tenant_id = EXCLUDED.tenant_id,
         lat = EXCLUDED.lat,
         lng = EXCLUDED.lng,
         accuracy_m = EXCLUDED.accuracy_m,
         reported_at = now(),
         activo = EXCLUDED.activo,
         updated_at = now()`,
      [tenantId, input.username.trim(), input.lat, input.lng, input.accuracyM ?? null, input.activo ?? true]
    );
    return { ok: true };
  }

  async listLiveLocations(tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const res = await this.pool.query(
      `SELECT username, lat, lng, accuracy_m, reported_at, activo
       FROM orders.cadete_ubicaciones
       WHERE tenant_id = $1
       ORDER BY updated_at DESC`,
      [tenantId]
    );
    return res.rows;
  }
}
