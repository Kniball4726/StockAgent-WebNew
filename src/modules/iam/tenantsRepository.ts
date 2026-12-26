import crypto from "node:crypto";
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

export interface TenantIntegrationsSummary {
  tenantId: number;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpFrom: string;
  smtpPassConfigured: boolean;
  telegramChatId: string;
  telegramTokenConfigured: boolean;
  mlSellerId: string;
  mlClientId: string;
  mlSecretConfigured: boolean;
  depositoLat: number;
  depositoLng: number;
  geofenceMetros: number;
  updatedAt: string | null;
}

export interface UpsertTenantIntegrationsInput {
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpFrom?: string;
  smtpPass?: string;
  telegramChatId?: string;
  telegramBotToken?: string;
  mlSellerId?: string;
  mlClientId?: string;
  mlClientSecret?: string;
  depositoLat?: number;
  depositoLng?: number;
  geofenceMetros?: number;
}

function encryptIntegrationSecret(plaintext: string): string {
  const material = process.env.INTERNAL_SERVICE_SECRET || "stockagent-dev-integrations-key";
  const key = crypto.createHash("sha256").update(material).digest();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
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

  async getTenantIntegrations(tenantIdRaw: number): Promise<TenantIntegrationsSummary> {
    const tenantId = Math.trunc(Number(tenantIdRaw));
    if (!Number.isFinite(tenantId) || tenantId < 1) {
      throw new ValidationError("Identificador de empresa inválido.");
    }

    const res = await this.pool.query<{
      tenant_id: number;
      smtp_host: string;
      smtp_port: number;
      smtp_user: string;
      smtp_from: string;
      smtp_pass_configured: boolean;
      telegram_chat_id: string;
      telegram_token_configured: boolean;
      ml_seller_id: string;
      ml_client_id: string;
      ml_secret_configured: boolean;
      deposito_lat: number;
      deposito_lng: number;
      geofence_metros: number;
      updated_at: Date;
    }>(
      `SELECT tenant_id, smtp_host, smtp_port, smtp_user, smtp_from, smtp_pass_configured,
              telegram_chat_id, telegram_token_configured,
              ml_seller_id, ml_client_id, ml_secret_configured,
              deposito_lat, deposito_lng, geofence_metros, updated_at
       FROM iam.tenant_integrations
       WHERE tenant_id = $1`,
      [tenantId]
    );

    const r = res.rows[0];
    if (!r) {
      return {
        tenantId,
        smtpHost: "",
        smtpPort: 587,
        smtpUser: "",
        smtpFrom: "",
        smtpPassConfigured: false,
        telegramChatId: "",
        telegramTokenConfigured: false,
        mlSellerId: "",
        mlClientId: "",
        mlSecretConfigured: false,
        depositoLat: -34.6037,
        depositoLng: -58.3816,
        geofenceMetros: 200,
        updatedAt: null,
      };
    }

    return {
      tenantId: Number(r.tenant_id),
      smtpHost: r.smtp_host,
      smtpPort: Number(r.smtp_port),
      smtpUser: r.smtp_user,
      smtpFrom: r.smtp_from,
      smtpPassConfigured: r.smtp_pass_configured,
      telegramChatId: r.telegram_chat_id,
      telegramTokenConfigured: r.telegram_token_configured,
      mlSellerId: r.ml_seller_id,
      mlClientId: r.ml_client_id,
      mlSecretConfigured: r.ml_secret_configured,
      depositoLat: Number(r.deposito_lat),
      depositoLng: Number(r.deposito_lng),
      geofenceMetros: Number(r.geofence_metros),
      updatedAt: r.updated_at.toISOString(),
    };
  }

  async upsertTenantIntegrations(
    tenantIdRaw: number,
    input: UpsertTenantIntegrationsInput
  ): Promise<TenantIntegrationsSummary> {
    const tenantId = Math.trunc(Number(tenantIdRaw));
    if (!Number.isFinite(tenantId) || tenantId < 1) {
      throw new ValidationError("Identificador de empresa inválido.");
    }

    const smtpPort = Math.trunc(Number(input.smtpPort ?? 587));
    if (!Number.isFinite(smtpPort) || smtpPort < 1 || smtpPort > 65535) {
      throw new ValidationError("Puerto SMTP inválido.");
    }

    const depositoLat = Number(input.depositoLat ?? -34.6037);
    const depositoLng = Number(input.depositoLng ?? -58.3816);
    if (!Number.isFinite(depositoLat) || depositoLat < -90 || depositoLat > 90) {
      throw new ValidationError("Latitud de depósito fuera de rango (-90..90).");
    }
    if (!Number.isFinite(depositoLng) || depositoLng < -180 || depositoLng > 180) {
      throw new ValidationError("Longitud de depósito fuera de rango (-180..180).");
    }

    const geofenceMetros = Math.trunc(Number(input.geofenceMetros ?? 200));
    if (!Number.isFinite(geofenceMetros) || geofenceMetros < 10 || geofenceMetros > 50_000) {
      throw new ValidationError("Radio de geofence debe estar entre 10 y 50000 metros.");
    }

    const smtpPassEnc = input.smtpPass?.trim()
      ? encryptIntegrationSecret(input.smtpPass.trim())
      : null;
    const telegramTokenEnc = input.telegramBotToken?.trim()
      ? encryptIntegrationSecret(input.telegramBotToken.trim())
      : null;
    const mlSecretEnc = input.mlClientSecret?.trim()
      ? encryptIntegrationSecret(input.mlClientSecret.trim())
      : null;

    return withTransaction(this.pool, async (client) => {
      const existsRes = await client.query<{ id: number }>(
        `SELECT id FROM iam.tenants WHERE id = $1`,
        [tenantId]
      );
      if ((existsRes.rowCount ?? 0) === 0) {
        throw new NotFoundError("Empresa no encontrada.");
      }

      await client.query(
        `INSERT INTO iam.tenant_integrations (
           tenant_id, smtp_host, smtp_port, smtp_user, smtp_from,
           smtp_pass_enc, smtp_pass_configured,
           telegram_chat_id, telegram_token_enc, telegram_token_configured,
           ml_seller_id, ml_client_id, ml_client_secret_enc, ml_secret_configured,
           deposito_lat, deposito_lng, geofence_metros
         ) VALUES (
           $1, $2, $3, $4, $5,
           COALESCE($6, ''), $6 IS NOT NULL,
           $7, COALESCE($8, ''), $8 IS NOT NULL,
           $9, $10, COALESCE($11, ''), $11 IS NOT NULL,
           $12, $13, $14
         )
         ON CONFLICT (tenant_id) DO UPDATE SET
           smtp_host = EXCLUDED.smtp_host,
           smtp_port = EXCLUDED.smtp_port,
           smtp_user = EXCLUDED.smtp_user,
           smtp_from = EXCLUDED.smtp_from,
           smtp_pass_enc = COALESCE($6, iam.tenant_integrations.smtp_pass_enc),
           smtp_pass_configured = iam.tenant_integrations.smtp_pass_configured OR ($6 IS NOT NULL),
           telegram_chat_id = EXCLUDED.telegram_chat_id,
           telegram_token_enc = COALESCE($8, iam.tenant_integrations.telegram_token_enc),
           telegram_token_configured = iam.tenant_integrations.telegram_token_configured OR ($8 IS NOT NULL),
           ml_seller_id = EXCLUDED.ml_seller_id,
           ml_client_id = EXCLUDED.ml_client_id,
           ml_client_secret_enc = COALESCE($11, iam.tenant_integrations.ml_client_secret_enc),
           ml_secret_configured = iam.tenant_integrations.ml_secret_configured OR ($11 IS NOT NULL),
           deposito_lat = EXCLUDED.deposito_lat,
           deposito_lng = EXCLUDED.deposito_lng,
           geofence_metros = EXCLUDED.geofence_metros,
           updated_at = now()`,
        [
          tenantId,
          (input.smtpHost ?? "").trim(),
          smtpPort,
          (input.smtpUser ?? "").trim(),
          (input.smtpFrom ?? "").trim(),
          smtpPassEnc,
          (input.telegramChatId ?? "").trim(),
          telegramTokenEnc,
          (input.mlSellerId ?? "").trim(),
          (input.mlClientId ?? "").trim(),
          mlSecretEnc,
          depositoLat,
          depositoLng,
          geofenceMetros,
        ]
      );

      return this.getTenantIntegrations(tenantId);
    });
  }
}
