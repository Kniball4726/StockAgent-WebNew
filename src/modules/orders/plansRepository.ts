import type { Pool } from "pg";
import { withTransaction } from "../../connection/db.js";
import { StockAgentError } from "../../helpers/shared.js";

export type PlanEstado = "pendiente" | "en_proceso" | "completado" | "cancelado";
export type TipoCierrePlan = "parcial" | "final";

export interface FullPlanSummary {
  id: number;
  nombreEnvio: string;
  archivoExcel: string;
  creadoPor: string;
  estado: PlanEstado;
  articulosTotales: number;
  articulosPickeados: number;
  articulosDescontados: number;
  porcentaje: number;
  pickerAsignado: string;
  createdAt: string;
  updatedAt: string;
}

export interface FullPlanItem {
  id: number;
  planId: number;
  codigo: string;
  descripcion: string;
  cantidadSolicitada: number;
  cantidadPickeada: number;
  cantidadDescontada: number;
  completado: boolean;
}

export interface FactoryPlanSummary {
  id: number;
  nombreRemito: string;
  archivoRemito: string;
  creadoPor: string;
  estado: PlanEstado;
  articulosEsperados: number;
  articulosControlados: number;
  articulosIngresados: number;
  porcentaje: number;
  pickerAsignado: string;
  createdAt: string;
  updatedAt: string;
}

export interface FactoryPlanItem {
  id: number;
  planId: number;
  codigo: string;
  descripcion: string;
  cantidadEsperada: number;
  cantidadControlada: number;
  cantidadIngresada: number;
  completado: boolean;
}

/**
 * Calcula el porcentaje de avance acotado entre 0 y 100 con 2 decimales.
 */
export function calculatePlanPercentage(total: number, completed: number): number {
  if (total <= 0) return 0;
  const raw = (Math.max(0, completed) / total) * 100;
  return Math.min(100, Math.round(raw * 100) / 100);
}

