import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import {
  AccountLockedError,
  AuthenticationError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  isValidUserRole,
  type AuthenticatedPrincipal,
  type UserRole,
} from "../../helpers/shared.js";
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  validatePasswordPolicy,
  verifyPassword,
} from "../../helpers/password.js";

const MAX_FAILED_ATTEMPTS = 5;
const FAILED_WINDOW_MS = 15 * 60 * 1000;
const LOCKOUT_MS = 15 * 60 * 1000;

export interface UserSummary {
  id: number;
  tenantId: number | null;
  username: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  nombre: string;
  email: string;
}

export interface LoginResult {
  token: string;
  user: UserSummary;
}

export class IamRepository {
  constructor(private readonly pool: Pool) {}

  async authenticate(
    usernameRaw: string,
    password: string,
    tenantSlugRaw = ""
  ): Promise<LoginResult> {
    const username = usernameRaw.trim();
    const tenantSlug = tenantSlugRaw.trim().toLowerCase();
    if (!username || !password) {
      throw new AuthenticationError("Usuario y contraseña requeridos.");
    }

    const user = await withTransaction(this.pool, async (client) => {
      const attemptKey = tenantSlug ? `${tenantSlug}:${username}` : username;
      const attemptRes = await client.query<{
        failed_count: number;
        first_failed_at: Date | null;
        locked_until: Date | null;
      }>(
        `SELECT failed_count, first_failed_at, locked_until
         FROM iam.login_attempts
         WHERE username = $1
         FOR UPDATE`,
        [attemptKey]
      );

      const now = new Date();
      const attempt = attemptRes.rows[0];
      if (attempt?.locked_until && attempt.locked_until > now) {
        const retrySec = Math.ceil((attempt.locked_until.getTime() - now.getTime()) / 1000);
        throw new AccountLockedError(retrySec, username);
      }

      const userRes = tenantSlug
        ? await client.query<{
            id: number;
            tenant_id: number | null;
            tenant_activo: boolean | null;
            username: string;
            password_hash: string;
            role: string;
            active: boolean;
            must_change_password: boolean;
            nombre: string;
            email: string;
          }>(
            `SELECT u.id, u.tenant_id, t.activo AS tenant_activo, u.username, u.password_hash,
                    u.role, u.active, u.must_change_password, u.nombre, u.email
             FROM iam.users u
             INNER JOIN iam.tenants t ON t.id = u.tenant_id
             WHERE t.slug = $1 AND u.username = $2`,
            [tenantSlug, username]
          )
        : await client.query<{
            id: number;
            tenant_id: number | null;
            tenant_activo: boolean | null;
            username: string;
            password_hash: string;
            role: string;
            active: boolean;
            must_change_password: boolean;
            nombre: string;
            email: string;
          }>(
            `SELECT u.id, u.tenant_id, t.activo AS tenant_activo, u.username, u.password_hash,
                    u.role, u.active, u.must_change_password, u.nombre, u.email
             FROM iam.users u
             LEFT JOIN iam.tenants t ON t.id = u.tenant_id
             WHERE u.username = $1
             ORDER BY (u.tenant_id IS NULL) DESC, u.id ASC
             LIMIT 1`,
            [username]
          );

      const row = userRes.rows[0];
      const valid = row && row.active && (await verifyPassword(password, row.password_hash));

      if (!valid) {
        const withinWindow =
          attempt?.first_failed_at &&
          now.getTime() - attempt.first_failed_at.getTime() <= FAILED_WINDOW_MS;
        const nextCount = withinWindow ? (attempt?.failed_count ?? 0) + 1 : 1;
        const firstFailed = withinWindow ? attempt.first_failed_at : now;

        if (nextCount >= MAX_FAILED_ATTEMPTS) {
          const lockedUntil = new Date(now.getTime() + LOCKOUT_MS);
          await client.query(
            `INSERT INTO iam.login_attempts (username, failed_count, first_failed_at, locked_until)
             VALUES ($1, 0, NULL, $2)
             ON CONFLICT (username) DO UPDATE SET
               failed_count = 0, first_failed_at = NULL, locked_until = EXCLUDED.locked_until`,
            [attemptKey, lockedUntil]
          );
          throw new AccountLockedError(LOCKOUT_MS / 1000, username);
        }

        await client.query(
          `INSERT INTO iam.login_attempts (username, failed_count, first_failed_at, locked_until)
           VALUES ($1, $2, $3, NULL)
           ON CONFLICT (username) DO UPDATE SET
             failed_count = EXCLUDED.failed_count,
             first_failed_at = EXCLUDED.first_failed_at,
             locked_until = NULL`,
          [attemptKey, nextCount, firstFailed]
        );
        throw new AuthenticationError("Usuario o contraseña inválidos.", "AUTH_INVALID", {
          attemptsLeft: MAX_FAILED_ATTEMPTS - nextCount,
        });
      }

      if (row.tenant_id !== null && row.tenant_activo === false) {
        throw new ForbiddenError(
          "La empresa se encuentra suspendida o deshabilitada.",
          "TENANT_DISABLED"
        );
      }

      if (!isValidUserRole(row.role)) {
        throw new ForbiddenError(`Rol de usuario inválido: '${row.role}'.`);
      }

      await client.query(`DELETE FROM iam.login_attempts WHERE username = $1`, [attemptKey]);

      return {
        id: Number(row.id),
        tenantId: row.tenant_id !== null ? Number(row.tenant_id) : null,
        username: row.username,
        role: row.role,
        active: row.active,
        mustChangePassword: row.must_change_password,
        nombre: row.nombre,
        email: row.email,
      };
    });

    const { rawToken, tokenHash } = generateSessionToken();
    await this.pool.query(
      `INSERT INTO iam.api_sessions (token_hash, user_id, tenant_id, username, role, nombre, email)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [tokenHash, user.id, user.tenantId, user.username, user.role, user.nombre, user.email]
    );

    return { token: rawToken, user };
  }

  async verifyBearerToken(rawToken: string, ttlMinutes = 480): Promise<AuthenticatedPrincipal | null> {
    const tokenHash = hashToken(rawToken);
    const res = await this.pool.query<{
      user_id: number;
      tenant_id: number | null;
      tenant_activo: boolean | null;
      username: string;
      role: string;
      nombre: string;
      email: string;
      last_active: Date;
    }>(
      `SELECT s.user_id, u.tenant_id, t.activo AS tenant_activo, s.username, s.role, s.nombre, s.email, s.last_active
       FROM iam.api_sessions s
       INNER JOIN iam.users u ON u.id = s.user_id
       LEFT JOIN iam.tenants t ON t.id = u.tenant_id
       WHERE s.token_hash = $1 AND u.active = true`,
      [tokenHash]
    );
    const row = res.rows[0];
    if (!row || !isValidUserRole(row.role)) return null;
    if (row.tenant_id !== null && row.tenant_activo === false) {
      await this.pool.query(`DELETE FROM iam.api_sessions WHERE token_hash = $1`, [tokenHash]);
      return null;
    }

    if (Date.now() - row.last_active.getTime() > ttlMinutes * 60_000) {
      await this.pool.query(`DELETE FROM iam.api_sessions WHERE token_hash = $1`, [tokenHash]);
      return null;
    }

    await this.pool.query(`UPDATE iam.api_sessions SET last_active = now() WHERE token_hash = $1`, [
      tokenHash,
    ]);

    return {
      userId: Number(row.user_id),
      tenantId: row.tenant_id !== null ? Number(row.tenant_id) : null,
      username: row.username,
      role: row.role,
      nombre: row.nombre,
      email: row.email,
      authType: "bearer",
    };
  }

  async revokeToken(rawToken: string): Promise<void> {
    await this.pool.query(`DELETE FROM iam.api_sessions WHERE token_hash = $1`, [
      hashToken(rawToken),
    ]);
  }

  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string
  ): Promise<void> {
    if (!currentPassword || !newPassword) {
      throw new ValidationError("Debes ingresar la contraseña actual y la nueva.");
    }
    if (currentPassword === newPassword) {
      throw new ValidationError("La nueva contraseña debe ser diferente a la actual.");
    }
    validatePasswordPolicy(newPassword);

    const res = await this.pool.query<{ password_hash: string; active: boolean }>(
      `SELECT password_hash, active FROM iam.users WHERE id = $1`,
      [userId]
    );
    const row = res.rows[0];
    if (!row || !row.active) {
      throw new NotFoundError("Usuario no encontrado o inactivo.");
    }
    const valid = await verifyPassword(currentPassword, row.password_hash);
    if (!valid) {
      throw new AuthenticationError("La contraseña actual es incorrecta.", "AUTH_INVALID_CURRENT_PASSWORD");
    }

    const nextHash = await hashPassword(newPassword);
    await this.pool.query(
      `UPDATE iam.users
       SET password_hash = $1, must_change_password = false
       WHERE id = $2`,
      [nextHash, userId]
    );
  }

  async verifyApiKey(rawKey: string): Promise<AuthenticatedPrincipal | null> {
    const keyHash = hashToken(rawKey);
    const res = await this.pool.query<{ client_name: string; role: string; tenant_id: number }>(
      `UPDATE iam.api_keys
       SET last_used = now()
       WHERE key_hash = $1 AND active = true
       RETURNING client_name, role, tenant_id`,
      [keyHash]
    );
    const row = res.rows[0];
    if (!row || !isValidUserRole(row.role)) return null;
    return {
      userId: 0,
      tenantId: Number(row.tenant_id),
      username: `apikey:${row.client_name}`,
      role: row.role,
      nombre: row.client_name,
      email: "",
      authType: "api_key",
    };
  }

  async listUsers(
    tenantIdOrInput: number | { actorRole: UserRole; tenantId?: number | null }
  ): Promise<UserSummary[]> {
    const actorRole =
      typeof tenantIdOrInput === "number" ? "administrador" : tenantIdOrInput.actorRole;
    const tenantId =
      typeof tenantIdOrInput === "number" ? tenantIdOrInput : tenantIdOrInput.tenantId ?? null;

    const isUniversalMaster = actorRole === "master" || actorRole === "superadmin";
    const sql = isUniversalMaster
      ? tenantId !== null
        ? `SELECT id, tenant_id, username, role, active, must_change_password, nombre, email
           FROM iam.users
           WHERE tenant_id = $1
           ORDER BY id ASC`
        : `SELECT id, tenant_id, username, role, active, must_change_password, nombre, email
           FROM iam.users
           ORDER BY id ASC`
      : `SELECT id, tenant_id, username, role, active, must_change_password, nombre, email
         FROM iam.users
         WHERE tenant_id = $1 AND role NOT IN ('master', 'superadmin')
         ORDER BY id ASC`;

    const params = isUniversalMaster && tenantId === null ? [] : [tenantId ?? 1];
    const res = await this.pool.query<{
      id: number;
      tenant_id: number | null;
      username: string;
      role: UserRole;
      active: boolean;
      must_change_password: boolean;
      nombre: string;
      email: string;
    }>(sql, params);
    return res.rows.map((r) => ({
      id: Number(r.id),
      tenantId: r.tenant_id !== null ? Number(r.tenant_id) : null,
      username: r.username,
      role: r.role,
      active: r.active,
      mustChangePassword: r.must_change_password,
      nombre: r.nombre,
      email: r.email,
    }));
  }

  async createUser(input: {
    tenantId: number;
    username: string;
    password: string;
    role: string;
    nombre?: string;
    email?: string;
    actorRole: UserRole;
  }): Promise<UserSummary> {
    const username = input.username.trim();
    if (!username) throw new ValidationError("El nombre de usuario es obligatorio.");
    if (!isValidUserRole(input.role) || input.role === "superadmin") {
      throw new ValidationError(`Rol inválido: '${input.role}'.`);
    }
    if (input.actorRole === "master" && input.role !== "administrador") {
      throw new ForbiddenError(
        "El usuario master universal solo puede crear cuentas con rol 'administrador'."
      );
    }
    if (input.role === "master" && input.actorRole !== "superadmin") {
      throw new ForbiddenError("Ningún rol puede crear cuentas 'master' adicionales.");
    }
    if (!Number.isFinite(input.tenantId) || input.tenantId < 1) {
      throw new ValidationError("Debes seleccionar una empresa válida para el usuario.");
    }
    validatePasswordPolicy(input.password);
    const passwordHash = await hashPassword(input.password);

    const res = await this.pool.query<{
      id: number;
      tenant_id: number | null;
      username: string;
      role: UserRole;
      active: boolean;
      must_change_password: boolean;
      nombre: string;
      email: string;
    }>(
      `INSERT INTO iam.users (tenant_id, username, password_hash, role, nombre, email)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, tenant_id, username, role, active, must_change_password, nombre, email`,
      [input.tenantId, username, passwordHash, input.role, (input.nombre ?? "").trim(), (input.email ?? "").trim()]
    );
    const r = res.rows[0];
    if (!r) throw new NotFoundError("No se pudo crear el usuario.");
    return {
      id: Number(r.id),
      tenantId: r.tenant_id !== null ? Number(r.tenant_id) : null,
      username: r.username,
      role: r.role,
      active: r.active,
      mustChangePassword: r.must_change_password,
      nombre: r.nombre,
      email: r.email,
    };
  }

  async setUserActive(input: {
    tenantId: number | null;
    userId: number;
    active: boolean;
    actorUserId: number;
    actorRole: UserRole;
  }): Promise<UserSummary> {
    const userId = Math.trunc(Number(input.userId));
    if (!Number.isFinite(userId) || userId < 1) {
      throw new ValidationError("Identificador de usuario inválido.");
    }
    if (!input.active && userId === input.actorUserId) {
      throw new ValidationError("No puedes desactivar tu propia cuenta.");
    }

    const isUniversalMaster = input.actorRole === "master" || input.actorRole === "superadmin";

    return withTransaction(this.pool, async (client) => {
      const curRes = isUniversalMaster
        ? await client.query<{ id: number; role: string }>(
            `SELECT id, role FROM iam.users WHERE id = $1 FOR UPDATE`,
            [userId]
          )
        : await client.query<{ id: number; role: string }>(
            `SELECT id, role FROM iam.users WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
            [input.tenantId, userId]
          );
      const cur = curRes.rows[0];
      if (!cur) throw new NotFoundError(`Usuario #${userId} no encontrado.`);

      if ((cur.role === "master" || cur.role === "superadmin") && !isUniversalMaster) {
        throw new ForbiddenError(
          "Solo una cuenta 'master' puede activar o desactivar otra cuenta master."
        );
      }

      const updRes = await client.query<{
        id: number;
        tenant_id: number | null;
        username: string;
        role: UserRole;
        active: boolean;
        must_change_password: boolean;
        nombre: string;
        email: string;
      }>(
        `UPDATE iam.users
         SET active = $2
         WHERE id = $1
         RETURNING id, tenant_id, username, role, active, must_change_password, nombre, email`,
        [userId, input.active]
      );
      if (!input.active) {
        await client.query(`DELETE FROM iam.api_sessions WHERE user_id = $1`, [userId]);
      }

      const r = updRes.rows[0];
      return {
        id: Number(r.id),
        tenantId: r.tenant_id !== null ? Number(r.tenant_id) : null,
        username: r.username,
        role: r.role,
        active: r.active,
        mustChangePassword: r.must_change_password,
        nombre: r.nombre,
        email: r.email,
      };
    });
  }

  async updateUser(input: {
    tenantId: number | null;
    userId: number;
    actorRole: UserRole;
    nombre?: string;
    email?: string;
    password?: string;
    role?: string;
    targetTenantId?: number;
  }): Promise<UserSummary> {
    const userId = Math.trunc(Number(input.userId));
    if (!Number.isFinite(userId) || userId < 1) {
      throw new ValidationError("Identificador de usuario inválido.");
    }
    const isUniversalMaster = input.actorRole === "master" || input.actorRole === "superadmin";

    let nextPasswordHash: string | null = null;
    if (input.password !== undefined && input.password !== "") {
      validatePasswordPolicy(input.password);
      nextPasswordHash = await hashPassword(input.password);
    }

    if (input.role !== undefined && input.role !== "") {
      if (!isValidUserRole(input.role) || input.role === "superadmin") {
        throw new ValidationError(`Rol inválido: '${input.role}'.`);
      }
      if (input.role === "master" && input.actorRole !== "superadmin") {
        throw new ForbiddenError("No está permitido asignar el rol 'master'.");
      }
      if (input.actorRole === "master" && input.role !== "administrador") {
        throw new ForbiddenError("El usuario master solo puede asignar rol 'administrador'.");
      }
    }

    return withTransaction(this.pool, async (client) => {
      const curRes = isUniversalMaster
        ? await client.query<{ id: number; role: string; tenant_id: number | null }>(
            `SELECT id, role, tenant_id FROM iam.users WHERE id = $1 FOR UPDATE`,
            [userId]
          )
        : await client.query<{ id: number; role: string; tenant_id: number | null }>(
            `SELECT id, role, tenant_id FROM iam.users WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
            [input.tenantId, userId]
          );
      const cur = curRes.rows[0];
      if (!cur) throw new NotFoundError(`Usuario #${userId} no encontrado.`);

      if ((cur.role === "master" || cur.role === "superadmin") && !isUniversalMaster) {
        throw new ForbiddenError("No tienes permiso para modificar una cuenta master.");
      }

      const nextRole =
        input.role && cur.role !== "master" && cur.role !== "superadmin" ? input.role : cur.role;
      const nextTenantId =
        isUniversalMaster &&
        cur.role !== "master" &&
        cur.role !== "superadmin" &&
        input.targetTenantId !== undefined
          ? Math.trunc(Number(input.targetTenantId))
          : cur.tenant_id;

      const updRes = await client.query<{
        id: number;
        tenant_id: number | null;
        username: string;
        role: UserRole;
        active: boolean;
        must_change_password: boolean;
        nombre: string;
        email: string;
      }>(
        `UPDATE iam.users
         SET nombre = COALESCE($2, nombre),
             email = COALESCE($3, email),
             password_hash = COALESCE($4, password_hash),
             role = $5,
             tenant_id = $6,
             updated_at = now()
         WHERE id = $1
         RETURNING id, tenant_id, username, role, active, must_change_password, nombre, email`,
        [
          userId,
          input.nombre !== undefined ? input.nombre.trim() : null,
          input.email !== undefined ? input.email.trim() : null,
          nextPasswordHash,
          nextRole,
          nextTenantId,
        ]
      );
      const r = updRes.rows[0];
      if (!r) throw new NotFoundError(`Usuario #${userId} no encontrado.`);
      return {
        id: Number(r.id),
        tenantId: r.tenant_id !== null ? Number(r.tenant_id) : null,
        username: r.username,
        role: r.role,
        active: r.active,
        mustChangePassword: r.must_change_password,
        nombre: r.nombre,
        email: r.email,
      };
    });
  }

  async deleteUser(input: {
    tenantId: number | null;
    userId: number;
    actorUserId: number;
    actorRole: UserRole;
  }): Promise<{ id: number; username: string }> {
    const userId = Math.trunc(Number(input.userId));
    if (!Number.isFinite(userId) || userId < 1) {
      throw new ValidationError("Identificador de usuario inválido.");
    }
    if (userId === input.actorUserId) {
      throw new ValidationError("No puedes eliminar tu propia cuenta.");
    }
    const isUniversalMaster = input.actorRole === "master" || input.actorRole === "superadmin";

    return withTransaction(this.pool, async (client) => {
      const curRes = isUniversalMaster
        ? await client.query<{ id: number; username: string; role: string }>(
            `SELECT id, username, role FROM iam.users WHERE id = $1 FOR UPDATE`,
            [userId]
          )
        : await client.query<{ id: number; username: string; role: string }>(
            `SELECT id, username, role FROM iam.users WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
            [input.tenantId, userId]
          );
      const cur = curRes.rows[0];
      if (!cur) throw new NotFoundError(`Usuario #${userId} no encontrado.`);

      if (cur.role === "master" || cur.role === "superadmin") {
        throw new ForbiddenError("Las cuentas master/superadmin no pueden eliminarse desde este módulo.");
      }

      await client.query(`DELETE FROM iam.api_sessions WHERE user_id = $1`, [userId]);
      await client.query(`DELETE FROM iam.users WHERE id = $1`, [userId]);
      return { id: Number(cur.id), username: cur.username };
    });
  }

  /**
   * Elimina sesiones expiradas de `iam.api_sessions` según el TTL configurado.
   */
  async purgeExpiredSessions(ttlMinutes = 480): Promise<number> {
    if (!Number.isInteger(ttlMinutes) || ttlMinutes <= 0) {
      throw new ValidationError("ttlMinutes debe ser un entero positivo.");
    }
    const res = await this.pool.query(
      `DELETE FROM iam.api_sessions
       WHERE last_active < now() - ($1::int * interval '1 minute')`,
      [ttlMinutes]
    );
    return res.rowCount ?? 0;
  }
}
