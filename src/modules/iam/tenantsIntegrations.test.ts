import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { ValidationError } from "../../helpers/shared.js";
import { TenantsRepository } from "./tenantsRepository.js";

describe("TenantsRepository · Integraciones por Empresa", () => {
  it("devuelve valores por defecto sin secretos cuando aún no hay fila", async () => {
    const pool = { query: async () => ({ rows: [] }) } as unknown as Pool;
    const repo = new TenantsRepository(pool);
    const cfg = await repo.getTenantIntegrations(2);
    assert.equal(cfg.tenantId, 2);
    assert.equal(cfg.smtpPort, 587);
    assert.equal(cfg.smtpPassConfigured, false);
    assert.equal(cfg.mlSecretConfigured, false);
  });

  it("rechaza coordenadas de depósito fuera de rango", async () => {
    const pool = {} as unknown as Pool;
    const repo = new TenantsRepository(pool);
    await assert.rejects(
      () => repo.upsertTenantIntegrations(1, { depositoLat: 120 }),
      ValidationError
    );
  });
});
