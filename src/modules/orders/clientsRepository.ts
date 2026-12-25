import type { Pool } from "pg";
import { ConflictError, NotFoundError, ValidationError, type ClientSummary } from "../../helpers/shared.js";

export class ClientsRepository {
  constructor(private readonly pool: Pool) {}

  async listClients(search = "", activeOnly = true, tenantIdRaw = 1): Promise<ClientSummary[]> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const conditions: string[] = [`tenant_id = $1`];
    const params: unknown[] = [tenantId];

    if (activeOnly) conditions.push("activo = true");
    if (search.trim()) {
      params.push(`%${search.trim()}%`);
      const idx = params.length;
      conditions.push(`(nombre ILIKE $${idx} OR codigo ILIKE $${idx})`);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const res = await this.pool.query<{
      id: number;
      nombre: string;
      activo: boolean;
      codigo: string;
      direccion: string;
      geocode_estado: string;
      lat: number | null;
      lng: number | null;
    }>(
      `SELECT id, nombre, activo, codigo, direccion, geocode_estado, lat, lng
       FROM orders.clientes
       ${whereClause}
       ORDER BY nombre ASC
       LIMIT 200`,
      params
    );

    return res.rows.map((r) => ({
      id: Number(r.id),
      nombre: r.nombre,
      activo: r.activo,
      codigo: r.codigo,
      direccion: r.direccion,
      geocodeEstado: r.geocode_estado,
      lat: r.lat,
      lng: r.lng,
    }));
  }

  async createClient(input: {
    tenantId?: number;
    nombre: string;
    codigo?: string;
    direccion?: string;
  }): Promise<ClientSummary> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const nombre = input.nombre.trim();
    if (!nombre) throw new ValidationError("El nombre del cliente es obligatorio.");
    const codigo = (input.codigo ?? "").trim();
    const direccion = (input.direccion ?? "").trim();

    const res = await this.pool.query<{
      id: number;
      nombre: string;
      activo: boolean;
      codigo: string;
      direccion: string;
      geocode_estado: string;
    }>(
      `INSERT INTO orders.clientes (tenant_id, nombre, codigo, direccion)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, nombre) DO NOTHING
       RETURNING id, nombre, activo, codigo, direccion, geocode_estado`,
      [tenantId, nombre, codigo, direccion]
    );
    const r = res.rows[0];
    if (!r) throw new ConflictError(`El cliente '${nombre}' ya existe.`);
    return {
      id: Number(r.id),
      nombre: r.nombre,
      activo: r.activo,
      codigo: r.codigo,
      direccion: r.direccion,
      geocodeEstado: r.geocode_estado,
    };
  }

  async updateClientGeocode(input: {
    tenantId?: number;
    clientId: number;
    direccion?: string;
    lat: number;
    lng: number;
    direccionNormalizada?: string;
  }): Promise<ClientSummary> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const clientId = Math.trunc(Number(input.clientId));
    if (!Number.isFinite(clientId) || clientId < 1) {
      throw new ValidationError("Identificador de cliente inválido.");
    }
    if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) {
      throw new ValidationError("Latitud fuera de rango (-90..90).");
    }
    if (!Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) {
      throw new ValidationError("Longitud fuera de rango (-180..180).");
    }

    const res = await this.pool.query<{
      id: number;
      nombre: string;
      activo: boolean;
      codigo: string;
      direccion: string;
      geocode_estado: string;
      lat: number | null;
      lng: number | null;
    }>(
      `UPDATE orders.clientes
       SET direccion = COALESCE(NULLIF($3, ''), direccion),
           lat = $4,
           lng = $5,
           direccion_normalizada = $6,
           geocode_estado = 'geocodificado',
           geocode_fuente = 'manual_web',
           geocoded_at = now()
       WHERE tenant_id = $1 AND id = $2
       RETURNING id, nombre, activo, codigo, direccion, geocode_estado, lat, lng`,
      [
        tenantId,
        clientId,
        (input.direccion ?? "").trim(),
        input.lat,
        input.lng,
        (input.direccionNormalizada ?? input.direccion ?? "").trim(),
      ]
    );
    const r = res.rows[0];
    if (!r) throw new NotFoundError(`Cliente #${clientId} no encontrado.`);
    return {
      id: Number(r.id),
      nombre: r.nombre,
      activo: r.activo,
      codigo: r.codigo,
      direccion: r.direccion,
      geocodeEstado: r.geocode_estado,
      lat: r.lat,
      lng: r.lng,
    };
  }
}