function mapFullPlan(row: Record<string, unknown>): FullPlanSummary {
  return {
    id: Number(row.id),
    nombreEnvio: String(row.nombre_envio),
    archivoExcel: String(row.archivo_excel),
    creadoPor: String(row.creado_por),
    estado: String(row.estado) as PlanEstado,
    articulosTotales: Number(row.articulos_totales),
    articulosPickeados: Number(row.articulos_pickeados),
    articulosDescontados: Number(row.articulos_descontados),
    porcentaje: Number(row.porcentaje),
    pickerAsignado: String(row.picker_asignado ?? ""),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapFullItem(row: Record<string, unknown>): FullPlanItem {
  return {
    id: Number(row.id),
    planId: Number(row.plan_id),
    codigo: String(row.codigo),
    descripcion: String(row.descripcion ?? ""),
    cantidadSolicitada: Number(row.cantidad_solicitada),
    cantidadPickeada: Number(row.cantidad_pickeada),
    cantidadDescontada: Number(row.cantidad_descontada),
    completado: Boolean(row.completado),
  };
}

function mapFactoryPlan(row: Record<string, unknown>): FactoryPlanSummary {
  return {
    id: Number(row.id),
    nombreRemito: String(row.nombre_remito),
    archivoRemito: String(row.archivo_remito),
    creadoPor: String(row.creado_por),
    estado: String(row.estado) as PlanEstado,
    articulosEsperados: Number(row.articulos_esperados),
    articulosControlados: Number(row.articulos_controlados),
    articulosIngresados: Number(row.articulos_ingresados),
    porcentaje: Number(row.porcentaje),
    pickerAsignado: String(row.picker_asignado ?? ""),
    createdAt: new Date(String(row.created_at)).toISOString(),
    updatedAt: new Date(String(row.updated_at)).toISOString(),
  };
}

function mapFactoryItem(row: Record<string, unknown>): FactoryPlanItem {
  return {
    id: Number(row.id),
    planId: Number(row.plan_id),
    codigo: String(row.codigo),
    descripcion: String(row.descripcion ?? ""),
    cantidadEsperada: Number(row.cantidad_esperada),
    cantidadControlada: Number(row.cantidad_controlada),
    cantidadIngresada: Number(row.cantidad_ingresada),
    completado: Boolean(row.completado),
  };
}

export class PlansRepository {
  constructor(private readonly pool: Pool) {}

  async listFullPlans(tenantId = 1): Promise<FullPlanSummary[]> {
    return withTransaction(
      this.pool,
      async (client) => {
        const res = await client.query(
          `SELECT * FROM orders.planes_mercado_full WHERE tenant_id = $1 ORDER BY id DESC LIMIT 100`,
          [tenantId]
        );
        return res.rows.map(mapFullPlan);
      },
      { tenantId }
    );
  }

  async getFullPlanDetail(tenantId: number, planId: number): Promise<{ plan: FullPlanSummary; items: FullPlanItem[] }> {
    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `SELECT * FROM orders.planes_mercado_full WHERE id = $1 AND tenant_id = $2`,
          [planId, tenantId]
        );
        if (planRes.rowCount === 0) {
          throw new StockAgentError(`Plan Full #${planId} no encontrado.`, "PLAN_NOT_FOUND", 404);
        }
        const itemsRes = await client.query(
          `SELECT * FROM orders.plan_mercado_full_items WHERE plan_id = $1 AND tenant_id = $2 ORDER BY id ASC`,
          [planId, tenantId]
        );
        return { plan: mapFullPlan(planRes.rows[0]), items: itemsRes.rows.map(mapFullItem) };
      },
      { tenantId }
    );
  }

  async createFullPlan(
    tenantId: number,
    input: {
      nombreEnvio: string;
      archivoExcel?: string;
      creadoPor: string;
      pickerAsignado?: string;
      items: Array<{ codigo: string; descripcion?: string; cantidadSolicitada: number }>;
    }
  ): Promise<{ plan: FullPlanSummary; items: FullPlanItem[] }> {
    const nombreEnvio = input.nombreEnvio.trim();
    if (!nombreEnvio || !Array.isArray(input.items) || input.items.length === 0) {
      throw new StockAgentError("nombreEnvio e items no vacíos son obligatorios.", "VALIDATION_ERROR", 400);
    }
    const total = input.items.reduce((acc, it) => acc + Math.max(0, Number(it.cantidadSolicitada) || 0), 0);
    if (total <= 0) {
      throw new StockAgentError("La cantidad total solicitada debe ser mayor a cero.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `INSERT INTO orders.planes_mercado_full
             (tenant_id, nombre_envio, archivo_excel, creado_por, estado, articulos_totales, picker_asignado)
           VALUES ($1, $2, $3, $4, 'pendiente', $5, $6)
           RETURNING *`,
          [tenantId, nombreEnvio, input.archivoExcel ?? "api-json", input.creadoPor, total, input.pickerAsignado ?? ""]
        );
        const plan = mapFullPlan(planRes.rows[0]);
        const items: FullPlanItem[] = [];
        for (const it of input.items) {
          const itemRes = await client.query(
            `INSERT INTO orders.plan_mercado_full_items
               (tenant_id, plan_id, codigo, descripcion, cantidad_solicitada)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [tenantId, plan.id, it.codigo.trim(), it.descripcion ?? "", Number(it.cantidadSolicitada)]
          );
          items.push(mapFullItem(itemRes.rows[0]));
        }
        return { plan, items };
      },
      { tenantId }
    );
  }

  async recordFullItemProgress(
    tenantId: number,
    input: { planId: number; itemId: number; deltaPickeada: number; deltaDescontada?: number; picker?: string }
  ): Promise<{ plan: FullPlanSummary; item: FullPlanItem }> {
    const deltaPick = Number(input.deltaPickeada) || 0;
    const deltaDesc = Number(input.deltaDescontada) || 0;
    if (deltaPick < 0 || deltaDesc < 0 || (deltaPick === 0 && deltaDesc === 0)) {
      throw new StockAgentError("Debe informar un avance positivo.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `SELECT * FROM orders.planes_mercado_full WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [input.planId, tenantId]
        );
        if (planRes.rowCount === 0) {
          throw new StockAgentError(`Plan Full #${input.planId} no encontrado.`, "PLAN_NOT_FOUND", 404);
        }
        const planRow = planRes.rows[0];
        if (planRow.estado === "completado" || planRow.estado === "cancelado") {
          throw new StockAgentError(`El plan #${input.planId} ya está ${planRow.estado}.`, "PLAN_CLOSED", 409);
        }

        const itemRes = await client.query(
          `SELECT * FROM orders.plan_mercado_full_items WHERE id = $1 AND plan_id = $2 AND tenant_id = $3 FOR UPDATE`,
          [input.itemId, input.planId, tenantId]
        );
        if (itemRes.rowCount === 0) {
          throw new StockAgentError(`Ítem #${input.itemId} no encontrado en plan.`, "PLAN_ITEM_NOT_FOUND", 404);
        }
        const row = itemRes.rows[0];
        const nextPick = Number(row.cantidad_pickeada) + deltaPick;
        const nextDesc = Number(row.cantidad_descontada) + deltaDesc;
        const completado = nextPick >= Number(row.cantidad_solicitada);

        const updItem = await client.query(
          `UPDATE orders.plan_mercado_full_items
           SET cantidad_pickeada = $1, cantidad_descontada = $2, completado = $3
           WHERE id = $4 AND tenant_id = $5
           RETURNING *`,
          [nextPick, nextDesc, completado, input.itemId, tenantId]
        );

        const nextTotalPick = Number(planRow.articulos_pickeados) + deltaPick;
        const nextTotalDesc = Number(planRow.articulos_descontados) + deltaDesc;
        const porcentaje = calculatePlanPercentage(Number(planRow.articulos_totales), nextTotalPick);

        const updPlan = await client.query(
          `UPDATE orders.planes_mercado_full
           SET articulos_pickeados = $1,
               articulos_descontados = $2,
               porcentaje = $3,
               estado = 'en_proceso',
               picker_asignado = COALESCE(NULLIF($4, ''), picker_asignado)
           WHERE id = $5 AND tenant_id = $6
           RETURNING *`,
          [nextTotalPick, nextTotalDesc, porcentaje, input.picker ?? "", input.planId, tenantId]
        );

        return { plan: mapFullPlan(updPlan.rows[0]), item: mapFullItem(updItem.rows[0]) };
      },
      { tenantId }
    );
  }

  async closeFullPlan(
    tenantId: number,
    input: { planId: number; tipo: TipoCierrePlan; picker: string; detalleItems?: Record<string, unknown> }
  ): Promise<{ plan: FullPlanSummary; cierreId: number }> {
    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `SELECT * FROM orders.planes_mercado_full WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [input.planId, tenantId]
        );
        if (planRes.rowCount === 0) {
          throw new StockAgentError(`Plan Full #${input.planId} no encontrado.`, "PLAN_NOT_FOUND", 404);
        }
        const planRow = planRes.rows[0];
        if (planRow.estado === "cancelado" || planRow.estado === "completado") {
          throw new StockAgentError(`Plan #${input.planId} ya está ${planRow.estado}.`, "PLAN_CLOSED", 409);
        }

        const cierreRes = await client.query(
          `INSERT INTO orders.cierres_parciales_full
             (tenant_id, plan_id, tipo, picker, articulos_descontados, detalle_items)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           RETURNING id`,
          [
            tenantId,
            input.planId,
            input.tipo,
            input.picker,
            Number(planRow.articulos_descontados),
            JSON.stringify(input.detalleItems ?? {}),
          ]
        );

        const nextEstado: PlanEstado = input.tipo === "final" ? "completado" : "en_proceso";
        const updPlan = await client.query(
          `UPDATE orders.planes_mercado_full SET estado = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *`,
          [nextEstado, input.planId, tenantId]
        );
        return { plan: mapFullPlan(updPlan.rows[0]), cierreId: Number(cierreRes.rows[0].id) };
      },
      { tenantId }
    );
  }

  async listFactoryPlans(tenantId = 1): Promise<FactoryPlanSummary[]> {
    return withTransaction(
      this.pool,
      async (client) => {
        const res = await client.query(
          `SELECT * FROM orders.planes_ingreso_fabrica WHERE tenant_id = $1 ORDER BY id DESC LIMIT 100`,
          [tenantId]
        );
        return res.rows.map(mapFactoryPlan);
      },
      { tenantId }
    );
  }

  async getFactoryPlanDetail(
    tenantId: number,
    planId: number
  ): Promise<{ plan: FactoryPlanSummary; items: FactoryPlanItem[] }> {
    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `SELECT * FROM orders.planes_ingreso_fabrica WHERE id = $1 AND tenant_id = $2`,
          [planId, tenantId]
        );
        if (planRes.rowCount === 0) {
          throw new StockAgentError(`Plan Fábrica #${planId} no encontrado.`, "PLAN_NOT_FOUND", 404);
        }
        const itemsRes = await client.query(
          `SELECT * FROM orders.plan_ingreso_fabrica_items WHERE plan_id = $1 AND tenant_id = $2 ORDER BY id ASC`,
          [planId, tenantId]
        );
        return { plan: mapFactoryPlan(planRes.rows[0]), items: itemsRes.rows.map(mapFactoryItem) };
      },
      { tenantId }
    );
  }

  async createFactoryPlan(
    tenantId: number,
    input: {
      nombreRemito: string;
      archivoRemito?: string;
      creadoPor: string;
      pickerAsignado?: string;
      items: Array<{ codigo: string; descripcion?: string; cantidadEsperada: number }>;
    }
  ): Promise<{ plan: FactoryPlanSummary; items: FactoryPlanItem[] }> {
    const nombreRemito = input.nombreRemito.trim();
    if (!nombreRemito || !Array.isArray(input.items) || input.items.length === 0) {
      throw new StockAgentError("nombreRemito e items no vacíos son obligatorios.", "VALIDATION_ERROR", 400);
    }
    const total = input.items.reduce((acc, it) => acc + Math.max(0, Number(it.cantidadEsperada) || 0), 0);
    if (total <= 0) {
      throw new StockAgentError("La cantidad total esperada debe ser mayor a cero.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `INSERT INTO orders.planes_ingreso_fabrica
             (tenant_id, nombre_remito, archivo_remito, creado_por, estado, articulos_esperados, picker_asignado)
           VALUES ($1, $2, $3, $4, 'pendiente', $5, $6)
           RETURNING *`,
          [tenantId, nombreRemito, input.archivoRemito ?? "api-json", input.creadoPor, total, input.pickerAsignado ?? ""]
        );
        const plan = mapFactoryPlan(planRes.rows[0]);
        const items: FactoryPlanItem[] = [];
        for (const it of input.items) {
          const itemRes = await client.query(
            `INSERT INTO orders.plan_ingreso_fabrica_items
               (tenant_id, plan_id, codigo, descripcion, cantidad_esperada)
             VALUES ($1, $2, $3, $4, $5)
             RETURNING *`,
            [tenantId, plan.id, it.codigo.trim(), it.descripcion ?? "", Number(it.cantidadEsperada)]
          );
          items.push(mapFactoryItem(itemRes.rows[0]));
        }
        return { plan, items };
      },
      { tenantId }
    );
  }

  async recordFactoryItemProgress(
    tenantId: number,
    input: { planId: number; itemId: number; deltaControlada: number; deltaIngresada?: number; picker?: string }
  ): Promise<{ plan: FactoryPlanSummary; item: FactoryPlanItem }> {
    const deltaCtrl = Number(input.deltaControlada) || 0;
    const deltaIng = Number(input.deltaIngresada) || 0;
    if (deltaCtrl < 0 || deltaIng < 0 || (deltaCtrl === 0 && deltaIng === 0)) {
      throw new StockAgentError("Debe informar un avance positivo.", "VALIDATION_ERROR", 400);
    }

    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `SELECT * FROM orders.planes_ingreso_fabrica WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [input.planId, tenantId]
        );
        if (planRes.rowCount === 0) {
          throw new StockAgentError(`Plan Fábrica #${input.planId} no encontrado.`, "PLAN_NOT_FOUND", 404);
        }
        const planRow = planRes.rows[0];
        if (planRow.estado === "completado" || planRow.estado === "cancelado") {
          throw new StockAgentError(`El plan #${input.planId} ya está ${planRow.estado}.`, "PLAN_CLOSED", 409);
        }

        const itemRes = await client.query(
          `SELECT * FROM orders.plan_ingreso_fabrica_items WHERE id = $1 AND plan_id = $2 AND tenant_id = $3 FOR UPDATE`,
          [input.itemId, input.planId, tenantId]
        );
        if (itemRes.rowCount === 0) {
          throw new StockAgentError(`Ítem #${input.itemId} no encontrado en plan.`, "PLAN_ITEM_NOT_FOUND", 404);
        }
        const row = itemRes.rows[0];
        const nextCtrl = Number(row.cantidad_controlada) + deltaCtrl;
        const nextIng = Number(row.cantidad_ingresada) + deltaIng;
        const completado = nextCtrl >= Number(row.cantidad_esperada);

        const updItem = await client.query(
          `UPDATE orders.plan_ingreso_fabrica_items
           SET cantidad_controlada = $1, cantidad_ingresada = $2, completado = $3
           WHERE id = $4 AND tenant_id = $5
           RETURNING *`,
          [nextCtrl, nextIng, completado, input.itemId, tenantId]
        );

        const nextTotalCtrl = Number(planRow.articulos_controlados) + deltaCtrl;
        const nextTotalIng = Number(planRow.articulos_ingresados) + deltaIng;
        const porcentaje = calculatePlanPercentage(Number(planRow.articulos_esperados), nextTotalCtrl);

        const updPlan = await client.query(
          `UPDATE orders.planes_ingreso_fabrica
           SET articulos_controlados = $1,
               articulos_ingresados = $2,
               porcentaje = $3,
               estado = 'en_proceso',
               picker_asignado = COALESCE(NULLIF($4, ''), picker_asignado)
           WHERE id = $5 AND tenant_id = $6
           RETURNING *`,
          [nextTotalCtrl, nextTotalIng, porcentaje, input.picker ?? "", input.planId, tenantId]
        );

        return { plan: mapFactoryPlan(updPlan.rows[0]), item: mapFactoryItem(updItem.rows[0]) };
      },
      { tenantId }
    );
  }

  async closeFactoryPlan(
    tenantId: number,
    input: { planId: number; tipo: TipoCierrePlan; picker: string; detalleItems?: Record<string, unknown> }
  ): Promise<{ plan: FactoryPlanSummary; cierreId: number }> {
    return withTransaction(
      this.pool,
      async (client) => {
        const planRes = await client.query(
          `SELECT * FROM orders.planes_ingreso_fabrica WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
          [input.planId, tenantId]
        );
        if (planRes.rowCount === 0) {
          throw new StockAgentError(`Plan Fábrica #${input.planId} no encontrado.`, "PLAN_NOT_FOUND", 404);
        }
        const planRow = planRes.rows[0];
        if (planRow.estado === "cancelado" || planRow.estado === "completado") {
          throw new StockAgentError(`Plan #${input.planId} ya está ${planRow.estado}.`, "PLAN_CLOSED", 409);
        }

        const cierreRes = await client.query(
          `INSERT INTO orders.cierres_parciales_fabrica
             (tenant_id, plan_id, tipo, picker, articulos_ingresados, detalle_items)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb)
           RETURNING id`,
          [
            tenantId,
            input.planId,
            input.tipo,
            input.picker,
            Number(planRow.articulos_ingresados),
            JSON.stringify(input.detalleItems ?? {}),
          ]
        );

        const nextEstado: PlanEstado = input.tipo === "final" ? "completado" : "en_proceso";
        const updPlan = await client.query(
          `UPDATE orders.planes_ingreso_fabrica SET estado = $1 WHERE id = $2 AND tenant_id = $3 RETURNING *`,
          [nextEstado, input.planId, tenantId]
        );
        return { plan: mapFactoryPlan(updPlan.rows[0]), cierreId: Number(cierreRes.rows[0].id) };
      },
      { tenantId }
    );
  }
}
