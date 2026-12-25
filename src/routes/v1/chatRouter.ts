import { Router } from "express";
import { createChatController } from "../../controllers/v1/chatController.js";
import { createRequireAuth, type VerifyPrincipalFn } from "../../middleware/auth.js";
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
  const ctrl = createChatController(deps);

  router.get("/mensajes", requireAuth, ctrl.listMessages);
  router.post("/mensajes", requireAuth, validateBody(chatMessageSchema), ctrl.sendMessage);
  router.get("/no-leidos", requireAuth, ctrl.unreadCount);
  router.post("/marcar-leidos", requireAuth, ctrl.markRead);
  router.post("/bot", requireAuth, validateBody(chatbotAskSchema), ctrl.askBot);
  router.post("/bot/:id/feedback", requireAuth, validateBody(chatbotFeedbackSchema), ctrl.botFeedback);

  return router;
}
