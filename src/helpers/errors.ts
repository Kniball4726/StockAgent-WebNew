/** Jerarquía unificada de errores tipados equivalente a `src/core/exceptions.py`. */
export class StockAgentError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly context: Record<string, unknown>;

  constructor(
    message: string,
    code = "STOCKAGENT_ERROR",
    statusCode = 500,
    context: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.context = context;
  }
}

export class ValidationError extends StockAgentError {
  constructor(message: string, code = "VALIDATION_ERROR", context: Record<string, unknown> = {}) {
    super(message, code, 400, context);
  }
}

export class AuthenticationError extends StockAgentError {
  constructor(message = "Credenciales inválidas.", code = "AUTH_INVALID", context: Record<string, unknown> = {}) {
    super(message, code, 401, context);
  }
}

export class AccountLockedError extends StockAgentError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number, username = "") {
    super(
      `Cuenta bloqueada temporalmente. Reintentá en ${retryAfterSeconds}s.`,
      "AUTH_ACCOUNT_LOCKED",
      429,
      { username, retryAfterSeconds }
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ForbiddenError extends StockAgentError {
  constructor(message = "Acceso denegado por segregación de funciones (SoD).", code = "FORBIDDEN_SOD", context: Record<string, unknown> = {}) {
    super(message, code, 403, context);
  }
}

export class NotFoundError extends StockAgentError {
  constructor(message = "Recurso no encontrado.", code = "NOT_FOUND", context: Record<string, unknown> = {}) {
    super(message, code, 404, context);
  }
}

export class ConflictError extends StockAgentError {
  constructor(message = "Conflicto de concurrencia o estado.", code = "CONFLICT", context: Record<string, unknown> = {}) {
    super(message, code, 409, context);
  }
}

export class InsufficientStockError extends StockAgentError {
  constructor(codeSku: string, requested: number, available: number) {
    super(
      `Stock insuficiente para '${codeSku}': solicitado ${requested}, disponible ${available}.`,
      "INSUFFICIENT_STOCK",
      409,
      { code: codeSku, requested, available }
    );
  }
}

export class RateLimitError extends StockAgentError {
  public readonly retryAfterSeconds: number;

  constructor(retryAfterSeconds: number) {
    super(
      `Demasiados intentos. Reintentá en ${retryAfterSeconds}s.`,
      "RATE_LIMIT_EXCEEDED",
      429,
      { retryAfterSeconds }
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}
