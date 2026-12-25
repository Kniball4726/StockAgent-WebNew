import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { ValidationError } from "../helpers/shared.js";

/**
 * Valida `req.body` contra un esquema Zod y reemplaza `req.body` con los datos saneados.
 */
export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => ({
        path: i.path.join(".") || "body",
        message: i.message,
      }));
      return next(
        new ValidationError("Datos de entrada inválidos.", "VALIDATION_ERROR", { issues })
      );
    }
    req.body = parsed.data;
    return next();
  };
}
