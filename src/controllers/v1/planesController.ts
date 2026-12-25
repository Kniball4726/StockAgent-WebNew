import type { NextFunction, Response } from "express";
import { proxyTenantJson } from "../../helpers/internalHttp.js";
import type { AuthenticatedRequest } from "../../middleware/auth.js";

export interface PlanesControllerDeps {
  ordersBaseUrl: string;
  internalSecret?: string;
}

export function createPlanesController(deps: PlanesControllerDeps) {
  const forward = (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
    path: string,
    method: "GET" | "POST" | "PATCH" = "GET",
    extraBody?: Record<string, unknown>
  ) =>
    proxyTenantJson(req, res, next, {
      baseUrl: deps.ordersBaseUrl,
      internalSecret: deps.internalSecret,
      path,
      method,
      body: method === "GET" ? undefined : { ...(req.body ?? {}), ...(extraBody ?? {}) },
    });

  return {
    listFull: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(req, res, next, "/plans/full"),
    getFull: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(req, res, next, `/plans/full/${encodeURIComponent(String(req.params.id ?? ""))}`),
    createFull: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(req, res, next, "/plans/full", "POST", { creadoPor: req.principal?.username ?? "sistema" }),
    progressFullItem: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(
        req,
        res,
        next,
        `/plans/full/${encodeURIComponent(String(req.params.id ?? ""))}/items/${encodeURIComponent(String(req.params.itemId ?? ""))}`,
        "PATCH",
        { picker: req.principal?.username ?? "sistema" }
      ),
    closeFull: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(
        req,
        res,
        next,
        `/plans/full/${encodeURIComponent(String(req.params.id ?? ""))}/cierre`,
        "POST",
        { picker: req.principal?.username ?? "sistema" }
      ),
    listFabrica: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(req, res, next, "/plans/fabrica"),
    getFabrica: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(req, res, next, `/plans/fabrica/${encodeURIComponent(String(req.params.id ?? ""))}`),
    createFabrica: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(req, res, next, "/plans/fabrica", "POST", { creadoPor: req.principal?.username ?? "sistema" }),
    progressFabricaItem: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(
        req,
        res,
        next,
        `/plans/fabrica/${encodeURIComponent(String(req.params.id ?? ""))}/items/${encodeURIComponent(String(req.params.itemId ?? ""))}`,
        "PATCH",
        { picker: req.principal?.username ?? "sistema" }
      ),
    closeFabrica: (req: AuthenticatedRequest, res: Response, next: NextFunction) =>
      forward(
        req,
        res,
        next,
        `/plans/fabrica/${encodeURIComponent(String(req.params.id ?? ""))}/cierre`,
        "POST",
        { picker: req.principal?.username ?? "sistema" }
      ),
  };
}
