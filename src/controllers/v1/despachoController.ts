import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { buildTenantHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson } from "../../views/apiView.js";

export interface DespachoControllerDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

export function createDespachoController(deps: DespachoControllerDeps) {
  return {
    async listLocal(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams();
        if (typeof req.query.limit === "string") qs.set("limit", req.query.limit);
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/dispatch/local?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async scanBulto(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/dispatch/${encodeURIComponent(id)}/scan-bulto`,
          {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              bultoNum: req.body?.bultoNum,
              usuario: req.principal?.username ?? "sistema",
              role: req.principal?.role ?? "",
            }),
          }
        );
        if (status === 403) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "ACCESO_DESPACHO_DENEGADO",
            detalle: `Despachador bloqueado en escaneo de pedido #${id}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async confirm(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/dispatch/${encodeURIComponent(id)}/confirm`,
          {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              estadoDestino: req.body?.estadoDestino,
              usuario: req.principal?.username ?? "sistema",
              role: req.principal?.role ?? "",
            }),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "DESPACHO_LOCAL",
            detalle: `Despacho local confirmado para pedido #${id}`,
            ipOrigen: req.ip ?? null,
          });
        } else if (status === 403) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "ACCESO_DESPACHO_DENEGADO",
            detalle: `Despachador bloqueado en confirmación de pedido #${id}`,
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
