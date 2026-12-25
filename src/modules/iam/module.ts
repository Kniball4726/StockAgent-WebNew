import { createServicePool } from "../../connection/db.js";
import { createIamApp } from "./app.js";
import { IamRepository } from "./iamRepository.js";
import { TenantsRepository } from "./tenantsRepository.js";

export { createIamApp, IamRepository, TenantsRepository };

export function createIamModule(options: {
  connectionString: string;
  sessionTtlMinutes?: number;
  internalSecret?: string;
}) {
  const pool = createServicePool({ connectionString: options.connectionString, schema: "iam" });
  const repo = new IamRepository(pool);
  const tenantsRepo = new TenantsRepository(pool);
  const app = createIamApp(repo, tenantsRepo, options.sessionTtlMinutes ?? 480, options.internalSecret);
  return { pool, repo, tenantsRepo, app };
}
