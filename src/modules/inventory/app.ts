import express, { type NextFunction, type Request, type Response } from "express";
import { StockAgentError, verifyInternalSecretToken } from "../../helpers/shared.js";
import type { CatalogRepository } from "./catalogRepository.js";
import type { LocationsLotsRepository } from "./locationsLotsRepository.js";
import type { ReservationsRepository } from "./reservationsRepository.js";

export function createInventoryApp(
  catalogRepo: CatalogRepository,
  reservationsRepo: ReservationsRepository,
  internalSecret = process.env.INTERNAL_SERVICE_SECRET,
  locationsLotsRepo?: LocationsLotsRepository
): express.Express {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "inventory" });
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

  app.get("/products", async (req, res, next) => {
    try {
      const result = await catalogRepo.listProducts({
        tenantId: getTenantId(req),
        search: typeof req.query.search === "string" ? req.query.search : undefined,
        activeOnly: req.query.activeOnly === "false" ? false : true,
        limit: typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 50,
        offset: typeof req.query.offset === "string" ? Number.parseInt(req.query.offset, 10) : 0,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/products/:code", async (req, res, next) => {
    try {
      const detail = await catalogRepo.getProductDetail(req.params.code, getTenantId(req));
      res.json(detail);
    } catch (err) {
      next(err);
    }
  });

  app.post("/products", async (req, res, next) => {
    try {
      const product = await catalogRepo.createProduct({
        tenantId: getTenantId(req),
        code: String(req.body?.code ?? ""),
        name: String(req.body?.name ?? ""),
        stock: req.body?.stock !== undefined ? Number(req.body.stock) : 0,
        stockMinimo: req.body?.stockMinimo !== undefined ? Number(req.body.stockMinimo) : undefined,
        stockMaximo: req.body?.stockMaximo !== undefined ? Number(req.body.stockMaximo) : undefined,
        codBarras: req.body?.codBarras ? String(req.body.codBarras) : undefined,
        ubicacion: req.body?.ubicacion ? String(req.body.ubicacion) : undefined,
        usuario: String(req.body?.usuario ?? "sistema"),
      });
      res.status(201).json({ product });
    } catch (err) {
      next(err);
    }
  });

  app.get("/formas-ingreso", async (req, res, next) => {
    try {
      const items = await catalogRepo.listFormasIngreso(
        getTenantId(req),
        req.query.includeInactive === "true"
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/formas-ingreso", async (req, res, next) => {
    try {
      const forma = await catalogRepo.upsertFormaIngreso(getTenantId(req), {
        codigo: String(req.body?.codigo ?? ""),
        nombre: String(req.body?.nombre ?? ""),
        tipoFlujo: req.body?.tipoFlujo ?? "ajuste_positivo",
        requiereLote: Boolean(req.body?.requiereLote),
      });
      res.status(201).json({ forma });
    } catch (err) {
      next(err);
    }
  });

  app.patch("/formas-ingreso/:id/status", async (req, res, next) => {
    try {
      const forma = await catalogRepo.setFormaIngresoActive(
        getTenantId(req),
        Number(req.params.id),
        Boolean(req.body?.activo)
      );
      res.json({ forma });
    } catch (err) {
      next(err);
    }
  });

  app.post("/products/:code/adjust", async (req, res, next) => {
    try {
      const result = await catalogRepo.adjustStock({
        tenantId: getTenantId(req),
        code: req.params.code,
        delta: Number(req.body?.delta),
        movementType: req.body?.movementType ? String(req.body.movementType) : undefined,
        usuario: String(req.body?.usuario ?? "sistema"),
        detalle: req.body?.detalle ? String(req.body.detalle) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/movements", async (req, res, next) => {
    try {
      const items = await catalogRepo.listMovements(
        typeof req.query.productCode === "string" ? req.query.productCode : undefined,
        typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 100,
        getTenantId(req)
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/reservations/reserve", async (req, res, next) => {
    try {
      const result = await reservationsRepo.reserveStock({
        tenantId: getTenantId(req),
        referenciaTipo: req.body?.referenciaTipo ? String(req.body.referenciaTipo) : "pedido",
        referenciaId: String(req.body?.referenciaId ?? ""),
        items: Array.isArray(req.body?.items) ? req.body.items : [],
        usuario: String(req.body?.usuario ?? "sistema"),
        nota: req.body?.nota ? String(req.body.nota) : undefined,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.post("/reservations/release", async (req, res, next) => {
    try {
      const result = await reservationsRepo.releaseReservation(
        String(req.body?.referenciaTipo ?? "pedido"),
        String(req.body?.referenciaId ?? ""),
        getTenantId(req)
      );
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/locations", async (req, res, next) => {
    try {
      if (!locationsLotsRepo) {
        throw new StockAgentError("LocationsLotsRepository no inicializado.", "SERVICE_UNAVAILABLE", 503);
      }
      const items = await locationsLotsRepo.listLocations(getTenantId(req), {
        productCode: typeof req.query.productCode === "string" ? req.query.productCode : undefined,
        ubicacion: typeof req.query.ubicacion === "string" ? req.query.ubicacion : undefined,
      });
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/locations", async (req, res, next) => {
    try {
      if (!locationsLotsRepo) {
        throw new StockAgentError("LocationsLotsRepository no inicializado.", "SERVICE_UNAVAILABLE", 503);
      }
      const location = await locationsLotsRepo.upsertLocation(getTenantId(req), {
        productCode: String(req.body?.productCode ?? ""),
        ubicacion: String(req.body?.ubicacion ?? ""),
        tipoZona: req.body?.tipoZona,
        stock: req.body?.stock !== undefined ? Number(req.body.stock) : undefined,
        capacidadMax: req.body?.capacidadMax !== undefined ? Number(req.body.capacidadMax) : undefined,
        esPrincipal: req.body?.esPrincipal !== undefined ? Boolean(req.body.esPrincipal) : undefined,
      });
      res.status(201).json({ location });
    } catch (err) {
      next(err);
    }
  });

  app.post("/locations/transfer", async (req, res, next) => {
    try {
      if (!locationsLotsRepo) {
        throw new StockAgentError("LocationsLotsRepository no inicializado.", "SERVICE_UNAVAILABLE", 503);
      }
      const result = await locationsLotsRepo.transferLocationStock(getTenantId(req), {
        productCode: String(req.body?.productCode ?? ""),
        origenUbicacion: String(req.body?.origenUbicacion ?? ""),
        destinoUbicacion: String(req.body?.destinoUbicacion ?? ""),
        cantidad: Number(req.body?.cantidad),
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get("/lots", async (req, res, next) => {
    try {
      if (!locationsLotsRepo) {
        throw new StockAgentError("LocationsLotsRepository no inicializado.", "SERVICE_UNAVAILABLE", 503);
      }
      const items = await locationsLotsRepo.listLotsFefo(
        getTenantId(req),
        typeof req.query.productCode === "string" ? req.query.productCode : undefined,
        req.query.includeExhausted === "true"
      );
      res.json({ items });
    } catch (err) {
      next(err);
    }
  });

  app.post("/lots", async (req, res, next) => {
    try {
      if (!locationsLotsRepo) {
        throw new StockAgentError("LocationsLotsRepository no inicializado.", "SERVICE_UNAVAILABLE", 503);
      }
      const lot = await locationsLotsRepo.createOrAddLot(getTenantId(req), {
        productCode: String(req.body?.productCode ?? ""),
        lote: String(req.body?.lote ?? ""),
        ubicacion: req.body?.ubicacion ? String(req.body.ubicacion) : undefined,
        fechaVencimiento: req.body?.fechaVencimiento ? String(req.body.fechaVencimiento) : null,
        stock: Number(req.body?.stock),
        notas: req.body?.notas ? String(req.body.notas) : undefined,
      });
      res.status(201).json({ lot });
    } catch (err) {
      next(err);
    }
  });

  app.post("/lots/consume", async (req, res, next) => {
    try {
      if (!locationsLotsRepo) {
        throw new StockAgentError("LocationsLotsRepository no inicializado.", "SERVICE_UNAVAILABLE", 503);
      }
      const result = await locationsLotsRepo.consumeLotsFefo(getTenantId(req), {
        productCode: String(req.body?.productCode ?? ""),
        cantidad: Number(req.body?.cantidad),
        ubicacion: req.body?.ubicacion ? String(req.body.ubicacion) : undefined,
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
    return res.status(500).json({ code: "INVENTORY_INTERNAL_ERROR", message: "Error interno en servicio Inventory." });
  });

  return app;
}
