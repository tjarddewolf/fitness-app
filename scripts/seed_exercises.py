"""Seed the exercise catalog from data/exercises.csv.gz (or other sources).

Accepts, in order of speed:
  1. data/exercises.csv.gz -- the packaged catalog (2,876 exercises, 118 KB)
  2. any .csv (optionally gzipped) with header: name,description,muscle_group,equipment,type,level
  3. the original .xlsx workbook -- reads the hidden "Exercise library" tab

Usage:
    python scripts/seed_exercises.py                     # uses data/exercises.csv.gz
    python scripts/seed_exercises.py "20261223 fitness tracker.xlsx"

Bulk-inserts in chunks of 1000 rows; duplicate names are skipped, so the
script is safe to run again.
"""
import argparse
import asyncio
import csv
import gzip
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.database import SessionLocal, engine
from app.models import Base, Exercise

LIB_SHEET = "Exercise library"
CSV_FIELDS = ["name", "description", "muscle_group", "equipment", "type", "level"]
DEFAULT_SOURCE = Path(__file__).resolve().parents[1] / "data" / "exercises.csv.gz"


def _clean(v) -> str | None:
    v = (v or "").strip() if isinstance(v, str) else ("" if v is None else str(v).strip())
    return v or None


def _read_csv(handle) -> list[dict]:
    seen, out = set(), []
    for row in csv.DictReader(handle):
        name = _clean(row.get("name"))
        if not name or name in seen:
            continue
        seen.add(name)
        out.append({k: _clean(row.get(k)) for k in CSV_FIELDS})
    return out


def read_rows(source: str) -> list[dict]:
    if source.lower().endswith((".xlsx", ".xlsm")):
        import openpyxl

        wb = openpyxl.load_workbook(source, read_only=True)
        ws = wb[LIB_SHEET]
        rows = list(ws.iter_rows(values_only=True))
        header = [str(h).strip() for h in rows[0]]
        col = {
            "name": header.index("Exercise"),
            "description": header.index("Explanation"),
            "muscle_group": header.index("Body part"),
            "equipment": header.index("Equipment"),
            "type": header.index("Type"),
            "level": header.index("Level"),
        }
        seen, out = set(), []
        for r in rows[1:]:
            name = _clean(r[col["name"]])
            if not name or name in seen:
                continue
            seen.add(name)
            out.append({k: _clean(r[col[k]]) for k in CSV_FIELDS})
        return out
    opener = gzip.open if source.lower().endswith(".gz") else open
    with opener(source, "rt", encoding="utf-8", newline="") as f:
        return _read_csv(f)


async def ensure_tables():
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)


async def seed(rows: list[dict], chunk_size: int = 1000):
    print(f"Read {len(rows)} exercises")
    for r in rows:
        r["description"] = r["description"] or ""    # <- add this line
    inserted = 0
    async with SessionLocal() as session:
        for i in range(0, len(rows), chunk_size):
            chunk = rows[i : i + chunk_size]
            stmt = pg_insert(Exercise).values(chunk)
            stmt = stmt.on_conflict_do_nothing(index_elements=["name"])
            result = await session.execute(stmt)
            inserted += result.rowcount or 0
        await session.commit()
    print(f"Inserted {inserted} new exercises.")


async def main() -> None:
    await ensure_tables()
    await seed(read_rows(SOURCE))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("source", nargs="?", default=str(DEFAULT_SOURCE),
                        help=".csv.gz / .csv / .xlsx source (default: data/exercises.csv.gz)")
    args = parser.parse_args()
    SOURCE = args.source
    asyncio.run(main())
