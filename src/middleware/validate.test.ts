import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { ValidationError } from "../helpers/shared.js";
import { validateBody } from "./validate.js";

describe("validateBody middleware (Zod)", () => {
  const schema = z.object({
    username: z.string().trim().min(1),
    cantidad: z.number().int().positive(),
  });

  it("pasa y sanea req.body cuando el payload es válido", () => {
    const mw = validateBody(schema);
    const req = { body: { username: "  admin ", cantidad: 5 } } as never;
    let nextErr: unknown = "not-called";
    mw(req, {} as never, (err?: unknown) => {
      nextErr = err;
    });
    assert.equal(nextErr, undefined);
    assert.deepEqual((req as { body: unknown }).body, { username: "admin", cantidad: 5 });
  });

  it("invoca next(ValidationError) con issues cuando faltan campos o son inválidos", () => {
    const mw = validateBody(schema);
    const req = { body: { username: "", cantidad: -2 } } as never;
    let captured: unknown;
    mw(req, {} as never, (err?: unknown) => {
      captured = err;
    });
    assert.ok(captured instanceof ValidationError);
    assert.equal(captured.statusCode, 400);
    assert.ok(Array.isArray(captured.context.issues));
    assert.equal((captured.context.issues as unknown[]).length, 2);
  });
});
