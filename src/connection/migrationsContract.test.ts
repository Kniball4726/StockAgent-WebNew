import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import assert from "node:assert/strict";

describe("SQL Migrations & RLS Contract", () => {
  const migrationsDir = path.resolve("db/migrations");

  it("mantiene las migraciones versionadas 0001..0007 en orden", () => {
    const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
    assert.ok(files.length >= 7, `Se esperaban >= 7 migraciones, encontradas: ${files.length}`);
    assert.ok(files[0].startsWith("0001_"));
    assert.ok(files.some((f) => f.startsWith("0007_")));
  });

  it("habilita Row Level Security y contexto app.current_tenant_id en 0007_multitenancy.sql", () => {
    const sql = fs.readFileSync(path.join(migrationsDir, "0007_multitenancy.sql"), "utf8").toLowerCase();
    assert.ok(sql.includes("enable row level security"));
    assert.ok(sql.includes("app.current_tenant_id"));
  });

  it("configura security_invoker = true en vistas de inventario", () => {
    const sql = fs.readFileSync(path.join(migrationsDir, "0003_inventory.sql"), "utf8").toLowerCase();
    assert.ok(sql.includes("security_invoker = true"));
  });
});
