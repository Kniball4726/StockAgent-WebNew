import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import { StockAgentError } from "../../helpers/shared.js";

export type TipoZona = "picking" | "pulmon" | "pallet" | "recepcion" | "cuarentena";
export type EstadoLote = "disponible" | "bloqueado" | "vencido" | "agotado";

export interface ProductLocationRecord {
  id: number;
  productCode: string;
  ubicacion: string;
  tipoZona: TipoZona;
  stock: number;
  capacidadMax: number;
  esPrincipal: boolean;
  updatedAt: string;
}

export interface StockLotRecord {
  id: number;
  productCode: string;
  lote: string;
  ubicacion: string;
  fechaVencimiento: string | null;
  stock: number;
  estado: EstadoLote;
  notas: string;
  createdAt: string;
  updatedAt: string;
}

export interface FefoAllocationItem {
  lotId: number;
  lote: string;
  ubicacion: string;
  deducted: number;
  remaining: number;
}

export interface FefoLotCandidate {
  id: number;
  lote: string;
  ubicacion: string;
  stock: number;
}

const VALID_ZONAS = new Set<TipoZona>(["picking", "pulmon", "pallet", "recepcion", "cuarentena"]);

/**
 * Calcula asignaciones de consumo en orden FEFO sin mutar entrada.
 */
export function allocateFefoConsumption(
  lots: FefoLotCandidate[],
  requestedQty: number
): FefoAllocationItem[] {
  if (!Number.isInteger(requestedQty) || requestedQty <= 0) {
    throw new StockAgentError("La cantidad a consumir debe ser un entero positivo.", "VALIDATION_ERROR", 400);
  }
  let pending = requestedQty;
  const allocations: FefoAllocationItem[] = [];

  for (const lot of lots) {
    if (pending <= 0) break;
    if (lot.stock <= 0) continue;
    const deducted = Math.min(lot.stock, pending);
    allocations.push({
      lotId: lot.id,
      lote: lot.lote,
      ubicacion: lot.ubicacion,
      deducted,
      remaining: lot.stock - deducted,
    });
    pending -= deducted;
  }

  if (pending > 0) {
    throw new StockAgentError(
      `Stock disponible en lotes insuficiente. Faltan ${pending} unidad(es).`,
      "INSUFFICIENT_STOCK",
      409
    );
  }
  return allocations;
}

