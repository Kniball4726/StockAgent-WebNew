import type { AuditEventInput, AuditLogEntry } from "../helpers/shared.js";

export interface AuditClient {
  emit(event: AuditEventInput): void;
  list(params: {
    tenantId?: number | null;
    usuario?: string;
    accion?: string;
    limit?: number;
    offset?: number;
  }): Promise<AuditLogEntry[]>;
}

export interface DirectAuditRepo {
  recordEvent(event: AuditEventInput): Promise<unknown>;
  listEvents(params: {
    tenantId?: number;
    usuario?: string;
    accion?: string;
    limit?: number;
    offset?: number;
  }): Promise<AuditLogEntry[]>;
}

/**
 * Cliente de auditoría en memoria para el modo Monolito Modular (sin HTTP interno).
 */
export function createDirectAuditClient(repo: DirectAuditRepo): AuditClient {
  return {
    emit(event) {
      void repo.recordEvent(event).catch((err) => {
        console.error("[gateway:audit] No se pudo registrar evento de auditoría:", err);
      });
    },
    async list(params) {
      return repo.listEvents({
        ...params,
        tenantId: params.tenantId ?? undefined,
      });
    },
  };
}

export function createHttpAuditClient(
  auditBaseUrl: string,
  internalSecret?: string
): AuditClient {
  const buildHeaders = (): Record<string, string> => {
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (internalSecret) headers["x-internal-token"] = internalSecret;
    return headers;
  };

  return {
    emit(event) {
      void fetch(`${auditBaseUrl}/events`, {
        method: "POST",
        headers: buildHeaders(),
        body: JSON.stringify(event),
      }).catch((err) => {
        console.error("[gateway:audit] No se pudo registrar evento de auditoría:", err);
      });
    },

    async list(params) {
      const qs = new URLSearchParams();
      if (params.usuario) qs.set("usuario", params.usuario);
      if (params.accion) qs.set("accion", params.accion);
      if (params.limit !== undefined) qs.set("limit", String(params.limit));
      if (params.offset !== undefined) qs.set("offset", String(params.offset));

      const headers = buildHeaders();
      if (params.tenantId !== undefined && params.tenantId !== null) {
        headers["x-tenant-id"] = String(params.tenantId);
      }
      const res = await fetch(`${auditBaseUrl}/events?${qs.toString()}`, { headers });
      if (!res.ok) {
        throw new Error(`Error consultando servicio de auditoría (${res.status}).`);
      }
      const data = (await res.json()) as { events?: AuditLogEntry[] };
      return data.events ?? [];
    },
  };
}
