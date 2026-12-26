import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import {
  ConflictError,
  InsufficientStockError,
  NotFoundError,
  ValidationError,
  computeInventoryStatus,
  type ProductSummary,
  type StockMovementEntry,
} from "../../helpers/shared.js";

export interface FormaIngresoRecord {
  id: number;
  codigo: string;
  nombre: string;
  tipoFlujo: "fabrica" | "compra_proveedor" | "devolucion" | "ajuste_positivo";
  requiereLote: boolean;
  activo: boolean;
}

export interface CreateProductInput {
  tenantId?: number;
  code: string;
  name: string;
  stock?: number;
  stockMinimo?: number;
  stockMaximo?: number;
  codBarras?: string;
  ubicacion?: string;
  usuario: string;
}

export interface ProductFilter {
  tenantId?: number;
  search?: string;
  activeOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface AdjustStockInput {
  tenantId?: number;
  code: string;
  delta: number;
  movementType?: string;
  usuario: string;
  detalle?: string;
}

export class CatalogRepository {
  constructor(private readonly pool: Pool) {}

  async listProducts(filter: ProductFilter = {}): Promise<{ items: ProductSummary[]; total: number }> {
    const tenantId = Math.max(1, Math.trunc(Number(filter.tenantId ?? 1)));
    const conditions: string[] = [`p.tenant_id = $1`];
    const params: unknown[] = [tenantId];

    if (filter.activeOnly !== false) {
      conditions.push(`p.active = true`);
    }
    if (filter.search?.trim()) {
      params.push(`%${filter.search.trim()}%`);
      const idx = params.length;
      conditions.push(`(p.code ILIKE $${idx} OR p.name ILIKE $${idx} OR p.cod_barras ILIKE $${idx})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const countRes = await this.pool.query<{ total: number }>(
      `SELECT count(*)::int AS total FROM inventory.products p ${whereClause}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const limit = Math.min(200, Math.max(1, Number(filter.limit ?? 50)));
    const offset = Math.max(0, Number(filter.offset ?? 0));
    params.push(limit, offset);

    const res = await this.pool.query<{
      code: string;
      name: string;
      stock: number;
      stock_reservado: number;
      stock_disponible: number;
      stock_minimo: number;
      stock_maximo: number;
      cod_barras: string;
      ubicacion: string;
      active: boolean;
    }>(
      `SELECT p.code, p.name, p.stock,
              COALESCE(v.stock_reservado, 0)::int AS stock_reservado,
              COALESCE(v.stock_disponible, p.stock)::int AS stock_disponible,
              p.stock_minimo, p.stock_maximo, p.cod_barras, p.ubicacion, p.active
       FROM inventory.products p
       LEFT JOIN inventory.v_stock_disponible v ON v.tenant_id = p.tenant_id AND v.product_code = p.code
       ${whereClause}
       ORDER BY p.code ASC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );

    const items: ProductSummary[] = res.rows.map((r) => ({
      code: r.code,
      name: r.name,
      stockFisico: Number(r.stock),
      stockReservado: Number(r.stock_reservado),
      stockDisponible: Number(r.stock_disponible),
      stockMinimo: Number(r.stock_minimo),
      stockMaximo: Number(r.stock_maximo),
      codBarras: r.cod_barras,
      ubicacion: r.ubicacion,
      active: r.active,
      estadoInventario: computeInventoryStatus(
        Number(r.stock),
        Number(r.stock_minimo),
        Number(r.stock_maximo)
      ),
    }));

    return { items, total };
  }

  async getProductDetail(codeRaw: string, tenantIdRaw = 1) {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const code = codeRaw.trim();
    if (!code) throw new ValidationError("El código SKU es obligatorio.");

    const prodRes = await this.pool.query<{
      code: string;
      name: string;
      stock: number;
      stock_minimo: number;
      stock_maximo: number;
      cod_barras: string;
      ubicacion: string;
      active: boolean;
    }>(
      `SELECT code, name, stock, stock_minimo, stock_maximo, cod_barras, ubicacion, active
       FROM inventory.products WHERE tenant_id = $1 AND code = $2`,
      [tenantId, code]
    );
    const p = prodRes.rows[0];
    if (!p) throw new NotFoundError(`Producto '${code}' no encontrado.`);

    const [locRes, lotRes] = await Promise.all([
      this.pool.query(
        `SELECT ubicacion, tipo_zona, stock, capacidad_max, es_principal
         FROM inventory.product_locations
         WHERE tenant_id = $1 AND product_code = $2
         ORDER BY es_principal DESC, ubicacion ASC`,
        [tenantId, code]
      ),
      this.pool.query(
        `SELECT id, lote, ubicacion, fecha_vencimiento, stock, estado
         FROM inventory.stock_lots
         WHERE tenant_id = $1 AND product_code = $2 AND stock > 0
         ORDER BY fecha_vencimiento ASC NULLS LAST, id ASC`,
        [tenantId, code]
      ),
    ]);

    return {
      product: {
        code: p.code,
        name: p.name,
        stockFisico: Number(p.stock),
        stockMinimo: Number(p.stock_minimo),
        stockMaximo: Number(p.stock_maximo),
        codBarras: p.cod_barras,
        ubicacion: p.ubicacion,
        active: p.active,
        estadoInventario: computeInventoryStatus(
          Number(p.stock),
          Number(p.stock_minimo),
          Number(p.stock_maximo)
        ),
      },
      locations: locRes.rows,
      lots: lotRes.rows,
    };
  }

  async adjustStock(input: AdjustStockInput): Promise<{ code: string; stockAnterior: number; stockNuevo: number }> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const code = input.code.trim();
    const delta = Math.trunc(Number(input.delta));
    if (!code) throw new ValidationError("El código SKU es obligatorio.");
    if (!Number.isFinite(delta) || delta === 0) {
      throw new ValidationError("El ajuste de stock debe ser un entero distinto de cero.");
    }
    const usuario = (input.usuario || "sistema").trim();
    const detalle = (input.detalle || "").trim();
    const movementType = (input.movementType || (delta > 0 ? "ajuste_positivo" : "ajuste_negativo")).trim();

    return withTransaction(this.pool, async (client) => {
      const rowRes = await client.query<{ stock: number }>(
        `SELECT stock FROM inventory.products WHERE tenant_id = $1 AND code = $2 FOR UPDATE`,
        [tenantId, code]
      );
      const row = rowRes.rows[0];
      if (!row) throw new NotFoundError(`Producto '${code}' no encontrado.`);

      const stockAnterior = Number(row.stock);
      const stockNuevo = stockAnterior + delta;
      if (stockNuevo < 0) {
        throw new InsufficientStockError(code, Math.abs(delta), stockAnterior);
      }

      await client.query(`UPDATE inventory.products SET stock = $1 WHERE tenant_id = $2 AND code = $3`, [
        stockNuevo,
        tenantId,
        code,
      ]);

      await client.query(
        `UPDATE inventory.stock_movements
         SET usuario = $1, movement_type = $2, detalle = $3, tenant_id = $5
         WHERE id = (
           SELECT id FROM inventory.stock_movements
           WHERE product_code = $4
           ORDER BY id DESC LIMIT 1
         )`,
        [usuario, movementType, detalle, code, tenantId]
      );

      return { code, stockAnterior, stockNuevo };
    }, { tenantId, username: usuario });
  }

  async listMovements(productCode?: string, limit = 100, tenantIdRaw = 1): Promise<StockMovementEntry[]> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const safeLimit = Math.min(300, Math.max(1, Number(limit || 100)));
    const hasCode = Boolean(productCode?.trim());
    const res = await this.pool.query<{
      id: number;
      product_code: string;
      product_name: string;
      quantity: number;
      movement_type: string;
      usuario: string;
      detalle: string;
      registered_at: Date;
    }>(
      `SELECT id, product_code, product_name, quantity, movement_type, usuario, detalle, registered_at
       FROM inventory.stock_movements
       WHERE tenant_id = $1 ${hasCode ? "AND product_code = $2" : ""}
       ORDER BY id DESC
       LIMIT ${hasCode ? "$3" : "$2"}`,
      hasCode ? [tenantId, productCode!.trim(), safeLimit] : [tenantId, safeLimit]
    );

    return res.rows.map((r) => ({
      id: Number(r.id),
      productCode: r.product_code,
      productName: r.product_name,
      quantity: Number(r.quantity),
      movementType: r.movement_type,
      usuario: r.usuario,
      detalle: r.detalle,
      registeredAt: r.registered_at.toISOString(),
    }));
  }

  async createProduct(input: CreateProductInput): Promise<ProductSummary> {
    const tenantId = Math.max(1, Math.trunc(Number(input.tenantId ?? 1)));
    const code = input.code.trim().toUpperCase();
    const name = input.name.trim();
    const stock = Math.max(0, Math.trunc(Number(input.stock ?? 0)));
    const stockMinimo = Math.max(0, Math.trunc(Number(input.stockMinimo ?? 5)));
    const stockMaximo = Math.max(stockMinimo, Math.trunc(Number(input.stockMaximo ?? 100)));

    if (!code || !name) {
      throw new ValidationError("code y name son obligatorios.");
    }

    return withTransaction(this.pool, async (client) => {
      const exists = await client.query(
        `SELECT 1 FROM inventory.products WHERE tenant_id = $1 AND code = $2`,
        [tenantId, code]
      );
      if ((exists.rowCount ?? 0) > 0) {
        throw new ConflictError(`El producto ${code} ya existe en el catálogo.`);
      }

      await client.query(
        `INSERT INTO inventory.products
           (tenant_id, code, name, stock, stock_minimo, stock_maximo, cod_barras, ubicacion, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true)`,
        [
          tenantId,
          code,
          name,
          stock,
          stockMinimo,
          stockMaximo,
          (input.codBarras ?? "").trim(),
          (input.ubicacion ?? "").trim().toUpperCase(),
        ]
      );

      if (stock > 0) {
        await client.query(
          `INSERT INTO inventory.stock_movements
             (tenant_id, product_code, product_name, quantity, movement_type, usuario, detalle)
           VALUES ($1, $2, $3, $4, 'ALTA_PRODUCTO', $5, 'Alta inicial desde operación')`,
          [tenantId, code, name, stock, input.usuario]
        );
      }

      return {
        code,
        name,
        stockFisico: stock,
        stockReservado: 0,
        stockDisponible: stock,
        stockMinimo,
        stockMaximo,
        codBarras: (input.codBarras ?? "").trim(),
        ubicacion: (input.ubicacion ?? "").trim().toUpperCase(),
        active: true,
        estadoInventario: computeInventoryStatus(stock, stockMinimo, stockMaximo),
      };
    }, { tenantId, username: input.usuario });
  }

  async listFormasIngreso(tenantIdRaw = 1, includeInactive = false): Promise<FormaIngresoRecord[]> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    return withTransaction(
      this.pool,
      async (client) => {
        const res = await client.query<{
          id: number;
          codigo: string;
          nombre: string;
          tipo_flujo: FormaIngresoRecord["tipoFlujo"];
          requiere_lote: boolean;
          activo: boolean;
        }>(
          `SELECT id, codigo, nombre, tipo_flujo, requiere_lote, activo
           FROM inventory.formas_ingreso
           WHERE tenant_id = $1 ${includeInactive ? "" : "AND activo = true"}
           ORDER BY id ASC`,
          [tenantId]
        );
        return res.rows.map((r) => ({
          id: Number(r.id),
          codigo: r.codigo,
          nombre: r.nombre,
          tipoFlujo: r.tipo_flujo,
          requiereLote: r.requiere_lote,
          activo: r.activo,
        }));
      },
      { tenantId }
    );
  }

  async upsertFormaIngreso(
    tenantIdRaw: number,
    input: {
      codigo: string;
      nombre: string;
      tipoFlujo: FormaIngresoRecord["tipoFlujo"];
      requiereLote?: boolean;
    }
  ): Promise<FormaIngresoRecord> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    const codigo = input.codigo.trim().toUpperCase();
    const nombre = input.nombre.trim();
    if (!codigo || !nombre) {
      throw new ValidationError("codigo y nombre son obligatorios.");
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const res = await client.query<{
          id: number;
          codigo: string;
          nombre: string;
          tipo_flujo: FormaIngresoRecord["tipoFlujo"];
          requiere_lote: boolean;
          activo: boolean;
        }>(
          `INSERT INTO inventory.formas_ingreso (tenant_id, codigo, nombre, tipo_flujo, requiere_lote, activo)
           VALUES ($1, $2, $3, $4, $5, true)
           ON CONFLICT (tenant_id, codigo)
           DO UPDATE SET
             nombre = EXCLUDED.nombre,
             tipo_flujo = EXCLUDED.tipo_flujo,
             requiere_lote = EXCLUDED.requiere_lote,
             activo = true
           RETURNING id, codigo, nombre, tipo_flujo, requiere_lote, activo`,
          [tenantId, codigo, nombre, input.tipoFlujo, Boolean(input.requiereLote)]
        );
        const r = res.rows[0];
        return {
          id: Number(r.id),
          codigo: r.codigo,
          nombre: r.nombre,
          tipoFlujo: r.tipo_flujo,
          requiereLote: r.requiere_lote,
          activo: r.activo,
        };
      },
      { tenantId }
    );
  }

  async setFormaIngresoActive(tenantIdRaw: number, id: number, activo: boolean): Promise<FormaIngresoRecord> {
    const tenantId = Math.max(1, Math.trunc(Number(tenantIdRaw)));
    return withTransaction(
      this.pool,
      async (client) => {
        const res = await client.query<{
          id: number;
          codigo: string;
          nombre: string;
          tipo_flujo: FormaIngresoRecord["tipoFlujo"];
          requiere_lote: boolean;
          activo: boolean;
        }>(
          `UPDATE inventory.formas_ingreso
           SET activo = $1
           WHERE id = $2 AND tenant_id = $3
           RETURNING id, codigo, nombre, tipo_flujo, requiere_lote, activo`,
          [activo, id, tenantId]
        );
        if ((res.rowCount ?? 0) === 0) {
          throw new NotFoundError(`Forma de ingreso #${id} no encontrada.`);
        }
        const r = res.rows[0];
        return {
          id: Number(r.id),
          codigo: r.codigo,
          nombre: r.nombre,
          tipoFlujo: r.tipo_flujo,
          requiereLote: r.requiere_lote,
          activo: r.activo,
        };
      },
      { tenantId }
    );
  }
}
