import type { Pool } from "pg";
import type { AuditEventInput, AuditLogEntry } from "../../helpers/shared.js";

export interface AuditListFilter {
  tenantId?: number;
  usuario?: string;
  accion?: string;
  limit?: number;
  offset?: number;
}

export class AuditRepository {
  constructor(private readonly pool: Pool) {}

  async recordEvent(input: AuditEventInput): Promise<AuditLogEntry> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const usuario = (input.usuario || "Sistema").trim();
    const accion = (input.accion || "ACCION").trim();
    const detalle = (input.detalle || "").trim();
    const rol = (input.rol || "").trim();
    const ipOrigen = input.ipOrigen?.trim() || null;

    const res = await this.pool.query<{
      id: number;
      tenant_id: number;
      usuario: string;
      accion: string;
      detalle: string;
      rol: string;
      ip_origen: string | null;
      created_at: Date;
    }>(
      `INSERT INTO audit.logs_auditoria (tenant_id, usuario, accion, detalle, rol, ip_origen)
       VALUES ($1, $2, $3, $4, $5, $6::inet)
       RETURNING id, tenant_id, usuario, accion, detalle, rol, host(ip_origen) AS ip_origen, created_at`,
      [tenantId, usuario, accion, detalle, rol, ipOrigen]
    );
    const r = res.rows[0];
    return {
      id: Number(r.id),
      tenantId: Number(r.tenant_id),
      usuario: r.usuario,
      accion: r.accion,
      detalle: r.detalle,
      rol: r.rol,
      ipOrigen: r.ip_origen,
      createdAt: r.created_at.toISOString(),
    };
  }

  async listEvents(filter: AuditListFilter = {}): Promise<AuditLogEntry[]> {
    const tenantId = Math.max(1, Math.trunc(Number(filter.tenantId ?? 1)));
    const conditions: string[] = [`tenant_id = $1`];
    const params: unknown[] = [tenantId];

    if (filter.usuario?.trim()) {
      params.push(`%${filter.usuario.trim()}%`);
      conditions.push(`usuario ILIKE $${params.length}`);
    }
    if (filter.accion?.trim()) {
      params.push(filter.accion.trim());
      conditions.push(`accion = $${params.length}`);
    }

    const limit = Math.min(500, Math.max(1, Number(filter.limit ?? 100)));
    const offset = Math.max(0, Number(filter.offset ?? 0));
    params.push(limit, offset);

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const res = await this.pool.query<{
      id: number;
      tenant_id: number;
      usuario: string;
      accion: string;
      detalle: string;
      rol: string;
      ip_origen: string | null;
      created_at: Date;
    }>(
      `SELECT id, tenant_id, usuario, accion, detalle, rol, host(ip_origen) AS ip_origen, created_at
       FROM audit.logs_auditoria
       ${whereClause}
       ORDER BY id DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    return res.rows.map((r) => ({
      id: Number(r.id),
      tenantId: Number(r.tenant_id),
      usuario: r.usuario,
      accion: r.accion,
      detalle: r.detalle,
      rol: r.rol,
      ipOrigen: r.ip_origen,
      createdAt: r.created_at.toISOString(),
    }));
  }
}
