import { createAuditModule } from "../modules/audit/module.js";
import { createChatModule } from "../modules/chat/module.js";
import { createIamModule } from "../modules/iam/module.js";
import { createInventoryModule } from "../modules/inventory/module.js";
import { createOrdersModule } from "../modules/orders/module.js";
import { createGatewayApp } from "./app.js";
import { createDirectAuditClient } from "../helpers/auditClient.js";
import { registerInProcessService } from "../helpers/inProcessTransport.js";

export interface MonolithOptions {
  databaseUrl?: string;
  databaseUrls?: {
    iam?: string;
    inventory?: string;
    orders?: string;
    chat?: string;
    audit?: string;
  };
  corsOrigin: string | string[];
  internalSecret?: string;
  sessionTtlMinutes?: number;
}

function resolveDbUrl(specific: string | undefined, fallback: string | undefined, label: string): string {
  const url = (specific ?? fallback ?? "").trim();
  if (!url) {
    throw new Error(`Falta cadena de conexión Postgres para ${label} (define DATABASE_URL o DATABASE_URL_${label}).`);
  }
  return url;
}

/**
 * Construye el Monolito Modular en un único servidor Express con los 5 módulos
 * aislados por schema Postgres y conectados en memoria sin puertos extra.
 */
export function createMonolithGatewayApp(options: MonolithOptions) {
  const iamUrl = resolveDbUrl(options.databaseUrls?.iam, options.databaseUrl, "IAM");
  const inventoryUrl = resolveDbUrl(options.databaseUrls?.inventory, options.databaseUrl, "INVENTORY");
  const ordersUrl = resolveDbUrl(options.databaseUrls?.orders, options.databaseUrl, "ORDERS");
  const chatUrl = resolveDbUrl(options.databaseUrls?.chat, options.databaseUrl, "CHAT");
  const auditUrl = resolveDbUrl(options.databaseUrls?.audit, options.databaseUrl, "AUDIT");

  const iam = createIamModule({
    connectionString: iamUrl,
    sessionTtlMinutes: options.sessionTtlMinutes,
    internalSecret: options.internalSecret,
  });
  const inventory = createInventoryModule({
    connectionString: inventoryUrl,
    internalSecret: options.internalSecret,
  });
  const orders = createOrdersModule({
    connectionString: ordersUrl,
    internalSecret: options.internalSecret,
  });
  const chat = createChatModule({
    connectionString: chatUrl,
    internalSecret: options.internalSecret,
  });
  const audit = createAuditModule({
    connectionString: auditUrl,
    internalSecret: options.internalSecret,
  });

  registerInProcessService("http://iam.local", iam.app);
  registerInProcessService("http://inventory.local", inventory.app);
  registerInProcessService("http://orders.local", orders.app);
  registerInProcessService("http://chat.local", chat.app);
  registerInProcessService("http://audit.local", audit.app);

  const app = createGatewayApp({
    iamBaseUrl: "http://iam.local",
    inventoryBaseUrl: "http://inventory.local",
    ordersBaseUrl: "http://orders.local",
    chatBaseUrl: "http://chat.local",
    auditBaseUrl: "http://audit.local",
    corsOrigin: options.corsOrigin,
    internalSecret: options.internalSecret,
    auditClient: createDirectAuditClient(audit.repo),
  });

  const ttlMinutes = options.sessionTtlMinutes ?? 480;
  const cleanupTimer = setInterval(() => {
    void iam.repo.purgeExpiredSessions(ttlMinutes).catch((err) => {
      console.error("[iam:cleanup] Error purgando sesiones expiradas:", err);
    });
  }, 15 * 60_000);
  cleanupTimer.unref();

  const close = async () => {
    clearInterval(cleanupTimer);
    await Promise.all([
      iam.pool.end(),
      inventory.pool.end(),
      orders.pool.end(),
      chat.pool.end(),
      audit.pool.end(),
    ]);
  };

  return { app, close };
}
