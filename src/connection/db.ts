import fs from "node:fs";
import { Pool, type PoolClient, type PoolConfig } from "pg";

export type ServiceSchema = "iam" | "inventory" | "orders" | "chat" | "audit";

export interface ServicePoolOptions extends Omit<PoolConfig, "connectionString"> {
  connectionString: string;
  schema: ServiceSchema;
}

export interface SessionAuditContext {
  tenantId?: number | null;
  username?: string;
  role?: string;
}

/**
 * Resuelve configuración SSL del pool Postgres leyendo `PG_SSL_CA_FILE` y `PG_SSL_REJECT_UNAUTHORIZED`.
 */
export function resolvePoolSslConfig(
  isLocal: boolean,
  env: Record<string, string | undefined> = process.env
): PoolConfig["ssl"] {
  if (isLocal) return undefined;
  const caFile = (env.PG_SSL_CA_FILE ?? "").trim();
  const rejectFlag = env.PG_SSL_REJECT_UNAUTHORIZED;
  const rejectUnauthorized =
    rejectFlag !== undefined ? rejectFlag === "true" : caFile.length > 0;
  return {
    rejectUnauthorized,
    ...(caFile ? { ca: fs.readFileSync(caFile, "utf8") } : {}),
  };
}

/**
 * Crea un pool PostgreSQL aislado al schema del microservicio.
 * Configura `search_path` en cada conexión para impedir accesos accidentales entre schemas.
 */
export function createServicePool(options: ServicePoolOptions): Pool {
  const { connectionString, schema, ...rest } = options;
  const isLocal =
    connectionString.includes("localhost") || connectionString.includes("127.0.0.1");
  const ssl = resolvePoolSslConfig(isLocal);

  const pool = new Pool({
    connectionString,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
    ...(ssl ? { ssl } : {}),
    ...rest,
  });

  pool.on("connect", (client) => {
    void client.query(`SET search_path TO ${schema}, extensions`);
  });

  return pool;
}

/**
 * Ejecuta una operación dentro de una transacción Postgres con rollback determinista.
 * Opcionalmente inyecta variables locales `app.current_user` y `app.current_role` para RLS.
 */
export async function withTransaction<T>(
  pool: Pool,
  fn: (client: PoolClient) => Promise<T>,
  ctx?: SessionAuditContext
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (ctx?.tenantId !== undefined && ctx.tenantId !== null) {
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [
        String(ctx.tenantId),
      ]);
    }
    if (ctx?.username) {
      await client.query("SELECT set_config('app.current_user', $1, true)", [ctx.username]);
    }
    if (ctx?.role) {
      await client.query("SELECT set_config('app.current_role', $1, true)", [ctx.role]);
    }
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
