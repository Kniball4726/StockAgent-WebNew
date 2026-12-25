import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool, PoolClient } from "pg";
import { ForbiddenError } from "../../helpers/shared.js";
import { hashPassword } from "../../helpers/password.js";
import { IamRepository } from "./iamRepository.js";

describe("IamRepository multi-tenant", () => {
  it("rechaza con 403 TENANT_DISABLED cuando la empresa está suspendida", async () => {
    const pwHash = await hashPassword("ClaveValida123!", 1_000);
    const client = {
      query: async (sql: string) => {
        if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
        if (sql.includes("FROM iam.login_attempts")) return { rows: [] };
        if (sql.includes("FROM iam.users")) {
          return {
            rows: [
              {
                id: 10,
                tenant_id: 2,
                tenant_activo: false,
                username: "op_acme",
                password_hash: pwHash,
                role: "operador",
                active: true,
                must_change_password: false,
                nombre: "Op",
                email: "",
              },
            ],
          };
        }
        return { rows: [] };
      },
      release: () => undefined,
    } as unknown as PoolClient;

    const pool = { connect: async () => client } as unknown as Pool;
    const repo = new IamRepository(pool);
    await assert.rejects(
      () => repo.authenticate("op_acme", "ClaveValida123!", "acme"),
      (err) => err instanceof ForbiddenError && err.code === "TENANT_DISABLED"
    );
  });

  it("impide que administrador desactive una cuenta master", async () => {
    const client = {
      query: async (sql: string) => {
        if (sql === "BEGIN" || sql === "COMMIT" || sql === "ROLLBACK") return { rows: [] };
        if (sql.includes("FROM iam.users")) return { rows: [{ id: 1, role: "master" }] };
        return { rows: [] };
      },
      release: () => undefined,
    } as unknown as PoolClient;

    const pool = { connect: async () => client } as unknown as Pool;
    const repo = new IamRepository(pool);
    await assert.rejects(
      () =>
        repo.setUserActive({
          tenantId: 1,
          userId: 1,
          active: false,
          actorUserId: 2,
          actorRole: "administrador",
        }),
      ForbiddenError
    );
  });

  it("purga sesiones expiradas y retorna el conteo eliminado", async () => {
    const pool = {
      query: async (sql: string, params?: unknown[]) => {
        assert.ok(sql.includes("DELETE FROM iam.api_sessions"));
        assert.deepEqual(params, [480]);
        return { rowCount: 3 };
      },
    } as unknown as Pool;
    const repo = new IamRepository(pool);
    const deleted = await repo.purgeExpiredSessions(480);
    assert.equal(deleted, 3);
  });
});
