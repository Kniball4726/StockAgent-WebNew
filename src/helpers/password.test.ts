import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
  validatePasswordPolicy,
  generateSessionToken,
  hashToken,
} from "./password.js";

describe("IAM password & token security", () => {
  it("genera y verifica hashes PBKDF2-HMAC-SHA256 en formato compatible con escritorio", async () => {
    const hash = await hashPassword("ClaveSegura123!", 10_000);
    assert.match(hash, /^pbkdf2:sha256:10000\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
    assert.equal(await verifyPassword("ClaveSegura123!", hash), true);
    assert.equal(await verifyPassword("ClaveIncorrecta", hash), false);
  });

  it("exige mínimo 10 caracteres en la política de contraseñas", () => {
    assert.throws(() => validatePasswordPolicy("corta123"), /al menos 10 caracteres/);
    assert.doesNotThrow(() => validatePasswordPolicy("Valida12345"));
  });

  it("genera tokens de sesión cuyo hash SHA-256 es determinista", () => {
    const { rawToken, tokenHash } = generateSessionToken();
    assert.ok(rawToken.length >= 32);
    assert.equal(tokenHash, hashToken(rawToken));
  });
});
