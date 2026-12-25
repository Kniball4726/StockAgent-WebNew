import type { Pool } from "pg";
import { ValidationError, type ChatMessage } from "../../helpers/shared.js";

export class ChatRepository {
  constructor(private readonly pool: Pool) {}

  async sendMessage(input: {
    tenantId?: number;
    emisor: string;
    destinatario?: string;
    mensaje: string;
  }): Promise<ChatMessage> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const emisor = input.emisor.trim();
    const destinatario = (input.destinatario || "Todos").trim() || "Todos";
    const mensaje = input.mensaje.trim();
    if (!emisor) throw new ValidationError("El emisor es obligatorio.");
    if (!mensaje) throw new ValidationError("El mensaje no puede estar vacío.");

    const res = await this.pool.query<{
      id: number;
      tenant_id: number;
      emisor: string;
      destinatario: string;
      mensaje: string;
      created_at: Date;
    }>(
      `INSERT INTO chat.mensajes_chat (tenant_id, emisor, destinatario, mensaje, leido)
       VALUES ($1, $2, $3, $4, false)
       RETURNING id, tenant_id, emisor, destinatario, mensaje, created_at`,
      [tenantId, emisor, destinatario, mensaje]
    );
    const r = res.rows[0];
    return {
      id: Number(r.id),
      tenantId: Number(r.tenant_id),
      emisor: r.emisor,
      destinatario: r.destinatario,
      mensaje: r.mensaje,
      createdAt: r.created_at.toISOString(),
    };
  }

  async listMessages(tenantIdRaw: number, usuarioRaw: string, limit = 60): Promise<ChatMessage[]> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw || 1)));
    const usuario = usuarioRaw.trim();
    const safeLimit = Math.min(200, Math.max(1, Number(limit || 60)));

    const res = await this.pool.query<{
      id: number;
      tenant_id: number;
      emisor: string;
      destinatario: string;
      mensaje: string;
      created_at: Date;
    }>(
      `SELECT id, tenant_id, emisor, destinatario, mensaje, created_at
       FROM chat.mensajes_chat
       WHERE tenant_id = $1
         AND (destinatario = 'Todos' OR LOWER(destinatario) = LOWER($2) OR LOWER(emisor) = LOWER($2))
       ORDER BY id DESC
       LIMIT $3`,
      [tenantId, usuario, safeLimit]
    );

    return res.rows.reverse().map((r) => ({
      id: Number(r.id),
      tenantId: Number(r.tenant_id),
      emisor: r.emisor,
      destinatario: r.destinatario,
      mensaje: r.mensaje,
      createdAt: r.created_at.toISOString(),
    }));
  }

  async countUnread(tenantIdRaw: number, usuarioRaw: string): Promise<number> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw || 1)));
    const usuario = usuarioRaw.trim();
    const res = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total
       FROM chat.mensajes_chat m
       WHERE m.tenant_id = $1
         AND (m.destinatario = 'Todos' OR LOWER(m.destinatario) = LOWER($2))
         AND LOWER(m.emisor) <> LOWER($2)
         AND NOT EXISTS (
           SELECT 1 FROM chat.mensajes_chat_leidos l
           WHERE l.mensaje_id = m.id AND l.usuario = $2
         )`,
      [tenantId, usuario]
    );
    return res.rows[0]?.total ?? 0;
  }

  async markRead(tenantIdRaw: number, usuarioRaw: string): Promise<void> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw || 1)));
    const usuario = usuarioRaw.trim();
    if (!usuario) return;

    await this.pool.query(
      `INSERT INTO chat.mensajes_chat_leidos (mensaje_id, usuario)
       SELECT id, $2
       FROM chat.mensajes_chat
       WHERE tenant_id = $1
         AND (destinatario = 'Todos' OR LOWER(destinatario) = LOWER($2))
         AND LOWER(emisor) <> LOWER($2)
       ON CONFLICT (mensaje_id, usuario) DO NOTHING`,
      [tenantId, usuario]
    );
  }

  async recordBotEvent(input: {
    tenantId?: number;
    usuario: string;
    rol: string;
    intencion: string;
    confianza: number;
    resultado: string;
    consultaMuestra: string;
  }): Promise<number> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const res = await this.pool.query<{ id: number }>(
      `INSERT INTO chat.chat_bot_eventos (
         tenant_id, usuario, rol, intencion, confianza, resultado, turnos, latencia_ms, consulta_muestra
       ) VALUES ($1, $2, $3, $4, $5, $6, 1, 0, $7)
       RETURNING id`,
      [
        tenantId,
        input.usuario,
        input.rol,
        input.intencion,
        input.confianza,
        input.resultado,
        input.consultaMuestra.slice(0, 160),
      ]
    );
    return Number(res.rows[0]?.id ?? 0);
  }

  async setBotFeedback(eventId: number, feedback: "util" | "no_util"): Promise<void> {
    if (feedback !== "util" && feedback !== "no_util") {
      throw new ValidationError("Feedback inválido.");
    }
    await this.pool.query(
      `UPDATE chat.chat_bot_eventos SET feedback = $1 WHERE id = $2`,
      [feedback, eventId]
    );
  }
}
