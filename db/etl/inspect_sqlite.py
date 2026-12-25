"""Inspección de solo lectura de las bases SQLite del proyecto de escritorio."""

import pathlib
import sqlite3

DATA_DIR = pathlib.Path(r"C:\Users\glrd4\Desktop\Universidad\Antigravity\Agentes\data")

for db_name in ("usuarios.sqlite3", "productos.sqlite3", "pedidos.sqlite3"):
    db_path = DATA_DIR / db_name
    con = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    version = con.execute("PRAGMA user_version").fetchone()[0]
    tables = [
        r[0]
        for r in con.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
        )
    ]
    print(f"=== {db_name} (user_version={version}) ===")
    for t in tables:
        count = con.execute(f'SELECT count(*) FROM "{t}"').fetchone()[0]
        if count > 0:
            print(f"  {t}: {count}")
    con.close()
