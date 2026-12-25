import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildOpenApiSpec } from "./openapi.js";

describe("Gateway OpenAPI 3.0 contract", () => {
  it("expone especificación 3.0.3 con securitySchemes y rutas principales", () => {
    const spec = buildOpenApiSpec() as {
      openapi: string;
      components: { securitySchemes: Record<string, unknown> };
      paths: Record<string, unknown>;
    };
    assert.equal(spec.openapi, "3.0.3");
    assert.ok(spec.components.securitySchemes.BearerAuth);
    assert.ok(spec.components.securitySchemes.ApiKeyAuth);

    for (const p of [
      "/api/v1/auth/login",
      "/api/v1/tenants",
      "/api/v1/auditoria",
      "/api/v1/inventario/productos",
      "/api/v1/pedidos",
      "/api/v1/backorders",
      "/api/v1/despacho/local",
      "/api/v1/reparto/pedidos",
      "/api/v1/mapa/datos",
      "/api/v1/chat/mensajes",
    ]) {
      assert.ok(spec.paths[p], `Falta path OpenAPI: ${p}`);
    }
  });
});
