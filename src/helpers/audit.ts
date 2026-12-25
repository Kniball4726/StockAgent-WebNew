import crypto from "node:crypto";

export interface AuditEventInput {
  tenantId?: number | null;
  usuario: string;
  accion: string;
  detalle: string;
  rol?: string;
  ipOrigen?: string | null;
}

export interface AuditLogEntry {
  id: number;
  tenantId: number;
  usuario: string;
  accion: string;
  detalle: string;
  rol: string;
  ipOrigen: string | null;
  createdAt: string;
}

/**
 * Compara en tiempo constante dos tokens de servicio interno (`X-Internal-Token`).
 * Si `expectedSecret` está vacío, permite acceso solo fuera de producción.
 */
export function verifyInternalSecretToken(
  expectedSecret: string | undefined,
  receivedToken: string | undefined,
  nodeEnv = process.env.NODE_ENV
): boolean {
  const expected = (expectedSecret ?? "").trim();
  if (!expected) {
    return nodeEnv !== "production";
  }
  const received = (receivedToken ?? "").trim();
  if (!received) return false;

  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Falla rápido en arranque cuando `NODE_ENV === "production"` y no hay secreto interno seguro.
 */
export function assertProductionSecurityConfig(
  env: Record<string, string | undefined> = process.env
): void {
  if (env.NODE_ENV !== "production") return;
  const secret = (env.INTERNAL_SERVICE_SECRET ?? "").trim();
  if (secret.length < 16) {
    throw new Error(
      "Configuración insegura en producción: INTERNAL_SERVICE_SECRET es obligatorio y debe tener al menos 16 caracteres."
    );
  }
}
