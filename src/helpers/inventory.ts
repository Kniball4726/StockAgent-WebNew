export type InventoryStatus =
  | "AGOTADO"
  | "QUIEBRE_INMINENTE"
  | "OPTIMO"
  | "SOBRESTOCK";

export interface ProductSummary {
  code: string;
  name: string;
  stockFisico: number;
  stockReservado: number;
  stockDisponible: number;
  stockMinimo: number;
  stockMaximo: number;
  codBarras: string;
  ubicacion: string;
  active: boolean;
  estadoInventario: InventoryStatus;
}

export interface StockMovementEntry {
  id: number;
  productCode: string;
  productName: string;
  quantity: number;
  movementType: string;
  usuario: string;
  detalle: string;
  registeredAt: string;
}

export function computeInventoryStatus(
  stockFisico: number,
  stockMinimo: number,
  stockMaximo: number
): InventoryStatus {
  if (stockFisico <= 0) return "AGOTADO";
  if (stockFisico <= stockMinimo) return "QUIEBRE_INMINENTE";
  if (stockFisico > stockMaximo) return "SOBRESTOCK";
  return "OPTIMO";
}
