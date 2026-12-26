import type { NextFunction, Response } from "express";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { buildTenantHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson } from "../../views/apiView.js";

export interface InventarioControllerDeps {
  inventoryBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

export function createInventarioController(deps: InventarioControllerDeps) {
  return {
    async listProducts(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams();
        if (typeof req.query.search === "string") qs.set("search", req.query.search);
        if (typeof req.query.limit === "string") qs.set("limit", req.query.limit);
        if (typeof req.query.offset === "string") qs.set("offset", req.query.offset);
        if (typeof req.query.activeOnly === "string") qs.set("activeOnly", req.query.activeOnly);

        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/products?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async getProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/products/${encodeURIComponent(String(req.params.code ?? ""))}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async listMovements(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams();
        if (typeof req.query.productCode === "string") qs.set("productCode", req.query.productCode);
        if (typeof req.query.limit === "string") qs.set("limit", req.query.limit);

        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/movements?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async adjust(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const code = String(req.body?.code ?? "").trim();
        const delta = Number(req.body?.delta ?? 0);
        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/products/${encodeURIComponent(code)}/adjust`,
          {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              delta,
              movementType: req.body?.movementType,
              usuario: req.principal?.username ?? "sistema",
              detalle: req.body?.detalle,
            }),
          }
        );

        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "AJUSTE_STOCK",
            detalle: `Ajuste ${delta > 0 ? `+${delta}` : delta} en SKU ${code}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async reserve(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/reservations/reserve`,
          {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              ...req.body,
              usuario: req.principal?.username ?? "sistema",
            }),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "RESERVA_STOCK",
            detalle: `Reserva ${String(req.body?.referenciaTipo ?? "pedido")}:${String(req.body?.referenciaId ?? "")}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async release(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/reservations/release`,
          {
            method: "POST",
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
            accion: "LIBERACION_RESERVA",
            detalle: `Liberación ${String(req.body?.referenciaTipo ?? "pedido")}:${String(req.body?.referenciaId ?? "")}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async createProduct(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.inventoryBaseUrl}/products`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            ...(req.body ?? {}),
            usuario: req.principal?.username ?? "sistema",
          }),
        });
        if (status === 201) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "PRODUCTO_CREADO",
            detalle: `Alta SKU ${String(req.body?.code ?? "")} (${String(req.body?.name ?? "")})`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async listFormasIngreso(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams();
        if (typeof req.query.includeInactive === "string") {
          qs.set("includeInactive", req.query.includeInactive);
        }
        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/formas-ingreso?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async upsertFormaIngreso(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.inventoryBaseUrl}/formas-ingreso`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify(req.body ?? {}),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async setFormaIngresoStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = encodeURIComponent(String(req.params.id ?? ""));
        const { status, body } = await forwardJson(
          `${deps.inventoryBaseUrl}/formas-ingreso/${id}/status`,
          {
            method: "PATCH",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify(req.body ?? {}),
          }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },
  };
}
