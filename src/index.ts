import { assertProductionSecurityConfig } from "./helpers/shared.js";
import { createGatewayApp, parseCorsOrigins } from "./server/app.js";
import { createMonolithGatewayApp } from "./server/monolith.js";

assertProductionSecurityConfig();

const port = Number.parseInt(process.env.PORT ?? "3000", 10);
const corsOrigin = parseCorsOrigins(process.env.CORS_ORIGIN ?? "http://localhost:5173");
const internalSecret = process.env.INTERNAL_SERVICE_SECRET;
const monolithMode = process.env.MONOLITH_MODE !== "false";

if (monolithMode) {
  const { app, close } = createMonolithGatewayApp({
    databaseUrl: process.env.DATABASE_URL,
    databaseUrls: {
      iam: process.env.DATABASE_URL_IAM,
      inventory: process.env.DATABASE_URL_INVENTORY,
      orders: process.env.DATABASE_URL_ORDERS,
      chat: process.env.DATABASE_URL_CHAT,
      audit: process.env.DATABASE_URL_AUDIT,
    },
    corsOrigin,
    internalSecret,
    sessionTtlMinutes: Number.parseInt(process.env.SESSION_TTL_MINUTES ?? "480", 10),
  });

  const server = app.listen(port, () => {
    console.log(`[stockagent-api:monolith] escuchando en puerto ${port}`);
  });

  const shutdown = () => {
    server.close(() => {
      void close().finally(() => process.exit(0));
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
} else {
  const app = createGatewayApp({
    iamBaseUrl: process.env.IAM_SERVICE_URL ?? "http://localhost:3001",
    inventoryBaseUrl: process.env.INVENTORY_SERVICE_URL ?? "http://localhost:3002",
    ordersBaseUrl: process.env.ORDERS_SERVICE_URL ?? "http://localhost:3003",
    chatBaseUrl: process.env.CHAT_SERVICE_URL ?? "http://localhost:3004",
    auditBaseUrl: process.env.AUDIT_SERVICE_URL ?? "http://localhost:3005",
    corsOrigin,
    internalSecret,
  });

  app.listen(port, () => {
    console.log(`[gateway] escuchando en puerto ${port}`);
  });
}
