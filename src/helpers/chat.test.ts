import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { classifyBotIntent } from "./chat.js";

describe("Chatbot SoD intent engine", () => {
  it("resuelve intención permitida para el rol", () => {
    const res = classifyBotIntent("como veo el stock disponible", "operador");
    assert.equal(res.intencion, "consultar_stock");
    assert.equal(res.resultado, "resuelta");
    assert.equal(res.handoffSugerido, false);
  });

  it("bloquea por SoD cuando cadete pregunta por auditoría o stock", () => {
    const resAudit = classifyBotIntent("exportar csv de auditoria forense", "cadete");
    assert.equal(resAudit.resultado, "denegada_sod");
    assert.equal(resAudit.handoffSugerido, true);

    const resStock = classifyBotIntent("ajustar stock", "cadete");
    assert.equal(resStock.resultado, "denegada_sod");
  });
});
