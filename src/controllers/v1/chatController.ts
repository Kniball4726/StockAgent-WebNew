import type { NextFunction, Response } from "express";
import { classifyBotIntent } from "../../helpers/shared.js";
import type { AuthenticatedRequest } from "../../middleware/auth.js";
import { buildTenantHeaders, forwardJson } from "../../helpers/internalHttp.js";
import { sendJson, sendNoContent } from "../../views/apiView.js";

export interface ChatControllerDeps {
  chatBaseUrl: string;
  internalSecret?: string;
}

export function createChatController(deps: ChatControllerDeps) {
  return {
    async listMessages(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams({
          usuario: req.principal?.username ?? "",
          limit: typeof req.query.limit === "string" ? req.query.limit : "60",
        });
        const { status, body } = await forwardJson(
          `${deps.chatBaseUrl}/messages?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async sendMessage(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const { status, body } = await forwardJson(`${deps.chatBaseUrl}/messages`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            emisor: req.principal?.username ?? "",
            destinatario: req.body?.destinatario ?? "Todos",
            mensaje: req.body?.mensaje ?? "",
          }),
        });
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async unreadCount(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const qs = new URLSearchParams({ usuario: req.principal?.username ?? "" });
        const { status, body } = await forwardJson(
          `${deps.chatBaseUrl}/unread?${qs.toString()}`,
          { headers: buildTenantHeaders(deps.internalSecret, req.principal) }
        );
        sendJson(res, status, body);
      } catch (err) {
        next(err);
      }
    },

    async markRead(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const upstream = await fetch(`${deps.chatBaseUrl}/mark-read`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({ usuario: req.principal?.username ?? "" }),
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

    async askBot(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const query = String(req.body?.query ?? "");
        const role = req.principal?.role ?? "consulta";
        const result = classifyBotIntent(query, role);

        const evRes = await forwardJson(`${deps.chatBaseUrl}/bot-events`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({
            usuario: req.principal?.username ?? "",
            rol: role,
            intencion: result.intencion,
            confianza: result.confianza,
            resultado: result.resultado,
            consultaMuestra: query,
          }),
        }).catch(() => ({ status: 500, body: null }));

        const eventId = (evRes.body as { id?: number } | null)?.id;
        sendJson(res, 200, { ...result, eventId });
      } catch (err) {
        next(err);
      }
    },

    async botFeedback(req: AuthenticatedRequest, res: Response, next: NextFunction) {
      try {
        const id = encodeURIComponent(String(req.params.id ?? ""));
        const upstream = await fetch(`${deps.chatBaseUrl}/bot-events/${id}/feedback`, {
          method: "POST",
          headers: buildTenantHeaders(deps.internalSecret, req.principal, {
            "content-type": "application/json",
          }),
          body: JSON.stringify({ feedback: req.body?.feedback }),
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
  };
}
