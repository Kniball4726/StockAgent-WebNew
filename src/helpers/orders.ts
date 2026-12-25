import { ValidationError } from "./errors.js";

export const ESTADOS_CICLO_OMS = [
  "reservado",
  "en_backorder",
  "armado",
  "parcialmente_despachado",
  "despachado",
  "entregado",
  "anulado",
  "devuelto",
] as const;

export type OmsEstadoCiclo = (typeof ESTADOS_CICLO_OMS)[number];

export const LOGISTICA_OPCIONES = [
  "Domicilio",
  "Centro de distribución",
  "Transporte",
  "Comisionista",
  "Mabel",
  "Canje",
] as const;

export type LogisticaTipo = (typeof LOGISTICA_OPCIONES)[number];

const ESTADOS_TERMINALES = new Set<string>(["anulado", "devuelto"]);
const ESTADOS_POST_DESPACHO = new Set<string>([
  "parcialmente_despachado",
  "despachado",
  "entregado",
  "devuelto",
]);

const TRANSICIONES_NORMALES: Record<string, ReadonlySet<string>> = {
  reservado: new Set(["armado", "en_backorder", "parcialmente_despachado", "despachado", "anulado"]),
  en_backorder: new Set(["armado", "parcialmente_despachado", "despachado", "anulado"]),
  armado: new Set(["en_backorder", "parcialmente_despachado", "despachado", "anulado"]),
  parcialmente_despachado: new Set(["despachado", "devuelto"]),
  despachado: new Set(["entregado", "devuelto"]),
  entregado: new Set(["devuelto"]),
  anulado: new Set(),
  devuelto: new Set(),
};

const TRANSICIONES_RETROCESO_ADMIN: Record<string, ReadonlySet<string>> = {
  despachado: new Set(["armado", "parcialmente_despachado"]),
  entregado: new Set(["despachado", "armado"]),
};

export interface OrderSummary {
  id: number;
  notaPedido: string;
  numeroPedido: string;
  cliente: string;
  bultos: number;
  logistica: string;
  armador: string;
  estado: string;
  estadoDespacho: string;
  estadoCiclo: OmsEstadoCiclo;
  articulosDescontados: number;
  createdAt: string;
}

export interface OrderItemInput {
  codigo: string;
  descripcion: string;
  cantidad: number;
}

export interface ClientSummary {
  id: number;
  nombre: string;
  activo: boolean;
  codigo: string;
  direccion: string;
  geocodeEstado: string;
  lat?: number | null;
  lng?: number | null;
}

/**
 * Valida una transición OMS aplicando secuencia, SoD y motivo obligatorio (paridad con `state_machine.py`).
 */
export function validateOmsTransition(
  estadoActualRaw: string,
  estadoNuevoRaw: string,
  options: { role?: string; motivo?: string; permitirRetroceso?: boolean } = {}
): OmsEstadoCiclo {
  const actual = (estadoActualRaw || "armado").trim().toLowerCase();
  const nuevo = (estadoNuevoRaw || "").trim().toLowerCase();
  const role = (options.role || "").trim().toLowerCase();
  const motivo = (options.motivo || "").trim();

  if (!(ESTADOS_CICLO_OMS as readonly string[]).includes(actual)) {
    throw new ValidationError(`Estado de origen inválido: '${estadoActualRaw}'.`, "ORDER_VALIDATION_ERROR");
  }
  if (!(ESTADOS_CICLO_OMS as readonly string[]).includes(nuevo)) {
    throw new ValidationError(`Estado de destino inválido: '${estadoNuevoRaw}'.`, "ORDER_VALIDATION_ERROR");
  }
  if (actual === nuevo) {
    throw new ValidationError(`El pedido ya figura en estado '${actual}'.`, "ORDER_VALIDATION_ERROR");
  }
  if (ESTADOS_TERMINALES.has(actual)) {
    throw new ValidationError(
      `El pedido se encuentra en estado terminal '${actual}' y no admite nuevas transiciones.`,
      "ORDER_VALIDATION_ERROR"
    );
  }
  if (nuevo === "anulado" && ESTADOS_POST_DESPACHO.has(actual)) {
    throw new ValidationError(
      `No se puede anular un pedido que ya figura como '${actual}'. Un administrador debe registrar una devolución ('devuelto').`,
      "ORDER_VALIDATION_ERROR"
    );
  }
  if (nuevo === "devuelto") {
    if (!["parcialmente_despachado", "despachado", "entregado"].includes(actual)) {
      throw new ValidationError(
        `Solo pueden devolverse pedidos despachados o entregados (actual: '${actual}').`,
        "ORDER_VALIDATION_ERROR"
      );
    }
    if (role !== "administrador") {
      throw new ValidationError(
        "Solo un administrador puede registrar la devolución ('devuelto') de un pedido despachado.",
        "ORDER_VALIDATION_ERROR"
      );
    }
    if (!motivo) {
      throw new ValidationError(
        "Debes indicar un motivo obligatorio para registrar la devolución del pedido.",
        "ORDER_VALIDATION_ERROR"
      );
    }
    return nuevo as OmsEstadoCiclo;
  }

  if (TRANSICIONES_NORMALES[actual]?.has(nuevo)) {
    return nuevo as OmsEstadoCiclo;
  }

  if (TRANSICIONES_RETROCESO_ADMIN[actual]?.has(nuevo)) {
    if (!options.permitirRetroceso && role !== "administrador") {
      throw new ValidationError(
        "Solo un administrador puede retroceder el estado de un pedido.",
        "ORDER_VALIDATION_ERROR"
      );
    }
    return nuevo as OmsEstadoCiclo;
  }

  throw new ValidationError(`Transición OMS inválida: '${actual}' -> '${nuevo}'.`, "ORDER_VALIDATION_ERROR");
}
