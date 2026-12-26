import { Router } from "express";
import { createChatController } from "../../controllers/v1/chatController.js";
import {
  createRequireAuth,
  requireExactRoles,
  type VerifyPrincipalFn,
} from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { chatbotAskSchema, chatbotFeedbackSchema, chatMessageSchema } from "../../helpers/schemas.js";

export interface ChatRouterDeps {
  chatBaseUrl: string;
  internalSecret?: string;
  verifyPrincipal: VerifyPrincipalFn;
}

export function createChatRouter(deps: ChatRouterDeps): Router {
  const router = Router();
  const requireAuth = createRequireAuth(deps.verifyPrincipal);
  const requireTenantChatRole = requireExactRoles(
    "administrador",
    "logistica",
    "operador",
    "picker",
    "despachador",
    "cadete",
    "consulta"
  );
  const ctrl = createChatController(deps);

  router.get("/mensajes", requireAuth, requireTenantChatRole, ctrl.listMessages);
  router.post("/mensajes", requireAuth, requireTenantChatRole, validateBody(chatMessageSchema), ctrl.sendMessage);
  router.get("/no-leidos", requireAuth, requireTenantChatRole, ctrl.unreadCount);
  router.post("/marcar-leidos", requireAuth, requireTenantChatRole, ctrl.markRead);
  router.post("/bot", requireAuth, requireTenantChatRole, validateBody(chatbotAskSchema), ctrl.askBot);
  router.post("/bot/:id/feedback", requireAuth, requireTenantChatRole, validateBody(chatbotFeedbackSchema), ctrl.botFeedback);

  return router;
}
