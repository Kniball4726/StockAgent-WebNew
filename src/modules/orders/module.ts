import { createServicePool } from "../../connection/db.js";
import { createOrdersApp } from "./app.js";
import { BackorderRepository } from "./backorderRepository.js";
import { ClientsRepository } from "./clientsRepository.js";
import { DispatchRepository } from "./dispatchRepository.js";
import { FulfillmentRepository } from "./fulfillmentRepository.js";
import { OrdersRepository } from "./ordersRepository.js";
import { PlansRepository } from "./plansRepository.js";
import { RepartoRepository } from "./repartoRepository.js";
import { RmaRepository } from "./rmaRepository.js";

export {
  createOrdersApp,
  BackorderRepository,
  ClientsRepository,
  DispatchRepository,
  FulfillmentRepository,
  OrdersRepository,
  PlansRepository,
  RepartoRepository,
  RmaRepository,
};

export function createOrdersModule(options: {
  connectionString: string;
  internalSecret?: string;
}) {
  const pool = createServicePool({ connectionString: options.connectionString, schema: "orders" });
  const ordersRepo = new OrdersRepository(pool);
  const clientsRepo = new ClientsRepository(pool);
  const dispatchRepo = new DispatchRepository(pool);
  const repartoRepo = new RepartoRepository(pool);
  const backorderRepo = new BackorderRepository(pool);
  const fulfillmentRepo = new FulfillmentRepository(pool);
  const rmaRepo = new RmaRepository(pool);
  const plansRepo = new PlansRepository(pool);
  const app = createOrdersApp(
    ordersRepo,
    clientsRepo,
    dispatchRepo,
    repartoRepo,
    backorderRepo,
    fulfillmentRepo,
    rmaRepo,
    options.internalSecret,
    plansRepo
  );
  return {
    pool,
    ordersRepo,
    clientsRepo,
    dispatchRepo,
    repartoRepo,
    backorderRepo,
    fulfillmentRepo,
    rmaRepo,
    plansRepo,
    app,
  };
}
