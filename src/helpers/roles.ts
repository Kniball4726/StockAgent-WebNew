/** Roles oficiales de StockAgent (8 roles de empresa + superadmin de plataforma). */
export const USER_ROLES = [
  "superadmin",
  "master",
  "administrador",
  "logistica",
  "operador",
  "picker",
  "despachador",
  "cadete",
  "consulta",
] as const;

export type UserRole = (typeof USER_ROLES)[number];

export interface TenantSummary {
  id: number;
  slug: string;
  nombre: string;
  activo: boolean;
  createdAt: string;
}

export const LOGISTICAS_CADETE = ["Domicilio", "Transporte"] as const;
export const LOGISTICAS_LOCAL_DESPACHADOR = [
  "Centro de distribución",
  "Comisionista",
  "Mabel",
  "Canje",
] as const;

export interface AuthenticatedPrincipal {
  userId: number;
  tenantId: number | null;
  username: string;
  role: UserRole;
  nombre: string;
  email: string;
  authType: "bearer" | "api_key";
}

export function isValidUserRole(role: string): role is UserRole {
  return (USER_ROLES as readonly string[]).includes(role);
}

export function hasAllowedRole(
  role: UserRole,
  allowed: readonly UserRole[]
): boolean {
  return allowed.includes(role);
}
