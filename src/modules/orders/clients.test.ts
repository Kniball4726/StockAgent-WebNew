import { describe, it } from "node:test";
import assert from "node:assert/strict";
import type { Pool } from "pg";
import { ValidationError } from "../../helpers/shared.js";
import { ClientsRepository } from "./clientsRepository.js";

describe("ClientsRepository geocode", () => {
  it("rechaza coordenadas fuera de rango", async () => {
    const repo = new ClientsRepository({} as Pool);
    await assert.rejects(
      () => repo.updateClientGeocode({ clientId: 1, lat: 95, lng: -58.3 }),
      ValidationError
    );
    await assert.rejects(
      () => repo.updateClientGeocode({ clientId: 1, lat: -34.6, lng: -190 }),
      ValidationError
    );
  });
});
