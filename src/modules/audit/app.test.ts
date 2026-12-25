import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { verifyInternalSecretToken } from "../../helpers/shared.js";

describe("Audit internal secret verification", () => {
  it("rechaza peticiones sin token válido cuando hay secreto configurado", () => {
    assert.equal(verifyInternalSecretToken("super-secret", undefined, "production"), false);
    assert.equal(verifyInternalSecretToken("super-secret", "wrong", "production"), false);
    assert.equal(verifyInternalSecretToken("super-secret", "super-secret", "production"), true);
  });

  it("exige secreto configurado en producción aunque esté vacío", () => {
    assert.equal(verifyInternalSecretToken("", undefined, "production"), false);
    assert.equal(verifyInternalSecretToken("", undefined, "development"), true);
  });
});
