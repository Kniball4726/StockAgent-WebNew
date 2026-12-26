import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
  type TenantSummary,
} from "../../helpers/shared.js";
import { hashPassword, validatePasswordPolicy } from "../../helpers/password.js";

export interface CreateTenantInput {
  slug: string;
  nombre: string;
  adminUsername?: string;
  adminPassword?: string;
  adminRole?: "master" | "administrador";
}

export class TenantsRepository {
  constructor(private readonly pool: Pool) {}

  async listTenants(): Promise<TenantSummary[]> {
    const res = await this.pool.query<{
      id: number;
      slug: string;
      nombre: string;
      activo: boolean;
      created_at: Date;
    }>(
      `SELECT id, slug, nombre, activo, created_at
       FROM iam.tenants
       ORDER BY id ASC`
    );
    return res.rows.map((r) => ({
      id: Number(r.id),
      slug: r.slug,
      nombre: r.nombre,
      activo: r.activo,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async listActivePublicTenants(): Promise<Array<{ id: number; slug: string; nombre: string }>> {
    const res = await this.pool.query<{
      id: number;
      slug: string;
      nombre: string;
    }>(
      `SELECT id, slug, nombre
       FROM iam.tenants
       WHERE activo = true
       ORDER BY id ASC`
    );
    return res.rows.map((r) => ({
      id: Number(r.id),
      slug: r.slug,
      nombre: r.nombre,
    }));
  }

  async createTenant(input: CreateTenantInput): Promise<TenantSummary> {
    const slug = input.slug.trim().toLowerCase().replace(/[^a-z0-9-_]/g, "");
    const nombre = input.nombre.trim();
    if (!slug || !nombre) {
      throw new ValidationError("El slug y nombre de la empresa son obligatorios.");
    }

    const adminUsername = input.adminUsername?.trim() ?? "";
    const adminPassword = input.adminPassword ?? "";
    if (adminUsername && !adminPassword) {
      throw new ValidationError("Debes indicar una contraseña para el usuario inicial.");
    }
    if (adminUsername) {
      validatePasswordPolicy(adminPassword);
    }
    const adminPasswordHash = adminUsername ? await hashPassword(adminPassword) : null;
    const adminRole = input.adminRole === "administrador" ? "administrador" : "master";

    return withTransaction(this.pool, async (client) => {
      const tRes = await client.query<{
        id: number;
        slug: string;
        nombre: string;
        activo: boolean;
        created_at: Date;
      }>(
        `INSERT INTO iam.tenants (slug, nombre, activo)
         VALUES ($1, $2, true)
         ON CONFLICT (slug) DO NOTHING
         RETURNING id, slug, nombre, activo, created_at`,
        [slug, nombre]
      );
      const t = tRes.rows[0];
      if (!t) {
        throw new ConflictError(`Ya existe una empresa con slug '${slug}'.`);
      }

      if (adminUsername && adminPasswordHash) {
        await client.query(
          `INSERT INTO iam.users (tenant_id, username, password_hash, role, active, must_change_password, nombre)
           VALUES ($1, $2, $3, $4, true, true, $5)`,
          [t.id, adminUsername, adminPasswordHash, adminRole, nombre]
        );
      }

      return {
        id: Number(t.id),
        slug: t.slug,
        nombre: t.nombre,
        activo: t.activo,
        createdAt: t.created_at.toISOString(),
      };
    });
  }

  async updateTenantName(tenantId: number, nombre: string): Promise<TenantSummary> {
    const id = Math.trunc(Number(tenantId));
    const cleanName = nombre.trim();
    if (!Number.isFinite(id) || id < 1 || !cleanName) {
      throw new ValidationError("Identificador y nombre de empresa son obligatorios.");
    }

    return withTransaction(this.pool, async (client) => {
      const res = await client.query<{
        id: number;
        slug: string;
        nombre: string;
        activo: boolean;
        created_at: Date;
      }>(
        `UPDATE iam.tenants
         SET nombre = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, slug, nombre, activo, created_at`,
        [id, cleanName]
      );
      if ((res.rowCount ?? 0) === 0) {
        throw new NotFoundError("Empresa no encontrada.");
      }
      const row = res.rows[0];
      return {
        id: Number(row.id),
        slug: row.slug,
        nombre: row.nombre,
        activo: row.activo,
        createdAt: row.created_at.toISOString(),
      };
    });
  }

  async setTenantActive(tenantId: number, activo: boolean): Promise<TenantSummary> {
    const id = Math.trunc(Number(tenantId));
    if (!Number.isFinite(id) || id < 1) {
      throw new ValidationError("Identificador de empresa inválido.");
    }

    return withTransaction(this.pool, async (client) => {
      const res = await client.query<{
        id: number;
        slug: string;
        nombre: string;
        activo: boolean;
        created_at: Date;
      }>(
        `UPDATE iam.tenants
         SET activo = $2, updated_at = now()
         WHERE id = $1
         RETURNING id, slug, nombre, activo, created_at`,
        [id, activo]
      );
      const t = res.rows[0];
      if (!t) throw new NotFoundError(`Empresa #${id} no encontrada.`);

      if (!activo) {
        await client.query(`DELETE FROM iam.api_sessions WHERE tenant_id = $1`, [id]);
      }

      return {
        id: Number(t.id),
        slug: t.slug,
        nombre: t.nombre,
        activo: t.activo,
        createdAt: t.created_at.toISOString(),
      };
    });
  }
}