function mapLocationRow(row: Record<string, unknown>): ProductLocationRecord {
  return {
    id: Number(row.id),
    productCode: String(row.product_code),
    ubicacion: String(row.ubicacion),
    tipoZona: String(row.tipo_zona) as TipoZona,
    stock: Number(row.stock),
    capacidadMax: Number(row.capacidad_max),
    esPrincipal: Boolean(row.es_principal),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapLotRow(row: Record<string, unknown>): StockLotRecord {
  return {
    id: Number(row.id),
    productCode: String(row.product_code),
    lote: String(row.lote),
    ubicacion: String(row.ubicacion),
    fechaVencimiento: row.fecha_vencimiento ? String(row.fecha_vencimiento).slice(0, 10) : null,
    stock: Number(row.stock),
    estado: String(row.estado) as EstadoLote,
    notas: String(row.notas ?? ""),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

export class LocationsLotsRepository {
  constructor(private readonly pool: Pool) {}

  async listLocations(
    tenantId = 1,
    filter: { productCode?: string; ubicacion?: string } = {}
  ): Promise<ProductLocationRecord[]> {
    return withTransaction(
      this.pool,
      async (client) => {
        const clauses = ["tenant_id = $1"];
        const params: unknown[] = [tenantId];
        if (filter.productCode?.trim()) {
          params.push(filter.productCode.trim());
          clauses.push(`product_code = $${params.length}`);
        }
        if (filter.ubicacion?.trim()) {
          params.push(filter.ubicacion.trim());
          clauses.push(`ubicacion = $${params.length}`);
        }
        const res = await client.query(
          `SELECT id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal, updated_at
           FROM inventory.product_locations
           WHERE ${clauses.join(" AND ")}
           ORDER BY product_code ASC, es_principal DESC, ubicacion ASC`,
          params
        );
        return res.rows.map((r) => mapLocationRow(r));
      },
      { tenantId }
    );
  }

  async upsertLocation(
    tenantId: number,
    input: {
      productCode: string;
      ubicacion: string;
      tipoZona?: TipoZona;
      stock?: number;
      capacidadMax?: number;
      esPrincipal?: boolean;
    }
  ): Promise<ProductLocationRecord> {
    const productCode = input.productCode.trim();
    const ubicacion = input.ubicacion.trim().toUpperCase();
    const tipoZona = input.tipoZona ?? "picking";
    const stock = input.stock ?? 0;
    const capacidadMax = input.capacidadMax ?? 0;

    if (!productCode || !ubicacion) {
      throw new StockAgentError("productCode y ubicacion son obligatorios.", "VALIDATION_ERROR", 400);
    }
    if (!VALID_ZONAS.has(tipoZona)) {
      throw new StockAgentError("tipoZona inválido.", "VALIDATION_ERROR", 400);
    }
    if (!Number.isInteger(stock) || stock < 0 || !Number.isInteger(capacidadMax) || capacidadMax < 0) {
      throw new StockAgentError("stock y capacidadMax deben ser enteros >= 0.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        if (input.esPrincipal) {
          await client.query(
            `UPDATE inventory.product_locations
             SET es_principal = false
             WHERE tenant_id = $1 AND product_code = $2`,
            [tenantId, productCode]
          );
        }
        const res = await client.query(
          `INSERT INTO inventory.product_locations
             (tenant_id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (product_code, ubicacion)
           DO UPDATE SET
             tipo_zona = EXCLUDED.tipo_zona,
             stock = EXCLUDED.stock,
             capacidad_max = EXCLUDED.capacidad_max,
             es_principal = EXCLUDED.es_principal
           RETURNING id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal, updated_at`,
          [tenantId, productCode, ubicacion, tipoZona, stock, capacidadMax, Boolean(input.esPrincipal)]
        );
        return mapLocationRow(res.rows[0]);
      },
      { tenantId }
    );
  }

  async transferLocationStock(
    tenantId: number,
    input: {
      productCode: string;
      origenUbicacion: string;
      destinoUbicacion: string;
      cantidad: number;
    }
  ): Promise<{ origen: ProductLocationRecord; destino: ProductLocationRecord }> {
    const productCode = input.productCode.trim();
    const origen = input.origenUbicacion.trim().toUpperCase();
    const destino = input.destinoUbicacion.trim().toUpperCase();
    const cantidad = input.cantidad;

    if (!productCode || !origen || !destino || origen === destino) {
      throw new StockAgentError("Origen y destino deben ser distintos y válidos.", "VALIDATION_ERROR", 400);
    }
    if (!Number.isInteger(cantidad) || cantidad <= 0) {
      throw new StockAgentError("cantidad debe ser un entero positivo.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const locked = await client.query(
          `SELECT id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal, updated_at
           FROM inventory.product_locations
           WHERE tenant_id = $1 AND product_code = $2 AND ubicacion = ANY($3::text[])
           ORDER BY ubicacion ASC
           FOR UPDATE`,
          [tenantId, productCode, [origen, destino]]
        );

        const origenRow = locked.rows.find((r) => String(r.ubicacion) === origen);
        if (!origenRow) {
          throw new StockAgentError(`Ubicación origen ${origen} no encontrada.`, "LOCATION_NOT_FOUND", 404);
        }
        if (Number(origenRow.stock) < cantidad) {
          throw new StockAgentError(
            `Stock insuficiente en ${origen} (disponible: ${origenRow.stock}, solicitado: ${cantidad}).`,
            "INSUFFICIENT_STOCK",
            409
          );
        }

        const updatedOrigen = await client.query(
          `UPDATE inventory.product_locations
           SET stock = stock - $1
           WHERE id = $2 AND tenant_id = $3
           RETURNING id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal, updated_at`,
          [cantidad, origenRow.id, tenantId]
        );

        const destinoRow = locked.rows.find((r) => String(r.ubicacion) === destino);
        let updatedDestino;
        if (destinoRow) {
          updatedDestino = await client.query(
            `UPDATE inventory.product_locations
             SET stock = stock + $1
             WHERE id = $2 AND tenant_id = $3
             RETURNING id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal, updated_at`,
            [cantidad, destinoRow.id, tenantId]
          );
        } else {
          updatedDestino = await client.query(
            `INSERT INTO inventory.product_locations
               (tenant_id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal)
             VALUES ($1, $2, $3, 'picking', $4, 0, false)
             RETURNING id, product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal, updated_at`,
            [tenantId, productCode, destino, cantidad]
          );
        }

        return {
          origen: mapLocationRow(updatedOrigen.rows[0]),
          destino: mapLocationRow(updatedDestino.rows[0]),
        };
      },
      { tenantId }
    );
  }

  async listLotsFefo(tenantId = 1, productCode?: string, includeExhausted = false): Promise<StockLotRecord[]> {
    return withTransaction(
      this.pool,
      async (client) => {
        const clauses = ["tenant_id = $1"];
        const params: unknown[] = [tenantId];
        if (productCode?.trim()) {
          params.push(productCode.trim());
          clauses.push(`product_code = $${params.length}`);
        }
        if (!includeExhausted) {
          clauses.push(`estado = 'disponible' AND stock > 0`);
        }
        const res = await client.query(
          `SELECT id, product_code, lote, ubicacion, fecha_vencimiento, stock, estado, notas, created_at, updated_at
           FROM inventory.stock_lots
           WHERE ${clauses.join(" AND ")}
           ORDER BY fecha_vencimiento ASC NULLS LAST, id ASC`,
          params
        );
        return res.rows.map((r) => mapLotRow(r));
      },
      { tenantId }
    );
  }

  async createOrAddLot(
    tenantId: number,
    input: {
      productCode: string;
      lote: string;
      ubicacion?: string;
      fechaVencimiento?: string | null;
      stock: number;
      notas?: string;
    }
  ): Promise<StockLotRecord> {
    const productCode = input.productCode.trim();
    const lote = input.lote.trim();
    const ubicacion = (input.ubicacion ?? "").trim().toUpperCase();
    const stock = input.stock;

    if (!productCode || !lote) {
      throw new StockAgentError("productCode y lote son obligatorios.", "VALIDATION_ERROR", 400);
    }
    if (!Number.isInteger(stock) || stock <= 0) {
      throw new StockAgentError("stock del lote debe ser un entero positivo.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const res = await client.query(
          `INSERT INTO inventory.stock_lots
             (tenant_id, product_code, lote, ubicacion, fecha_vencimiento, stock, estado, notas)
           VALUES ($1, $2, $3, $4, $5, $6, 'disponible', $7)
           ON CONFLICT (product_code, lote, ubicacion)
           DO UPDATE SET
             stock = inventory.stock_lots.stock + EXCLUDED.stock,
             estado = 'disponible',
             fecha_vencimiento = COALESCE(EXCLUDED.fecha_vencimiento, inventory.stock_lots.fecha_vencimiento),
             notas = COALESCE(NULLIF(EXCLUDED.notas, ''), inventory.stock_lots.notas)
           RETURNING id, product_code, lote, ubicacion, fecha_vencimiento, stock, estado, notas, created_at, updated_at`,
          [tenantId, productCode, lote, ubicacion, input.fechaVencimiento ?? null, stock, input.notas ?? ""]
        );
        return mapLotRow(res.rows[0]);
      },
      { tenantId }
    );
  }

  async consumeLotsFefo(
    tenantId: number,
    input: { productCode: string; cantidad: number; ubicacion?: string }
  ): Promise<{ productCode: string; cantidadConsumida: number; asignaciones: FefoAllocationItem[] }> {
    const productCode = input.productCode.trim();
    const ubicacion = input.ubicacion?.trim().toUpperCase();
    if (!productCode) {
      throw new StockAgentError("productCode es obligatorio.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const params: unknown[] = [tenantId, productCode];
        let ubicFilter = "";
        if (ubicacion) {
          params.push(ubicacion);
          ubicFilter = `AND ubicacion = $${params.length}`;
        }
        const lotsRes = await client.query(
          `SELECT id, lote, ubicacion, stock
           FROM inventory.stock_lots
           WHERE tenant_id = $1 AND product_code = $2 AND estado = 'disponible' AND stock > 0 ${ubicFilter}
           ORDER BY fecha_vencimiento ASC NULLS LAST, id ASC
           FOR UPDATE`,
          params
        );

        const candidates: FefoLotCandidate[] = lotsRes.rows.map((r) => ({
          id: Number(r.id),
          lote: String(r.lote),
          ubicacion: String(r.ubicacion),
          stock: Number(r.stock),
        }));

        const allocations = allocateFefoConsumption(candidates, input.cantidad);
        for (const item of allocations) {
          const nextEstado: EstadoLote = item.remaining === 0 ? "agotado" : "disponible";
          await client.query(
            `UPDATE inventory.stock_lots
             SET stock = $1, estado = $2
             WHERE id = $3 AND tenant_id = $4`,
            [item.remaining, nextEstado, item.lotId, tenantId]
          );
        }

        return {
          productCode,
          cantidadConsumida: input.cantidad,
          asignaciones: allocations,
        };
      },
      { tenantId }
    );
  }
}
