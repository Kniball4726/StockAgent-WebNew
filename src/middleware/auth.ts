import type { NextFunction, Request, Response } from "express";
import {
  AuthenticationError,
  ForbiddenError,
  hasAllowedRole,
  type AuthenticatedPrincipal,
  type UserRole,
} from "../helpers/shared.js";

export interface AuthenticatedRequest extends Request {
  principal?: AuthenticatedPrincipal;
}

export type VerifyPrincipalFn = (input: {
  bearerToken?: string;
  apiKey?: string;
}) => Promise<AuthenticatedPrincipal | null>;

export function createRequireAuth(verifyPrincipal: VerifyPrincipalFn) {
  return async (
    req: AuthenticatedRequest,
    _res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authHeader = req.header("authorization") ?? "";
      const bearerToken = authHeader.startsWith("Bearer ")
        ? authHeader.slice(7).trim()
        : undefined;
      const apiKey = req.header("x-api-key")?.trim() || undefined;

      if (!bearerToken && !apiKey) {
        return next(new AuthenticationError("Autenticación requerida (Bearer o X-API-Key)."));
      }

      const principal = await verifyPrincipal({ bearerToken, apiKey });
      if (!principal) {
        return next(new AuthenticationError("Token o API Key inválido o expirado."));
      }
      req.principal = principal;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export type OnForbiddenFn = (
  req: AuthenticatedRequest,
  allowedRoles: readonly UserRole[]
) => void;

/**
 * Exige que el usuario autenticado posea exactamente uno de los roles permitidos (SoD).
 */
export function requireExactRoles(
  ...allowedRoles: UserRole[]
) {
  return createRequireExactRoles(undefined)(...allowedRoles);
}

export function createRequireExactRoles(onForbidden?: OnForbiddenFn) {
  return (...allowedRoles: UserRole[]) => {
    return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
      const principal = req.principal;
      if (!principal) {
        return next(new AuthenticationError("Sesión no autenticada."));
      }
      if (!hasAllowedRole(principal.role, allowedRoles)) {
        onForbidden?.(req, allowedRoles);
        return next(
          new ForbiddenError(
            `El rol '${principal.role}' no tiene permiso para esta operación.`,
            "FORBIDDEN_SOD",
            { role: principal.role, required: allowedRoles }
          )
        );
      }
      next();
    };
  };
}

export function createAuditedRoleGuard(
  emitAudit: (event: {
    usuario: string;
    rol: string;
    accion: string;
    detalle: string;
    ipOrigen: string | null;
  }) => void
) {
  return createRequireExactRoles((req, allowed) => {
    emitAudit({
      usuario: req.principal?.username ?? "anonimo",
      rol: req.principal?.role ?? "",
      accion: "ACCESO_DENEGADO_SOD",
      detalle: `Acceso denegado a ${req.originalUrl ?? ""} (requiere: ${allowed.join(", ")})`,
      ipOrigen: req.ip ?? null,
    });
  });
}
