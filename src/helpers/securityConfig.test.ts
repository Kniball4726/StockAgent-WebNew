import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assertProductionSecurityConfig } from "./audit.js";

describe("assertProductionSecurityConfig", () => {
  it("no falla fuera de producción aunque falte INTERNAL_SERVICE_SECRET", () => {
    assert.doesNotThrow(() => assertProductionSecurityConfig({ NODE_ENV: "development" }));
  });

  it("falla en producción si INTERNAL_SERVICE_SECRET falta o es corto", () => {
    assert.throws(
      () => assertProductionSecurityConfig({ NODE_ENV: "production", INTERNAL_SERVICE_SECRET: "" }),
      /INTERNAL_SERVICE_SECRET/
    );
    assert.throws(
      () => assertProductionSecurityConfig({ NODE_ENV: "production", INTERNAL_SERVICE_SECRET: "short" }),
      /INTERNAL_SERVICE_SECRET/
    );
  });

  it("permite arranque en producción con secreto >= 16 caracteres", () => {
    assert.doesNotThrow(() =>
      assertProductionSecurityConfig({
        NODE_ENV: "production",
        INTERNAL_SERVICE_SECRET: "0123456789abcdef_secret",
      })
    );
  });
});
