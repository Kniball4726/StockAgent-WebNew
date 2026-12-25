"""Exporta en solo lectura los datos relevantes desde las bases SQLite de escritorio a JSON (stdout)."""

import json
import pathlib
import sqlite3
import sys

DATA_DIR = pathlib.Path(r"C:\Users\glrd4\Desktop\Universidad\Antigravity\Agentes\data")


def _rows(con: sqlite3.Connection, sql: str) -> list[dict]:
    con.row_factory = sqlite3.Row
    return [dict(r) for r in con.execute(sql).fetchall()]


def _bool(val: object) -> bool:
    return bool(int(val or 0))


def _ts(val: object) -> str | None:
    s = str(val or "").strip()
    return s if s else None


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")

    # 1. IAM (usuarios.sqlite3)
    con_auth = sqlite3.connect(f"file:{DATA_DIR / 'usuarios.sqlite3'}?mode=ro", uri=True)
    users_raw = _rows(con_auth, "SELECT * FROM users ORDER BY id ASC")
    users = [
        {
            "username": r["username"],
            "password_hash": r["password_hash"],
            "role": r["role"],
            "active": _bool(r.get("active", 1)),
            "must_change_password": _bool(r.get("must_change_password", 0)),
            "nombre": r.get("nombre") or "",
            "email": r.get("email") or "",
            "created_at": _ts(r.get("created_at")),
        }
        for r in users_raw
    ]
    con_auth.close()

    # 2. Inventory (productos.sqlite3)
    con_prod = sqlite3.connect(f"file:{DATA_DIR / 'productos.sqlite3'}?mode=ro", uri=True)
    products = [
        {
            "code": r["code"],
            "name": r["name"],
            "stock": int(r.get("stock") or 0),
            "stock_minimo": int(r.get("stock_minimo") or 5),
            "stock_maximo": int(r.get("stock_maximo") or 100),
            "stock_fisico": r.get("stock_fisico"),
            "cod_barras": r.get("cod_barras") or "",
            "ubicacion": r.get("ubicacion") or "",
            "active": _bool(r.get("active", 1)),
            "created_at": _ts(r.get("created_at")),
        }
        for r in _rows(con_prod, "SELECT * FROM products ORDER BY code ASC")
    ]
    catalog_rows = [
        {
            "product_code": r["product_code"],
            "display_name": r["display_name"],
            "display_order": int(r["display_order"]),
            "template_row": r.get("template_row"),
        }
        for r in _rows(con_prod, "SELECT * FROM product_catalog_rows ORDER BY display_order ASC, id ASC")
    ]
    catalog_metadata = [
        {"key": r["key"], "value": r["value"]}
        for r in _rows(con_prod, "SELECT key, value FROM product_catalog_metadata ORDER BY key ASC")
    ]
    product_locations = [
        {
            "product_code": r["product_code"],
            "ubicacion": r["ubicacion"],
            "tipo_zona": r.get("tipo_zona") or "picking",
            "stock": int(r.get("stock") or 0),
            "capacidad_max": int(r.get("capacidad_max") or 0),
            "es_principal": _bool(r.get("es_principal", 0)),
        }
        for r in _rows(con_prod, "SELECT * FROM product_locations ORDER BY id ASC")
    ]
    con_prod.close()

    # 3. Orders / Chat / Audit (pedidos.sqlite3)
    con_ord = sqlite3.connect(f"file:{DATA_DIR / 'pedidos.sqlite3'}?mode=ro", uri=True)
    clientes = [
        {
            "nombre": r["nombre"],
            "activo": _bool(r.get("activo", 1)),
            "codigo": r.get("codigo") or "",
            "direccion": r.get("direccion") or "",
            "created_at": _ts(r.get("created_at")),
        }
        for r in _rows(con_ord, "SELECT * FROM clientes ORDER BY id ASC")
    ]
    chat_bot_eventos = [
        {
            "usuario": r.get("usuario") or "",
            "rol": r["rol"],
            "intencion": r["intencion"],
            "confianza": float(r.get("confianza") or 0.0),
            "resultado": r["resultado"],
            "turnos": int(r.get("turnos") or 1),
            "latencia_ms": int(r.get("latencia_ms") or 0),
            "feedback": r.get("feedback") or "",
            "consulta_muestra": r.get("consulta_muestra") or "",
            "created_at": _ts(r.get("created_at")),
        }
        for r in _rows(con_ord, "SELECT * FROM chat_bot_eventos ORDER BY id ASC")
    ]
    logs_auditoria = [
        {
            "usuario": r["usuario"],
            "accion": r["accion"],
            "detalle": r["detalle"],
            "created_at": _ts(r.get("created_at")),
        }
        for r in _rows(con_ord, "SELECT * FROM logs_auditoria ORDER BY id ASC")
    ]
    con_ord.close()

    payload = {
        "iam": {"users": users},
        "inventory": {
            "products": products,
            "product_catalog_rows": catalog_rows,
            "product_catalog_metadata": catalog_metadata,
            "product_locations": product_locations,
        },
        "orders": {"clientes": clientes},
        "chat": {"chat_bot_eventos": chat_bot_eventos},
        "audit": {"logs_auditoria": logs_auditoria},
    }
    print(json.dumps(payload, ensure_ascii=False))


if __name__ == "__main__":
    main()
