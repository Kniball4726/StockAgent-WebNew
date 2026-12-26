import type { NextFunction, Request, Response } from "express";
import type { UserRole } from "../../helpers/shared.js";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import type { AuditClient } from "../../helpers/auditClient.js";
import { buildInternalHeaders, buildTenantHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson, sendNoContent } from "../../views/apiView.js";

export interface AuthControllerDeps {
  iamBaseUrl: string;
  internalSecret?: string;
  auditClient: AuditClient;
}

export function createAuthController(deps: AuthControllerDeps) {
  return {
    async login(req: Request, res: Response, next: NextFunction) {
      try {
        const username = String(req.body?.username ?? "").trim();
        const { status, body } = await forwardJson(`${deps.iamBaseUrl}/auth/login`, {
          method: "POST",
          headers: buildInternalHeaders(deps.internalSecret, { "content-type": "application/json" }),
          body: JSON.stringify(req.body ?? {}),
        });

        if (status === 200) {
          const user = (body as { user?: { role?: UserRole; tenantId?: number | null } })?.user;
          deps.auditClient.emit({
            tenantId: user?.tenantId ?? 1,
            usuario: username || "desconocido",
            rol: user?.role ?? "",
            accion: "LOGIN_OK",
            detalle: "Inicio de sesión exitoso en StockAgent Web.",
            ipOrigen: req.ip ?? null,
          });
        } else if (status === 429) {
          deps.auditClient.emit({
            usuario: username || "desconocido",
            accion: "LOGIN_BLOQUEADO",
            detalle: "Cuenta bloqueada temporalmente por intentos fallidos.",
            ipOrigen: req.ip ?? null,
          });
        } else if (status === 401 || status === 403) {
          deps.auditClient.emit({
            usuario: username || "desconocido",
            accion: "LOGIN_FALLIDO",
            detalle: `Intento de login rechazado (HTTP ${status}).`,
            ipOrigen: req.ip ?? null,
          });
        }

        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async logout(req: Request, res: Response, next: NextFunction) {
      try {
        const auth = req.header("authorization") ?? "";
        const upstream = await fetch(`${deps.iamBaseUrl}/auth/logout`, {
          method: "POST",
          headers: buildInternalHeaders(deps.internalSecret, auth ? { authorization: auth } : {}),
        });
        if (upstream.status === 204) {
          sendNoContent(res);
          return;
        }
        sendJson(res, upstream.status, null);
      } catch (err) {
        next(err);
      }
    },

    async changePassword(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.iamBaseUrl}/auth/change-password`, {
          method: "POST",
          headers: buildInternalHeaders(deps.internalSecret, { "content-type": "application/json" }),
          body: JSON.stringify({
            userId: req.principal?.userId,
            currentPassword: req.body?.currentPassword,
            newPassword: req.body?.newPassword,
          }),
        });

        if (status === 204) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "",
            rol: req.principal?.role ?? "",
            accion: "PASSWORD_CAMBIADA",
            detalle: "El usuario actualizó su contraseña.",
            ipOrigen: req.ip ?? null,
          });
          sendNoContent(res);
          return;
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    me(req: AuthenticatedRequest, res: Response) {
      sendJson(res, 200, { user: req.principal });
    },

    async listUsers(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.iamBaseUrl}/users`, {
          headers: buildTenantHeaders(
            deps.internalSecret,
            req.principal,
            {
              "x-actor-role": req.principal?.role ?? "",
            },
            req.header("x-tenant-id")
          ),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async createUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.iamBaseUrl}/users`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
            "x-actor-role": req.principal?.role ?? "",
          }),
          body: JSON.stringify(req.body ?? {}),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async setUserStatus(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.iamBaseUrl}/users/${encodeURIComponent(id)}/status`,
          {
            method: "PATCH",
            headers: buildTenantHeaders(
              deps.internalSecret,
              req.principal,
              {
                "content-type": "application/json",
                "x-actor-role": req.principal?.role ?? "",
                "x-actor-id": String(req.principal?.userId ?? 0),
              },
              req.header("x-tenant-id")
            ),
            body: JSON.stringify({ active: Boolean(req.body?.active) }),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "USUARIO_ESTADO_ACTUALIZADO",
            detalle: `Usuario #${id} active=${String(Boolean(req.body?.active))}`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async updateUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.iamBaseUrl}/users/${encodeURIComponent(id)}`,
          {
            method: "PATCH",
            headers: buildTenantHeaders(
              deps.internalSecret,
              req.principal,
              {
                "content-type": "application/json",
                "x-actor-role": req.principal?.role ?? "",
              },
              req.header("x-tenant-id")
            ),
            body: JSON.stringify(req.body ?? {}),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "USUARIO_ACTUALIZADO",
            detalle: `Usuario #${id} modificado`,
            ipOrigen: req.ip ?? null,
          });
        }
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async deleteUser(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = String(req.params.id ?? "");
        const { status, body } = await forwardJson(
          `${deps.iamBaseUrl}/users/${encodeURIComponent(id)}`,
          {
            method: "DELETE",
            headers: buildTenantHeaders(
              deps.internalSecret,
              req.principal,
              {
                "x-actor-role": req.principal?.role ?? "",
                "x-actor-id": String(req.principal?.userId ?? 0),
              },
              req.header("x-tenant-id")
            ),
          }
        );
        if (status === 200) {
          deps.auditClient.emit({
            tenantId: req.principal?.tenantId ?? 1,
            usuario: req.principal?.username ?? "sistema",
            rol: req.principal?.role ?? "",
            accion: "USUARIO_ELIMINADO",
            detalle: `Usuario #${id} eliminado`,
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
