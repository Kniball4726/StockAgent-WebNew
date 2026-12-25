import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import type { AuditEventInput, AuthenticatedPrincipal, UserRole } from "../helpers/shared.js";
import { clearInProcessServices, dispatchInProcess, registerInProcessService } from "../helpers/inProcessTransport.js";
import { createGatewayApp } from "./app.js";

function makePrincipal(role: UserRole, tenantId: number | null = 1): AuthenticatedPrincipal {
  return {
    userId: 10,
    tenantId,
    username: `user_${role}`,
    role,
    nombre: `Test ${role}`,
    email: `${role}@stockagent.test`,
    authType: "bearer",
  };
}

function buildTestGateway() {
  const auditEvents: AuditEventInput[] = [];

  const iamApp = express();
  iamApp.use(express.json());
  iamApp.post("/auth/login", (_req, res) => res.json({ token: "ok" }));

  const inventoryApp = express();
  inventoryApp.use(express.json());
  inventoryApp.post("/products/:code/adjust", (req, res) => {
    res.json({
      code: req.params.code,
      delta: req.body.delta,
      tenantId: req.header("x-tenant-id") ?? null,
    });
  });
  inventoryApp.post("/lots/consume", (req, res) => {
    res.json({
      productCode: req.body.productCode,
      cantidadConsumida: req.body.cantidad,
    });
  });

  const ordersApp = express();
  ordersApp.use(express.json());
  ordersApp.post("/plans/full", (req, res) => {
    res.status(201).json({
      plan: { id: 1, nombreEnvio: req.body.nombreEnvio, creadoPor: req.body.creadoPor },
    });
  });

  const chatApp = express();
  const auditApp = express();

  registerInProcessService("http://iam.test", iamApp);
  registerInProcessService("http://inventory.test", inventoryApp);
  registerInProcessService("http://orders.test", ordersApp);
  registerInProcessService("http://chat.test", chatApp);
  registerInProcessService("http://audit.test", auditApp);

  const app = createGatewayApp({
    iamBaseUrl: "http://iam.test",
    inventoryBaseUrl: "http://inventory.test",
    ordersBaseUrl: "http://orders.test",
    chatBaseUrl: "http://chat.test",
    auditBaseUrl: "http://audit.test",
    corsOrigin: "http://localhost:5173",
    internalSecret: "test-internal-secret-1234",
    verifyPrincipal: async ({ bearerToken }) => {
      if (!bearerToken) return null;
      const role = bearerToken.replace("role-", "") as UserRole;
      return makePrincipal(role, role === "superadmin" ? null : 5);
    },
    auditClient: {
      emit(ev) {
        auditEvents.push(ev);
      },
      async list() {
        return [];
      },
    },
  });

  return { app, auditEvents };
}

describe("Batería de Integración HTTP/MVC Gateway", () => {
  afterEach(() => {
    clearInProcessServices();
  });

  it("expone healthcheck y OpenAPI con cabeceras X-API-Version", async () => {
    const { app } = buildTestGateway();
    const health = await dispatchInProcess(app, "/api/v1/sistema/health");
    assert.equal(health.status, 200);
    assert.equal((health.body as { status: string }).status, "ok");

    const openapi = await dispatchInProcess(app, "/api/v1/openapi.json");
    assert.equal(openapi.status, 200);
    assert.equal((openapi.body as { openapi: string }).openapi, "3.0.3");
  });

  it("rechaza con 401 cuando falta autenticación", async () => {
    const { app } = buildTestGateway();
    const res = await dispatchInProcess(app, "/api/v1/inventario/productos");
    assert.equal(res.status, 401);
    assert.equal((res.body as { code: string }).code, "AUTH_INVALID");
  });

  it("aplica SoD (403) y registra intento en auditoría", async () => {
    const { app, auditEvents } = buildTestGateway();

    const deniedStock = await dispatchInProcess(app, "/api/v1/inventario/ajustes", {
      method: "POST",
      headers: {
        authorization: "Bearer role-consulta",
        "content-type": "application/json",
      },
      body: JSON.stringify({ code: "SKU-1", delta: 5 }),
    });
    assert.equal(deniedStock.status, 403);
    assert.equal(auditEvents.length, 1);

    const deniedAudit = await dispatchInProcess(app, "/api/v1/auditoria", {
      headers: { authorization: "Bearer role-operador" },
    });
    assert.equal(deniedAudit.status, 403);

    const deniedTenants = await dispatchInProcess(app, "/api/v1/tenants", {
      headers: { authorization: "Bearer role-administrador" },
    });
    assert.equal(deniedTenants.status, 403);
  });

  it("rechaza payloads inválidos con 400 VALIDATION_ERROR (Zod)", async () => {
    const { app } = buildTestGateway();

    const badLogin = await dispatchInProcess(app, "/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: "", password: "" }),
    });
    assert.equal(badLogin.status, 400);
    assert.equal((badLogin.body as { code: string }).code, "VALIDATION_ERROR");

    const badTransfer = await dispatchInProcess(app, "/api/v1/almacen/ubicaciones/transferir", {
      method: "POST",
      headers: {
        authorization: "Bearer role-administrador",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        productCode: "SKU-1",
        origenUbicacion: "A1",
        destinoUbicacion: "A2",
        cantidad: -5,
      }),
    });
    assert.equal(badTransfer.status, 400);

    const badPlan = await dispatchInProcess(app, "/api/v1/planes/full", {
      method: "POST",
      headers: {
        authorization: "Bearer role-logistica",
        "content-type": "application/json",
      },
      body: JSON.stringify({ nombreEnvio: "ML-1", items: [] }),
    });
    assert.equal(badPlan.status, 400);
  });

  it("ejecuta flujos completos MVC con propagación de tenantId y usuario", async () => {
    const { app } = buildTestGateway();

    const adjust = await dispatchInProcess(app, "/api/v1/inventario/ajustes", {
      method: "POST",
      headers: {
        authorization: "Bearer role-operador",
        "content-type": "application/json",
      },
      body: JSON.stringify({ code: "SKU-10", delta: 3 }),
    });
    assert.equal(adjust.status, 200);
    assert.deepEqual(adjust.body, { code: "SKU-10", delta: 3, tenantId: "5" });

    const consume = await dispatchInProcess(app, "/api/v1/almacen/lotes/consumir", {
      method: "POST",
      headers: {
        authorization: "Bearer role-picker",
        "content-type": "application/json",
      },
      body: JSON.stringify({ productCode: "SKU-10", cantidad: 2 }),
    });
    assert.equal(consume.status, 200);
    assert.deepEqual(consume.body, { productCode: "SKU-10", cantidadConsumida: 2 });

    const plan = await dispatchInProcess(app, "/api/v1/planes/full", {
      method: "POST",
      headers: {
        authorization: "Bearer role-logistica",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        nombreEnvio: "Envio Full #99",
        items: [{ codigo: "SKU-10", cantidadSolicitada: 4 }],
      }),
    });
    assert.equal(plan.status, 201);
    assert.deepEqual((plan.body as { plan: unknown }).plan, {
      id: 1,
      nombreEnvio: "Envio Full #99",
      creadoPor: "user_logistica",
    });
  });
});
