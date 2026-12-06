"""
Clear the test data out of the back office: test enquiries, customers, routing numbers and their notes.

    python tools/clear_test_data.py           # shows what it would clear - changes nothing
    python tools/clear_test_data.py --yes     # clears it (your team logins are kept)

A copy of the whole database is saved first (data/_archive/backoffice-<date-time>.db), so nothing is lost for
good. Stop the back office (Ctrl+C in its window) before running this.

This clears only the back office's own lists. The clinics themselves live on the Iris platform: remove a test
clinic there with  python tools/clear_test_data.py --remove-clinic <id> --yes  in the ai_receptionist folder.
"""
import argparse
import shutil
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backoffice.core.db import data_dir   # noqa: E402

TABLES = {"enquiries": "enquiries", "customers": "customers", "numbers": "routing numbers",
          "checklist": "set-up checklist ticks", "activity": "notes and history"}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--yes", action="store_true", help="really do it")
    a = ap.parse_args()
    db = data_dir() / "backoffice.db"
    if not db.exists():
        print("No back office database yet - nothing to clear.")
        return
    con = sqlite3.connect(db)
    counts = {}
    for table in TABLES:
        try:
            counts[table] = con.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        except sqlite3.OperationalError:
            counts[table] = 0
    print("Will clear:" if a.yes else "Would clear (nothing changed - add --yes to do it):")
    for table, label in TABLES.items():
        print(f"  - {counts[table]} {label}")
    print("Kept: team logins.")
    if not a.yes:
        return
    con.close()
    archive = data_dir() / "_archive"
    archive.mkdir(exist_ok=True)
    copy = archive / f"backoffice-{datetime.now():%Y-%m-%d_%H%M%S}.db"
    shutil.copy2(db, copy)
    con = sqlite3.connect(db)
    with con:
        for table in TABLES:
            try:
                con.execute(f"DELETE FROM {table}")
                con.execute("DELETE FROM sqlite_sequence WHERE name = ?", (table,))    # numbering starts at 1 again
            except sqlite3.OperationalError:
                pass
    con.close()
    print(f"\n✅ Cleared. A copy of the old database is in {copy}")


if __name__ == "__main__":
    main()
