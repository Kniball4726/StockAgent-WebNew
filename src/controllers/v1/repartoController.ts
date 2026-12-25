import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { buildTenantHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson } from "../../views/apiView.js";

export interface RepartoControllerDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

export function createRepartoController(deps: RepartoControllerDeps) {
  return {
    async listPedidos(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams();
        if (req.principal?.role === "cadete") {
          qs.set("cadeteUsername", req.principal.username);
        } else if (typeof req.query.cadeteUsername === "string" && req.query.cadeteUsername.trim()) {
          qs.set("cadeteUsername", req.query.cadeteUsername.trim());
        }

        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/reparto/orders?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async assign(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/reparto/assign`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            pedidoId: req.body?.pedidoId,
            cadeteUsername: req.body?.cadeteUsername,
            asignadoPor: req.principal?.username ?? "logistica",
            nota: req.body?.nota,
          }),
        });
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "logistica",
            rol: req.principal?.role ?? "logistica",
            accion: "REPARTO_ASIGNADO",
            detalle: `Pedido #${String(req.body?.pedidoId ?? "")} asignado a ${String(req.body?.cadeteUsername ?? "")}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async accept(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/reparto/${encodeURIComponent(id)}/accept`,
          {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({ cadeteUsername: req.principal?.username ?? "" }),
          }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async deliver(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/reparto/${encodeURIComponent(id)}/deliver`,
          {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              cadeteUsername: req.principal?.username ?? "",
              lat: req.body?.lat,
              lng: req.body?.lng,
              accuracyM: req.body?.accuracyM,
              motivoExcepcion: req.body?.motivoExcepcion,
            }),
          }
        );
        if (status === 200) {
          const resBody = body as {
            requiresAuditWarning?: boolean;
            geofenceEstado?: string;
            distanciaMetros?: number | null;
          };
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "cadete",
            rol: "cadete",
            accion: resBody.requiresAuditWarning ? "ENTREGA_FUERA_DE_RADIO" : "ENTREGA_CADETE",
            detalle: `Pedido #${id} (${resBody.geofenceEstado ?? ""}${resBody.distanciaMetros !== null ? `, ${resBody.distanciaMetros}m` : ""})`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async updateLocation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/reparto/location`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            username: req.principal?.username ?? "",
            lat: req.body?.lat,
            lng: req.body?.lng,
            accuracyM: req.body?.accuracyM,
            activo: req.body?.activo,
          }),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async listLocations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/reparto/locations`, {
          headers: buildTenantHeaders(deps.internalSecret, req.principal),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },
  };
}
