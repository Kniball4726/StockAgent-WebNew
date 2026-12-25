import type { NextFunction, Request, Response } from "express";
import { sendError } from "../views/apiView.js";

export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  sendError(res, err);
}
