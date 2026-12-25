import { createServicePool } from "../../connection/db.js";
import { createInventoryApp } from "./app.js";
import { CatalogRepository } from "./catalogRepository.js";
import { LocationsLotsRepository } from "./locationsLotsRepository.js";
import { ReservationsRepository } from "./reservationsRepository.js";

export { createInventoryApp, CatalogRepository, LocationsLotsRepository, ReservationsRepository };

export function createInventoryModule(options: {
  connectionString: string;
  internalSecret?: string;
}) {
  const pool = createServicePool({ connectionString: options.connectionString, schema: "inventory" });
  const catalogRepo = new CatalogRepository(pool);
  const reservationsRepo = new ReservationsRepository(pool);
  const locationsLotsRepo = new LocationsLotsRepository(pool);
  const app = createInventoryApp(catalogRepo, reservationsRepo, options.internalSecret, locationsLotsRepo);
  return { pool, catalogRepo, reservationsRepo, locationsLotsRepo, app };
}
