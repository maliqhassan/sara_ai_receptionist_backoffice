"""
The back office's own database: enquiries, customers, routing numbers, notes, team logins.
Business data only - patient data never comes here (the Iris platform only ever sends counts).

One SQLite file: data/backoffice.db  (BACKOFFICE_DATA_DIR changes the folder, e.g. for tests).
"""
import os
import sqlite3
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent      # the project folder (this file is in backoffice/core/)

ENQUIRY_STATUSES = {"new": "New", "contacted": "Contacted", "demo_booked": "Demo booked", "won": "Won",
                    "lost": "Lost"}
CUSTOMER_STATUSES = {"onboarding": "Onboarding", "testing": "Testing", "live": "Live", "paused": "Paused",
                     "ended": "Ended"}
NUMBER_STATUSES = {"free": "Free", "assigned": "Assigned", "reserved": "Reserved", "retired": "Retired"}

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL, created_at TEXT NOT NULL,
    totp TEXT, totp_pending TEXT, changed_at REAL);

CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, received_at TEXT NOT NULL,
    name TEXT NOT NULL, role TEXT, clinic_name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
    clinic_type TEXT, sites TEXT, practice_system TEXT, message TEXT, page TEXT,
    status TEXT NOT NULL DEFAULT 'new', customer_id INTEGER, updated_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'onboarding',
    name TEXT NOT NULL, doctor TEXT, address TEXT, clinic_phone TEXT, clinic_email TEXT, clinic_type TEXT,
    contact_name TEXT, contact_email TEXT, contact_phone TEXT, practice_system TEXT,
    platform_clinic_id TEXT UNIQUE, go_live TEXT, enquiry_id INTEGER,
    booking_test_at TEXT, booking_test_ok INTEGER, booking_test_msg TEXT);

CREATE TABLE IF NOT EXISTS checklist (
    customer_id INTEGER NOT NULL, item TEXT NOT NULL, done_at TEXT NOT NULL, done_by TEXT,
    PRIMARY KEY (customer_id, item));

CREATE TABLE IF NOT EXISTS numbers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, number TEXT NOT NULL UNIQUE, provider TEXT, monthly_cost TEXT,
    status TEXT NOT NULL DEFAULT 'free', customer_id INTEGER, assigned_at TEXT, notes TEXT, added_at TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS activity (
    id INTEGER PRIMARY KEY AUTOINCREMENT, subject TEXT NOT NULL, subject_id INTEGER NOT NULL,
    at TEXT NOT NULL, by TEXT, kind TEXT NOT NULL, text TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS activity_subject ON activity(subject, subject_id, at);
"""


def data_dir():
    d = Path(os.getenv("BACKOFFICE_DATA_DIR", ROOT / "data"))
    d.mkdir(parents=True, exist_ok=True)
    return d


_migrated = set()


def connect():
    path = str(data_dir() / "backoffice.db")
    con = sqlite3.connect(path)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.executescript(SCHEMA)
    if path not in _migrated:
        have = {r["name"] for r in con.execute("PRAGMA table_info(users)")}
        for col, kind in (("totp", "TEXT"), ("totp_pending", "TEXT"), ("changed_at", "REAL")):
            if col not in have:                       # older databases: add the two-step login columns
                con.execute(f"ALTER TABLE users ADD COLUMN {col} {kind}")
        con.commit()
        _migrated.add(path)
    return con


def now():
    return datetime.now().isoformat(timespec="seconds")


def log(con, subject, subject_id, by, kind, text):
    """One line in a customer's or enquiry's history."""
    con.execute("INSERT INTO activity (subject, subject_id, at, by, kind, text) VALUES (?, ?, ?, ?, ?, ?)",
                (subject, subject_id, now(), by, kind, text))


def history(con, subject, subject_id, limit=200):
    return [dict(r) for r in con.execute(
        "SELECT at, by, kind, text FROM activity WHERE subject = ? AND subject_id = ? ORDER BY at DESC, id DESC "
        "LIMIT ?", (subject, subject_id, limit))]


def purge_old_enquiries(con, months=24):
    """Privacy notice: enquiries that never became customers are deleted after 24 months."""
    cutoff = datetime.now().replace(year=datetime.now().year - months // 12).isoformat(timespec="seconds")
    old = [r[0] for r in con.execute("SELECT id FROM enquiries WHERE customer_id IS NULL AND updated_at < ?",
                                     (cutoff,))]
    for eid in old:
        con.execute("DELETE FROM activity WHERE subject = 'enquiry' AND subject_id = ?", (eid,))
        con.execute("DELETE FROM enquiries WHERE id = ?", (eid,))
    con.commit()
    return len(old)
