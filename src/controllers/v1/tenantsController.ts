import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { buildInternalHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson } from "../../views/apiView.js";

export interface TenantsControllerDeps {
  iamBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

export function createTenantsController(deps: TenantsControllerDeps) {
  return {
    async listPublic(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.iamBaseUrl}/tenants/public`, {
          headers: buildInternalHeaders(deps.internalSecret),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.iamBaseUrl}/tenants`, {
          headers: buildInternalHeaders(deps.internalSecret, {
            "x-actor-role": req.principal?.role ?? "",
          }),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async create(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.iamBaseUrl}/tenants`, {
          method: "POST",
          headers: buildInternalHeaders(deps.internalSecret, {
            "content-type": "application/json",
            "x-actor-role": req.principal?.role ?? "",
          }),
          body: JSON.stringify(req.body ?? {}),
        });
        if (status === 201) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "superadmin",
            rol: req.principal?.role ?? "superadmin",
            accion: "TENANT_CREADO",
            detalle: `Empresa creada: ${String(req.body?.slug ?? "")} (${String(req.body?.nombre ?? "")})`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async update(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.iamBaseUrl}/tenants/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            headers: buildInternalHeaders(deps.internalSecret, {
              "content-type": "application/json",
              "x-actor-role": req.principal?.role ?? "",
            }),
            body: JSON.stringify({ nombre: String(req.body?.nombre ?? "") }),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "superadmin",
            rol: req.principal?.role ?? "superadmin",
            accion: "TENANT_ACTUALIZADO",
            detalle: `Empresa #${id} renombrada a ${String(req.body?.nombre ?? "")}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async setStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.iamBaseUrl}/tenants/${encodeURIComponent(id)}/status`,
          {
            method: "PATCH",
            headers: buildInternalHeaders(deps.internalSecret, {
              "content-type": "application/json",
              "x-actor-role": req.principal?.role ?? "",
            }),
            body: JSON.stringify({ activo: Boolean(req.body?.activo) }),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "superadmin",
            rol: req.principal?.role ?? "superadmin",
            accion: "TENANT_ESTADO_ACTUALIZADO",
            detalle: `Empresa #${id} activo=${String(Boolean(req.body?.activo))}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },
  };
}
