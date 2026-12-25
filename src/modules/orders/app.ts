import express, { type NextFunction, type Request, type Response } from "express";
import { StockAgentError, verifyInternalSecretToken } from "../../helpers/shared.js";
import type { BackorderRepository } from "./backorderRepository.js";
import type { ClientsRepository } from "./clientsRepository.js";
import type { DispatchRepository } from "./dispatchRepository.js";
import type { FulfillmentRepository } from "./fulfillmentRepository.js";
import type { OrdersRepository } from "./ordersRepository.js";
import type { PlansRepository } from "./plansRepository.js";
import type { RepartoRepository } from "./repartoRepository.js";
import type { RmaRepository } from "./rmaRepository.js";

export function createOrdersApp(
  ordersRepo: OrdersRepository,
  clientsRepo: ClientsRepository,
  dispatchRepo: DispatchRepository,
  repartoRepo: RepartoRepository,
  backorderRepo: BackorderRepository,
  fulfillmentRepo: FulfillmentRepository,
  rmaRepo: RmaRepository,
  internalSecret = process.env.INTERNAL_SERVICE_SECRET,
  plansRepo?: PlansRepository
): express.Express {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "orders" });
  });

  app.use((req, res, next) => {
    if (!verifyInternalSecretToken(internalSecret, req.header("x-internal-token"))) {
      return res.status(401).json({
        code: "INTERNAL_AUTH_REQUIRED",
        message: "Token de servicio interno inválido o ausente.",
      });
    }
    return next();
  });

  const getTenantId = (req: Request): number => {
    const parsed = Number(req.header("x-tenant-id") ?? 1);
    return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : 1;
  };

  app.get("/clients", async (req, res, next) => {
    try {
      const items = await clientsRepo.listClients(
        typeof req.query.search === "string" ? req.query.search : "",
        req.query.activeOnly !== "false",
        getTenantId(req)
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/clients", async (req, res, next) => {
    try {
      const client = await clientsRepo.createClient({
        tenantId: getTenantId(req),
        nombre: String(req.body?.nombre ?? ""),
        codigo: req.body?.codigo ? String(req.body.codigo) : undefined,
        direccion: req.body?.direccion ? String(req.body.direccion) : undefined,
      });
      res.status(201).json({ client });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/clients/:id/geocode", async (req, res, next) => {
    try {
      const client = await clientsRepo.updateClientGeocode({
        tenantId: getTenantId(req),
        clientId: Number(req.params.id),
        direccion: req.body?.direccion ? String(req.body.direccion) : undefined,
        lat: Number(req.body?.lat),
        lng: Number(req.body?.lng),
        direccionNormalizada: req.body?.direccionNormalizada
          ? String(req.body.direccionNormalizada)
          : undefined,
      });
      res.json({ client });
    } catch (err) {
      next(err);
    }
  });

  app.get("/orders", async (req, res, next) => {
    try {
      const result = await ordersRepo.listOrders({
        tenantId: getTenantId(req),
        search: typeof req.query.search === "string" ? req.query.search : undefined,
        estadoCiclo: typeof req.query.estadoCiclo === "string" ? req.query.estadoCiclo : undefined,
        limit: typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 50,
        offset: typeof req.query.offset === "string" ? Number.parseInt(req.query.offset, 10) : 0,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/orders/:id", async (req, res, next) => {
    try {
      const detail = await ordersRepo.getOrderDetail(Number(req.params.id), getTenantId(req));
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.post("/orders", async (req, res, next) => {
    try {
      const order = await ordersRepo.createOrder({
        tenantId: getTenantId(req),
        txId: req.body?.txId ? String(req.body.txId) : undefined,
        notaPedido: String(req.body?.notaPedido ?? ""),
        numeroPedido: req.body?.numeroPedido ? String(req.body.numeroPedido) : undefined,
        cliente: String(req.body?.cliente ?? ""),
        bultos: Number(req.body?.bultos ?? 1),
        logistica: String(req.body?.logistica ?? ""),
        armador: String(req.body?.armador ?? "sistema"),
        estadoCiclo: req.body?.estadoCiclo,
        items: Array.isArray(req.body?.items) ? req.body.items : [],
        rol: req.body?.rol ? String(req.body.rol) : undefined,
      });
      res.status(201).json({ order });
    } catch (err) {
      next(err);
    }
  });

  app.post("/orders/:id/state", async (req, res, next) => {
    try {
      const result = await ordersRepo.transitionState({
        tenantId: getTenantId(req),
        pedidoId: Number(req.params.id),
        estadoNuevo: String(req.body?.estadoNuevo ?? ""),
        usuario: String(req.body?.usuario ?? "sistema"),
        role: String(req.body?.role ?? ""),
        motivo: req.body?.motivo ? String(req.body.motivo) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/dispatch/local", async (req, res, next) => {
    try {
      const items = await dispatchRepo.listLocalPending(
        typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 100,
        getTenantId(req)
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/dispatch/:id/scan-bulto", async (req, res, next) => {
    try {
      const result = await dispatchRepo.scanPackage({
        tenantId: getTenantId(req),
        pedidoId: Number(req.params.id),
        bultoNum: Number(req.body?.bultoNum ?? 0),
        usuario: String(req.body?.usuario ?? "sistema"),
        role: String(req.body?.role ?? ""),
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/dispatch/:id/confirm", async (req, res, next) => {
    try {
      const result = await dispatchRepo.confirmLocalDispatch({
        tenantId: getTenantId(req),
        pedidoId: Number(req.params.id),
        usuario: String(req.body?.usuario ?? "sistema"),
        role: String(req.body?.role ?? ""),
        estadoDestino: req.body?.estadoDestino === "entregado" ? "entregado" : "despachado",
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/reparto/orders", async (req, res, next) => {
    try {
      const items = await repartoRepo.listRepartoOrders(
        typeof req.query.cadeteUsername === "string" ? req.query.cadeteUsername : undefined,
        getTenantId(req)
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/reparto/assign", async (req, res, next) => {
    try {
      const result = await repartoRepo.assignOrder({
        tenantId: getTenantId(req),
        pedidoId: Number(req.body?.pedidoId),
        cadeteUsername: String(req.body?.cadeteUsername ?? ""),
        asignadoPor: String(req.body?.asignadoPor ?? ""),
        nota: req.body?.nota ? String(req.body.nota) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/reparto/:id/accept", async (req, res, next) => {
    try {
      const result = await repartoRepo.acceptAssignment(
        Number(req.params.id),
        String(req.body?.cadeteUsername ?? "")
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/reparto/:id/deliver", async (req, res, next) => {
    try {
      const result = await repartoRepo.deliverWithGeofence({
        pedidoId: Number(req.params.id),
        cadeteUsername: String(req.body?.cadeteUsername ?? ""),
        lat: req.body?.lat !== undefined && req.body?.lat !== null ? Number(req.body.lat) : null,
        lng: req.body?.lng !== undefined && req.body?.lng !== null ? Number(req.body.lng) : null,
        accuracyM: req.body?.accuracyM !== undefined ? Number(req.body.accuracyM) : null,
        motivoExcepcion: req.body?.motivoExcepcion ? String(req.body.motivoExcepcion) : undefined,
        radiusMeters: req.body?.radiusMeters !== undefined ? Number(req.body.radiusMeters) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/reparto/location", async (req, res, next) => {
    try {
      const result = await repartoRepo.updateCadeteLocation({
        tenantId: getTenantId(req),
        username: String(req.body?.username ?? ""),
        lat: Number(req.body?.lat),
        lng: Number(req.body?.lng),
        accuracyM: req.body?.accuracyM !== undefined ? Number(req.body.accuracyM) : null,
        activo: req.body?.activo !== false,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/reparto/locations", async (req, res, next) => {
    try {
      const items = await repartoRepo.listLiveLocations(getTenantId(req));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.get("/backorders", async (req, res, next) => {
    try {
      const items = await backorderRepo.listBackorders(
        getTenantId(req),
        typeof req.query.estado === "string" ? req.query.estado : undefined
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/backorders", async (req, res, next) => {
    try {
      const item = await backorderRepo.registerBackorder({
        tenantId: getTenantId(req),
        pedidoId: Number(req.body?.pedidoId),
        pedidoItemId: Number(req.body?.pedidoItemId),
        cantidad: Number(req.body?.cantidad),
        prioridad: req.body?.prioridad ? String(req.body.prioridad) : "normal",
        etaEstimada: req.body?.etaEstimada ? String(req.body.etaEstimada) : undefined,
      });
      res.status(201).json({ backorder: item });
    } catch (err) {
      next(err);
    }
  });

  app.post("/backorders/allocate-fifo", async (req, res, next) => {
    try {
      const result = await backorderRepo.allocateFifo({
        tenantId: getTenantId(req),
        productCode: String(req.body?.productCode ?? ""),
        cantidadDisponible: Number(req.body?.cantidadDisponible ?? 0),
        usuario: String(req.body?.usuario ?? "sistema"),
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/orders/:id/shipments", async (req, res, next) => {
    try {
      const items = await fulfillmentRepo.listShipments(Number(req.params.id), getTenantId(req));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/orders/:id/shipments", async (req, res, next) => {
    try {
      const result = await fulfillmentRepo.createPartialShipment({
        tenantId: getTenantId(req),
        pedidoId: Number(req.params.id),
        logistica: req.body?.logistica ? String(req.body.logistica) : undefined,
        bultos: req.body?.bultos !== undefined ? Number(req.body.bultos) : 1,
        items: Array.isArray(req.body?.items) ? req.body.items : [],
        usuario: String(req.body?.usuario ?? "sistema"),
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/orders/:id/rma", async (req, res, next) => {
    try {
      const items = await rmaRepo.listRma(Number(req.params.id), getTenantId(req));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/orders/:id/rma", async (req, res, next) => {
    try {
      const result = await rmaRepo.registerRma({
        tenantId: getTenantId(req),
        pedidoId: Number(req.params.id),
        usuario: String(req.body?.usuario ?? "sistema"),
        role: String(req.body?.role ?? ""),
        motivo: String(req.body?.motivo ?? ""),
        lineas: Array.isArray(req.body?.lineas) ? req.body.lineas : [],
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  const requirePlansRepo = (): PlansRepository => {
    if (!plansRepo) {
      throw new StockAgentError("PlansRepository no inicializado.", "SERVICE_UNAVAILABLE", 503);
    }
    return plansRepo;
  };

  app.get("/plans/full", async (req, res, next) => {
    try {
      const items = await requirePlansRepo().listFullPlans(getTenantId(req));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.get("/plans/full/:id", async (req, res, next) => {
    try {
      const detail = await requirePlansRepo().getFullPlanDetail(getTenantId(req), Number(req.params.id));
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.post("/plans/full", async (req, res, next) => {
    try {
      const result = await requirePlansRepo().createFullPlan(getTenantId(req), {
        nombreEnvio: String(req.body?.nombreEnvio ?? ""),
        archivoExcel: req.body?.archivoExcel ? String(req.body.archivoExcel) : undefined,
        creadoPor: String(req.body?.creadoPor ?? "sistema"),
        pickerAsignado: req.body?.pickerAsignado ? String(req.body.pickerAsignado) : undefined,
        items: Array.isArray(req.body?.items) ? req.body.items : [],
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch("/plans/full/:id/items/:itemId", async (req, res, next) => {
    try {
      const result = await requirePlansRepo().recordFullItemProgress(getTenantId(req), {
        planId: Number(req.params.id),
        itemId: Number(req.params.itemId),
        deltaPickeada: Number(req.body?.deltaPickeada ?? 0),
        deltaDescontada: Number(req.body?.deltaDescontada ?? 0),
        picker: req.body?.picker ? String(req.body.picker) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/plans/full/:id/cierre", async (req, res, next) => {
    try {
      const tipo = req.body?.tipo === "final" ? "final" : "parcial";
      const result = await requirePlansRepo().closeFullPlan(getTenantId(req), {
        planId: Number(req.params.id),
        tipo,
        picker: String(req.body?.picker ?? "sistema"),
        detalleItems: req.body?.detalleItems,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/plans/fabrica", async (req, res, next) => {
    try {
      const items = await requirePlansRepo().listFactoryPlans(getTenantId(req));
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.get("/plans/fabrica/:id", async (req, res, next) => {
    try {
      const detail = await requirePlansRepo().getFactoryPlanDetail(getTenantId(req), Number(req.params.id));
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.post("/plans/fabrica", async (req, res, next) => {
    try {
      const result = await requirePlansRepo().createFactoryPlan(getTenantId(req), {
        nombreRemito: String(req.body?.nombreRemito ?? ""),
        archivoRemito: req.body?.archivoRemito ? String(req.body.archivoRemito) : undefined,
        creadoPor: String(req.body?.creadoPor ?? "sistema"),
        pickerAsignado: req.body?.pickerAsignado ? String(req.body.pickerAsignado) : undefined,
        items: Array.isArray(req.body?.items) ? req.body.items : [],
      });
      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.patch("/plans/fabrica/:id/items/:itemId", async (req, res, next) => {
    try {
      const result = await requirePlansRepo().recordFactoryItemProgress(getTenantId(req), {
        planId: Number(req.params.id),
        itemId: Number(req.params.itemId),
        deltaControlada: Number(req.body?.deltaControlada ?? 0),
        deltaIngresada: Number(req.body?.deltaIngresada ?? 0),
        picker: req.body?.picker ? String(req.body.picker) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/plans/fabrica/:id/cierre", async (req, res, next) => {
    try {
      const tipo = req.body?.tipo === "final" ? "final" : "parcial";
      const result = await requirePlansRepo().closeFactoryPlan(getTenantId(req), {
        planId: Number(req.params.id),
        tipo,
        picker: String(req.body?.picker ?? "sistema"),
        detalleItems: req.body?.detalleItems,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof StockAgentError) {
      return res.status(err.statusCode).json({
        code: err.code,
        message: err.message,
        context: err.context,
      });
    }
    return res.status(500).json({ code: "ORDERS_INTERNAL_ERROR", message: "Error interno en servicio Orders." });
  });

  return app;
}
