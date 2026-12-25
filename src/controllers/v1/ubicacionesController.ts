import type { NextFunction, Response } from "express";
import { proxyTenantJson } from "../../helpers/internalHttp.js";
import type { AuthenticatedRequest } from "../../middleware/auth.js";

export interface UbicacionesControllerDeps {
  inventoryBaseUrl: string;
  internalSecret?: string;
}

export function createUbicacionesController(deps: UbicacionesControllerDeps) {
  return {
    listLocations(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      const qs = new URLSearchParams();
      if (typeof req.query.productCode === "string") qs.set("productCode", req.query.productCode);
      if (typeof req.query.ubicacion === "string") qs.set("ubicacion", req.query.ubicacion);
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.inventoryBaseUrl,
        internalSecret: deps.internalSecret,
        path: `/locations?${qs.toString()}`,
      });
    },

    upsertLocation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.inventoryBaseUrl,
        internalSecret: deps.internalSecret,
        path: "/locations",
        method: "POST",
      });
    },

    transferLocation(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.inventoryBaseUrl,
        internalSecret: deps.internalSecret,
        path: "/locations/transfer",
        method: "POST",
      });
    },

    listLots(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      const qs = new URLSearchParams();
      if (typeof req.query.productCode === "string") qs.set("productCode", req.query.productCode);
      if (typeof req.query.includeExhausted === "string") qs.set("includeExhausted", req.query.includeExhausted);
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.inventoryBaseUrl,
        internalSecret: deps.internalSecret,
        path: `/lots?${qs.toString()}`,
      });
    },

    createLot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.inventoryBaseUrl,
        internalSecret: deps.internalSecret,
        path: "/lots",
        method: "POST",
      });
    },

    consumeLotsFefo(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      return proxyTenantJson(req, res, next, {
        baseUrl: deps.inventoryBaseUrl,
        internalSecret: deps.internalSecret,
        path: "/lots/consume",
        method: "POST",
      });
    },
  };
}
