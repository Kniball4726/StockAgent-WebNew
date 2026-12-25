import type { NextFunction, Response } from "express";
import type { AuditClient } from "../../helpers/auditClient.js";
import { proxyTenantJson } from "../../helpers/internalHttp.js";
import type { AuthenticatedRequest } from "../../middleware/auth.js";

export interface BackordersControllerDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

export function createBackordersController(deps: BackordersControllerDeps) {
  return {
    list(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      const qs = new URLSearchParams();
      if (typeof req.query.estado === "string") qs.set("estado", req.query.estado);
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.ordersBaseUrl,
        internalSecret: deps.internalSecret,
        path: `/backorders?${qs.toString()}`,
      });
    },

    register(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.ordersBaseUrl,
        internalSecret: deps.internalSecret,
        path: "/backorders",
        method: "POST",
      });
    },

    allocateFifo(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.ordersBaseUrl,
        internalSecret: deps.internalSecret,
        path: "/backorders/allocate-fifo",
        method: "POST",
        body: {
          productCode: req.body?.productCode,
          cantidadDisponible: req.body?.cantidadDisponible,
          usuario: req.principal?.username ?? "sistema",
        },
      });
    },

    updateEta(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      const id = encodeURIComponent(String(req.params.id ?? ""));
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.ordersBaseUrl,
        internalSecret: deps.internalSecret,
        path: `/backorders/${id}/eta`,
        method: "PATCH",
      });
    },
  };
}
