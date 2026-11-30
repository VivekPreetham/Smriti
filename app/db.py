import os
import time
from datetime import datetime

import psycopg
from psycopg.rows import dict_row

LANGUAGES = ("hinglish", "hi", "te", "ta", "kn", "bn", "mr", "en")

DATABASE_URL = os.environ.get(
    "DATABASE_URL",
    "postgresql://smriti:smriti@db:5432/smriti",
)


def connect() -> psycopg.Connection:
    return psycopg.connect(DATABASE_URL, row_factory=dict_row)


def init_db() -> None:
    last_error: Exception | None = None
    for _ in range(30):
        try:
            with connect() as conn:
                conn.execute(
                    """
                    CREATE TABLE IF NOT EXISTS patient (
                        id INTEGER PRIMARY KEY CHECK (id = 1),
                        name TEXT NOT NULL,
                        language TEXT NOT NULL,
                        family_phone TEXT,
                        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
                conn.commit()
            return
        except psycopg.OperationalError as exc:
            last_error = exc
            time.sleep(1)
    if last_error is not None:
        raise last_error


def _patient(row: dict | None) -> dict | None:
    if row is None:
        return None
    created = row["created_at"]
    if isinstance(created, datetime):
        created = created.isoformat()
    return {
        "name": row["name"],
        "language": row["language"],
        "familyPhone": row["family_phone"],
        "createdAt": created,
    }


def get_patient() -> dict | None:
    with connect() as conn:
        row = conn.execute("SELECT * FROM patient WHERE id = 1").fetchone()
    return _patient(row)


def create_patient(name: str, language: str, family_phone: str | None) -> dict | None:
    with connect() as conn:
        existing = conn.execute("SELECT id FROM patient WHERE id = 1").fetchone()
        if existing is not None:
            return None
        try:
            conn.execute(
                """
                INSERT INTO patient (id, name, language, family_phone)
                VALUES (1, %s, %s, %s)
                """,
                (name, language, family_phone),
            )
            conn.commit()
        except psycopg.errors.UniqueViolation:
            conn.rollback()
            return None
        row = conn.execute("SELECT * FROM patient WHERE id = 1").fetchone()
    return _patient(row)


def update_language(language: str) -> dict | None:
    with connect() as conn:
        cur = conn.execute(
            "UPDATE patient SET language = %s WHERE id = 1",
            (language,),
        )
        conn.commit()
        if cur.rowcount == 0:
            return None
        row = conn.execute("SELECT * FROM patient WHERE id = 1").fetchone()
    return _patient(row)


def delete_patient() -> None:
    with connect() as conn:
        conn.execute("DELETE FROM patient WHERE id = 1")
        conn.commit()
