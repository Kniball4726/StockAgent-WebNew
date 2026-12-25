import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { ForbiddenError } from "../helpers/shared.js";
import { parseCorsOrigins } from "../server/app.js";
import { createAuditedRoleGuard, requireExactRoles, type AuthenticatedRequest } from "./auth.js";
import type { Response } from "express";

describe("Gateway SoD requireExactRoles", () => {
  it("permite acceso cuando el rol coincide", () => {
    const middleware = requireExactRoles("logistica");
    const req = {
      principal: {
        userId: 1,
        username: "log1",
        role: "logistica",
        nombre: "Logística",
        email: "",
        authType: "bearer",
      },
    } as AuthenticatedRequest;

    let capturedErr: unknown = null;
    middleware(req, {} as Response, (err?: unknown) => {
      capturedErr = err ?? null;
    });
    assert.equal(capturedErr, null);
  });

  it("rechaza con ForbiddenError (403) cuando otro rol intenta mutar", () => {
    const middleware = requireExactRoles("logistica");
    const req = {
      principal: {
        userId: 2,
        username: "admin1",
        role: "administrador",
        nombre: "Admin",
        email: "",
        authType: "bearer",
      },
    } as AuthenticatedRequest;

    let capturedErr: unknown = null;
    middleware(req, {} as Response, (err?: unknown) => {
      capturedErr = err ?? null;
    });
    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(capturedErr.statusCode, 403);
  });

  it("registra evento de auditoría cuando createAuditedRoleGuard deniega por SoD", () => {
    const events: Array<{ accion: string; usuario: string }> = [];
    const guard = createAuditedRoleGuard((ev) => events.push(ev))("master");
    const req = {
      originalUrl: "/api/v1/auditoria",
      ip: "127.0.0.1",
      principal: {
        userId: 3,
        username: "op1",
        role: "operador",
        nombre: "Operador",
        email: "",
        authType: "bearer",
      },
    } as AuthenticatedRequest;

    let capturedErr: unknown = null;
    guard(req, {} as Response, (err?: unknown) => {
      capturedErr = err ?? null;
    });
    assert.ok(capturedErr instanceof ForbiddenError);
    assert.equal(events.length, 1);
    assert.equal(events[0]?.accion, "ACCESO_DENEGADO_SOD");
    assert.equal(events[0]?.usuario, "op1");
  });

  it("parseCorsOrigins soporta múltiples orígenes separados por coma", () => {
    assert.equal(parseCorsOrigins("http://localhost:5173"), "http://localhost:5173");
    assert.deepEqual(
      parseCorsOrigins("http://localhost:5173, https://app.stockagent.com"),
      ["http://localhost:5173", "https://app.stockagent.com"]
    );
  });
});
