import { createServicePool } from "../../connection/db.js";
import { createChatApp } from "./app.js";
import { ChatRepository } from "./chatRepository.js";

export { createChatApp, ChatRepository };

export function createChatModule(options: {
  connectionString: string;
  internalSecret?: string;
}) {
  const pool = createServicePool({ connectionString: options.connectionString, schema: "chat" });
  const repo = new ChatRepository(pool);
  const app = createChatApp(repo, options.internalSecret);
  return { pool, repo, app };
}
