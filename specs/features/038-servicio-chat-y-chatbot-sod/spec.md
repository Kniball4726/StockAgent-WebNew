# Spec 038 · Servicio de Chat de Equipo y Chatbot Interno SoD

- **Estado:** `Implemented`
- **Fecha:** 2026-12-25
- **Referencias:** [`specs/constitution.md`](../../constitution.md), `Agentes/src/chat/`, `Agentes/src/orders/chat_repo.py`

---

## 1. Objetivo y Alcance

Implementar el microservicio `@stockagent/chat-service` (schema `chat`), las rutas `/api/v1/chat/*` en `@stockagent/gateway` y el componente flotante responsive `FloatingChat.tsx` en `@stockagent/web` con **Chat de Equipo** (aislado por `tenant_id` y lectura por usuario) y **Chatbot Interno con control SoD**.

---

## 2. Roles y Segregación de Funciones (SoD)

| Rol | Permisos en esta feature | Restricciones |
| :--- | :--- | :--- |
| Todos (`9 roles`) | Leer/enviar mensajes en su `tenant_id`, marcar leídos, consultar al Chatbot y enviar feedback. | El Chatbot solo responde intenciones habilitadas para el `role` del usuario; nunca filtra información de otros roles ni otros tenants. |

---

## 3. Requisitos Funcionales (`RF-XX`)

- **RF-01 · Mensajería aislada por `tenant_id`:** Enviar mensajes a `'Todos'` o a un destinatario específico, listar mensajes del usuario y contar/marcar no leídos usando `chat.mensajes_chat_leidos` sin pisar a terceros.
- **RF-02 · Motor Chatbot SoD:** Clasificar consultas en intenciones declarativas con allow-list por rol, extraer entidades (`#PED-XXXX`, SKU) y retornar chips sugeridos o escalamiento a Chat de Equipo.
- **RF-03 · Analítica del Bot:** Registrar cada turno en `chat.chat_bot_eventos` y permitir feedback `util` / `no_util`.
- **RF-04 · Widget flotante responsive:** `FloatingChat.tsx` con badge de no leídos y pestañas `Equipo` / `Asistente`.

---

## 4. Criterios de Aceptación (Given / When / Then)

- **Escenario 1 (Lectura independiente):** Given un mensaje enviado a `Todos`, When el usuario A lo marca leído, Then el contador de no leídos del usuario B permanece intacto.
- **Escenario 2 (SoD en Chatbot):** Given un usuario `cadete`, When pregunta por auditoría forense o ajuste de stock, Then el Chatbot rechaza la intención por SoD y sugiere acciones válidas para su rol.
