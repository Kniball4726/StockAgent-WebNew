import { Router } from "express";

export function createSistemaRouter(): Router {
  const router = Router();

  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      service: "stockagent-gateway",
      timestamp: new Date().toISOString(),
    });
  });

  return router;
}
