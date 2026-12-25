import { readFileSync } from "node:fs";
import { createServicePool, withTransaction } from "../../packages/shared-db/dist/index.js";

const dryRun = process.argv.includes("--dry-run");
const rawInput = readFileSync(0, "utf8");
const data = JSON.parse(rawInput);

const dbUrl = process.env.DATABASE_URL_IAM;
if (!dbUrl) {
  console.error("Falta DATABASE_URL_IAM en .env");
  process.exit(1);
}

async function runSchema(schema, fn) {
  const pool = createServicePool({ connectionString: dbUrl, schema });
  try {
    return await withTransaction(pool, async (client) => {
      const stats = await fn(client);
      if (dryRun) {
        throw new Error(`__DRY_RUN__:${JSON.stringify(stats)}`);
      }
      return stats;
    });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("__DRY_RUN__:")) {
      return JSON.parse(err.message.slice("__DRY_RUN__:".length));
    }
    throw err;
  } finally {
    await pool.end();
  }
}

async function main() {
  const summary = {};

  summary.iam = await runSchema("iam", async (client) => {
    const res = await client.query(
      `INSERT INTO iam.users (username, password_hash, role, active, must_change_password, nombre, email, created_at)
       SELECT x.username, x.password_hash, x.role, x.active, x.must_change_password, x.nombre, x.email, COALESCE(x.created_at, now())
       FROM jsonb_to_recordset($1::jsonb) AS x(
         username text, password_hash text, role text, active boolean,
         must_change_password boolean, nombre text, email text, created_at timestamptz
       )
       ON CONFLICT (username) DO NOTHING`,
      [JSON.stringify(data.iam.users)]
    );
    return { users_inserted: res.rowCount ?? 0, source_total: data.iam.users.length };
  });

  summary.inventory = await runSchema("inventory", async (client) => {
    const prodRes = await client.query(
      `INSERT INTO inventory.products (code, name, stock, stock_minimo, stock_maximo, stock_fisico, cod_barras, ubicacion, active, created_at)
       SELECT x.code, x.name, x.stock, x.stock_minimo, x.stock_maximo, x.stock_fisico, x.cod_barras, x.ubicacion, x.active, COALESCE(x.created_at, now())
       FROM jsonb_to_recordset($1::jsonb) AS x(
         code text, name text, stock integer, stock_minimo integer, stock_maximo integer,
         stock_fisico integer, cod_barras text, ubicacion text, active boolean, created_at timestamptz
       )
       ON CONFLICT (code) DO NOTHING`,
      [JSON.stringify(data.inventory.products)]
    );

    const metaRes = await client.query(
      `INSERT INTO inventory.product_catalog_metadata (key, value)
       SELECT x.key, x.value
       FROM jsonb_to_recordset($1::jsonb) AS x(key text, value text)
       ON CONFLICT (key) DO NOTHING`,
      [JSON.stringify(data.inventory.product_catalog_metadata)]
    );

    const existingRows = await client.query(`SELECT count(*)::int AS c FROM inventory.product_catalog_rows`);
    let catIns = 0;
    if (existingRows.rows[0].c === 0) {
      const catRes = await client.query(
        `INSERT INTO inventory.product_catalog_rows (product_code, display_name, display_order, template_row)
         SELECT x.product_code, x.display_name, x.display_order, x.template_row
         FROM jsonb_to_recordset($1::jsonb) AS x(
           product_code text, display_name text, display_order integer, template_row integer
         )`,
        [JSON.stringify(data.inventory.product_catalog_rows)]
      );
      catIns = catRes.rowCount ?? 0;
    }

    const locRes = await client.query(
      `INSERT INTO inventory.product_locations (product_code, ubicacion, tipo_zona, stock, capacidad_max, es_principal)
       SELECT x.product_code, x.ubicacion, x.tipo_zona, x.stock, x.capacidad_max, x.es_principal
       FROM jsonb_to_recordset($1::jsonb) AS x(
         product_code text, ubicacion text, tipo_zona text, stock integer, capacidad_max integer, es_principal boolean
       )
       ON CONFLICT (product_code, ubicacion) DO NOTHING`,
      [JSON.stringify(data.inventory.product_locations)]
    );

    return {
      products_inserted: prodRes.rowCount ?? 0,
      metadata_inserted: metaRes.rowCount ?? 0,
      catalog_rows_inserted: catIns,
      locations_inserted: locRes.rowCount ?? 0,
    };
  });

  summary.orders = await runSchema("orders", async (client) => {
    const res = await client.query(
      `INSERT INTO orders.clientes (nombre, activo, codigo, direccion, created_at)
       SELECT x.nombre, x.activo, x.codigo, x.direccion, COALESCE(x.created_at, now())
       FROM jsonb_to_recordset($1::jsonb) AS x(
         nombre text, activo boolean, codigo text, direccion text, created_at timestamptz
       )
       ON CONFLICT (nombre) DO NOTHING`,
      [JSON.stringify(data.orders.clientes)]
    );
    return { clientes_inserted: res.rowCount ?? 0 };
  });

  summary.chat = await runSchema("chat", async (client) => {
    const existing = await client.query(`SELECT count(*)::int AS c FROM chat.chat_bot_eventos`);
    let ins = 0;
    if (existing.rows[0].c === 0) {
      const res = await client.query(
        `INSERT INTO chat.chat_bot_eventos (usuario, rol, intencion, confianza, resultado, turnos, latencia_ms, feedback, consulta_muestra, created_at)
         SELECT x.usuario, x.rol, x.intencion, x.confianza, x.resultado, x.turnos, x.latencia_ms, x.feedback, x.consulta_muestra, COALESCE(x.created_at, now())
         FROM jsonb_to_recordset($1::jsonb) AS x(
           usuario text, rol text, intencion text, confianza double precision, resultado text,
           turnos integer, latencia_ms integer, feedback text, consulta_muestra text, created_at timestamptz
         )`,
        [JSON.stringify(data.chat.chat_bot_eventos)]
      );
      ins = res.rowCount ?? 0;
    }
    return { chat_bot_eventos_inserted: ins };
  });

  summary.audit = await runSchema("audit", async (client) => {
    const existing = await client.query(`SELECT count(*)::int AS c FROM audit.logs_auditoria`);
    let ins = 0;
    if (existing.rows[0].c === 0) {
      const res = await client.query(
        `INSERT INTO audit.logs_auditoria (usuario, accion, detalle, created_at)
         SELECT x.usuario, x.accion, x.detalle, COALESCE(x.created_at, now())
         FROM jsonb_to_recordset($1::jsonb) AS x(
           usuario text, accion text, detalle text, created_at timestamptz
         )`,
        [JSON.stringify(data.audit.logs_auditoria)]
      );
      ins = res.rowCount ?? 0;
    }
    return { logs_auditoria_inserted: ins };
  });

  console.log(JSON.stringify({ dryRun, summary }, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
