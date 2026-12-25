# Plan Técnico · Spec 038

- **Fecha:** 2026-12-25
- **Validación contra `specs/constitution.md`:**
  - [x] Aislamiento por schema (`chat` ↔ `svc_chat`) y `tenant_id` + RLS
  - [x] Allow-list SoD en el motor de intenciones del Chatbot
  - [x] Diseño modular SRP

## 1. Arquitectura Modular

- **`@stockagent/shared-types`:** `src/chat.ts` (`classifyBotIntent`, `getRoleChips`, tipos `ChatMessage` y `BotTurnResponse`).
- **`services/chat` (`@stockagent/chat-service`, puerto `3004`):** `chatRepository.ts`, `app.ts`, `index.ts`, `chat.test.ts`.
- **`services/gateway`:** `src/routes/v1/chatRouter.ts` (`/api/v1/chat/*`).
- **`apps/web`:** `src/api/chat.ts`, `src/components/FloatingChat.tsx`.
