import { createServicePool } from "../../connection/db.js";
import { createAuditApp } from "./app.js";
import { AuditRepository } from "./auditRepository.js";

export { createAuditApp, AuditRepository };

export function createAuditModule(options: {
  connectionString: string;
  internalSecret?: string;
}) {
  const pool = createServicePool({ connectionString: options.connectionString, schema: "audit" });
  const repo = new AuditRepository(pool);
  const app = createAuditApp(repo, options.internalSecret);
  return { pool, repo, app };
}
