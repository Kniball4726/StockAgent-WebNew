import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resolvePoolSslConfig } from "./db.js";

describe("resolvePoolSslConfig", () => {
  it("omite SSL para conexiones locales", () => {
    assert.equal(resolvePoolSslConfig(true, {}), undefined);
  });

  it("permite activar rejectUnauthorized explícitamente en conexiones remotas", () => {
    const ssl = resolvePoolSslConfig(false, { PG_SSL_REJECT_UNAUTHORIZED: "true" });
    assert.deepEqual(ssl, { rejectUnauthorized: true });
  });

  it("mantiene rejectUnauthorized=false por defecto sin CA explícito", () => {
    const ssl = resolvePoolSslConfig(false, {});
    assert.deepEqual(ssl, { rejectUnauthorized: false });
  });
});
