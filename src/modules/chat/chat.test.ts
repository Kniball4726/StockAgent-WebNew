import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { ValidationError } from "../../helpers/shared.js";
import { ChatRepository } from "./chatRepository.js";

describe("ChatRepository", () => {
  it("rechaza mensajes vacíos", async () => {
    const repo = new ChatRepository({} as Pool);
    await assert.rejects(
      () => repo.sendMessage({ emisor: "op1", mensaje: "   " }),
      ValidationError
    );
  });
});
