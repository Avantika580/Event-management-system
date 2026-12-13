"""Apply schema.sql on startup. Safe to re-run (uses CREATE TABLE IF NOT EXISTS)."""
import os
from pathlib import Path

import psycopg

schema = (Path(__file__).resolve().parents[1] / "schema.sql").read_text()
with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
    connection.execute(schema)
print("Schema applied.")
