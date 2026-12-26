import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { ValidationError } from "../../helpers/shared.js";
import { CatalogRepository } from "./catalogRepository.js";

describe("CatalogRepository · Formas de Ingreso y Alta de Productos", () => {
  it("rechaza creación de producto sin code o name", async () => {
    const repo = new CatalogRepository({} as Pool);
    await assert.rejects(
      () => repo.createProduct({ code: "", name: "Test", usuario: "operador" }),
      ValidationError
    );
  });

  it("rechaza upsertFormaIngreso con código vacío", async () => {
    const repo = new CatalogRepository({} as Pool);
    await assert.rejects(
      () =>
        repo.upsertFormaIngreso(1, {
          codigo: "",
          nombre: "Compra",
          tipoFlujo: "compra_proveedor",
        }),
      ValidationError
    );
  });
});
