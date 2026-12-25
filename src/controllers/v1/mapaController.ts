import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { buildTenantHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson } from "../../views/apiView.js";

export interface MapaControllerDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

const DEPOSITO_CENTRAL = {
  nombre: "Depósito Central",
  direccion: "Pasteur 731",
  lat: -34.6025,
  lng: -58.3991,
};

export function createMapaController(deps: MapaControllerDeps) {
  return {
    async getData(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const headers = buildTenantHeaders(deps.internalSecret, req.principal);
        const canSeeGps =
          req.principal?.role === "logistica" || req.principal?.role === "administrador";

        const [clientsRes, gpsRes] = await Promise.all([
          forwardJson(`${deps.ordersBaseUrl}/clients?activeOnly=true`, { headers }),
          canSeeGps
            ? forwardJson(`${deps.ordersBaseUrl}/reparto/locations`, { headers })
            : Promise.resolve({ status: 200, body: { items: [] } }),
        ]);

        const clientes = (clientsRes.body as { items?: unknown[] })?.items ?? [];
        const ubicacionesCadetes = (gpsRes.body as { items?: unknown[] })?.items ?? [];
        sendJson(res, 200, {
          deposito: DEPOSITO_CENTRAL,
          clientes,
          ubicacionesCadetes,
        });
      } catch (err) {
        next(err);
      }
    },

    async updateClientGeocode(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/clients/${encodeURIComponent(id)}/geocode`,
          {
            method: "PATCH",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify(req.body ?? {}),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "CLIENTE_GEOCODIFICADO",
            detalle: `Cliente #${id} actualizado (${String(req.body?.lat ?? "")}, ${String(req.body?.lng ?? "")})`,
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
