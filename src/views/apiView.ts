import type { Response } from "express";
import { StockAgentError } from "../helpers/shared.js";

export const API_VERSION_HEADER = "X-API-Version";
export const API_VERSION_VALUE = "1";

export function sendJson(res: Response, status: number, body: unknown): void {
  res.setHeader(API_VERSION_HEADER, API_VERSION_VALUE);
  if (status === 204) {
    res.status(204).end();
    return;
  }
  res.status(status).json(body);
}

export function sendNoContent(res: Response): void {
  res.setHeader(API_VERSION_HEADER, API_VERSION_VALUE);
  res.status(204).end();
}

export function sendError(res: Response, err: unknown): void {
  res.setHeader(API_VERSION_HEADER, API_VERSION_VALUE);
  if (err instanceof StockAgentError) {
    res.status(err.statusCode).json({
      code: err.code,
      message: err.message,
      context: err.context,
    });
    return;
  }
  res.status(500).json({
    code: "GATEWAY_INTERNAL_ERROR",
    message: "Error interno del API Gateway.",
  });
}
