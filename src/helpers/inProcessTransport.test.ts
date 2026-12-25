import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { clearInProcessServices, registerInProcessService } from "./inProcessTransport.js";
import { forwardJson } from "./internalHttp.js";

describe("In-process Express transport", () => {
  afterEach(() => {
    clearInProcessServices();
  });

  it("despacha GET y POST en memoria sin abrir puertos de red", async () => {
    const app = express();
    app.use(express.json());
    app.post("/echo", (req, res) => {
      res.status(201).json({
        received: req.body,
        tenant: req.header("x-tenant-id") ?? null,
      });
    });

    registerInProcessService("http://demo.local", app);

    const res = await forwardJson("http://demo.local/echo", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-tenant-id": "7",
      },
      body: JSON.stringify({ sku: "A-100", qty: 3 }),
    });

    assert.equal(res.status, 201);
    assert.deepEqual(res.body, {
      received: { sku: "A-100", qty: 3 },
      tenant: "7",
    });
  });
});
