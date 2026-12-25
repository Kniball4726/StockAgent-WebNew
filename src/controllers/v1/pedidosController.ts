import type { NextFunction, Response } from "express";
import type { AuthenticatedPrincipal } from "../../helpers/shared.js";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { buildTenantHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson } from "../../views/apiView.js";

export interface PedidosControllerDeps {
  ordersBaseUrl: string;
  inventoryBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

export function createPedidosController(deps: PedidosControllerDeps) {
  const compensateReservation = async (
    notaPedido: string,
    principal: AuthenticatedPrincipal | undefined
  ) => {
    await forwardJson(`${deps.inventoryBaseUrl}/reservations/release`, {
      method: "POST",
      headers: buildTenantHeaders(deps.internalSecret, principal, { "content-type": "application/json" }),
      body: JSON.stringify({ referenciaTipo: "pedido", referenciaId: notaPedido }),
    }).catch((errComp) => {
      console.error("[gateway:saga] Falló compensación de reserva para", notaPedido, errComp);
    });
  };

  return {
    async listClients(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams();
        if (typeof req.query.search === "string") qs.set("search", req.query.search);
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/clients?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async createClient(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/clients`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify(req.body ?? {}),
        });
        if (status === 201) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "CLIENTE_CREADO",
            detalle: `Cliente creado: ${String(req.body?.nombre ?? "")}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async listOrders(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams();
        if (typeof req.query.search === "string") qs.set("search", req.query.search);
        if (typeof req.query.estadoCiclo === "string") qs.set("estadoCiclo", req.query.estadoCiclo);
        if (typeof req.query.limit === "string") qs.set("limit", req.query.limit);
        if (typeof req.query.offset === "string") qs.set("offset", req.query.offset);

        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/orders?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async getOrder(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/orders/${encodeURIComponent(String(req.params.id ?? ""))}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async createOrder(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      const notaPedido = String(req.body?.notaPedido ?? "").trim();
      const items = Array.isArray(req.body?.items) ? req.body.items : [];
      const shouldReserve = req.body?.reservarStock !== false && items.length > 0 && notaPedido !== "";
      let reservedInInventory = false;

      try {
        if (shouldReserve) {
          const resInv = await forwardJson(`${deps.inventoryBaseUrl}/reservations/reserve`, {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              referenciaTipo: "pedido",
              referenciaId: notaPedido,
              items: items.map((i: { codigo?: string; cantidad?: number }) => ({
                code: String(i.codigo ?? ""),
                cantidad: Number(i.cantidad ?? 0),
              })),
              usuario: req.principal?.username ?? "sistema",
              nota: `Pedido #${notaPedido}`,
            }),
          });
          if (resInv.status !== 200) {
            sendJson(res, resInv.status, resInv.body);
            return;
          }
          reservedInInventory = true;
        }

        const resOrd = await forwardJson(`${deps.ordersBaseUrl}/orders`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            ...req.body,
            armador: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            estadoCiclo: shouldReserve ? "reservado" : (req.body?.estadoCiclo ?? "armado"),
          }),
        });

        if (resOrd.status !== 201 && reservedInInventory) {
          await compensateReservation(notaPedido, req.principal);
        } else if (resOrd.status === 201) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "PEDIDO_CREADO",
            detalle: `Pedido #${notaPedido} (${String(req.body?.cliente ?? "")})`,
            ipOrigen: req.ip ?? null,
          });
        }

        sendJson(res, resOrd.status, resOrd.body);
      } catch (err) {
        if (reservedInInventory) {
          await compensateReservation(notaPedido, req.principal);
        }
        next(err);
      }
    },

    async transitionState(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.ordersBaseUrl}/orders/${encodeURIComponent(id)}/state`,
          {
            method: "POST",
            headers: buildTenantHeaders(deps.internalSecret, req.principal, {
              "content-type": "application/json",
            }),
            body: JSON.stringify({
              estadoNuevo: req.body?.estadoNuevo,
              motivo: req.body?.motivo,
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
            accion: "PEDIDO_ESTADO_ACTUALIZADO",
            detalle: `Pedido #${id} -> ${String(req.body?.estadoNuevo ?? "")}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async listShipments(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = encodeURIComponent(String(req.params.id ?? ""));
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/orders/${id}/shipments`, {
          headers: buildTenantHeaders(deps.internalSecret, req.principal),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async createShipment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = encodeURIComponent(String(req.params.id ?? ""));
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/orders/${id}/shipments`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({ ...req.body, usuario: req.principal?.username ?? "sistema" }),
        });
        if (status === 201) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "ENVIO_PARCIAL_CREADO",
            detalle: `Envío parcial creado en pedido #${id}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async listRma(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = encodeURIComponent(String(req.params.id ?? ""));
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/orders/${id}/rma`, {
          headers: buildTenantHeaders(deps.internalSecret, req.principal),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async createRma(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = encodeURIComponent(String(req.params.id ?? ""));
        const { status, body } = await forwardJson(`${deps.ordersBaseUrl}/orders/${id}/rma`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            ...req.body,
            usuario: req.principal?.username ?? "administrador",
            role: req.principal?.role ?? "",
          }),
        });

        if (status === 201) {
          const vendibles =
            (body as { vendiblesPorSku?: Array<{ code: string; delta: number }> })?.vendiblesPorSku ??
            [];
          for (const item of vendibles) {
            await forwardJson(
              `${deps.inventoryBaseUrl}/products/${encodeURIComponent(item.code)}/adjust`,
              {
                method: "POST",
                headers: buildTenantHeaders(deps.internalSecret, req.principal, {
                  "content-type": "application/json",
                }),
                body: JSON.stringify({
                  delta: item.delta,
                  movementType: "reingreso_rma",
                  usuario: req.principal?.username ?? "administrador",
                  detalle: `RMA pedido #${id}`,
                }),
              }
            ).catch((errInv) => {
              console.error("[gateway:rma] Falló reingreso vendible SKU", item.code, errInv);
            });
          }
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "administrador",
            rol: "administrador",
            accion: "RMA_INSPECCIONADA",
            detalle: `Inspección RMA registrada en pedido #${id}`,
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
