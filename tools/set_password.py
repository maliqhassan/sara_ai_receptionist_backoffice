"""
Create a back office login, or change its password.

    python tools/set_password.py yourname
"""
import getpass
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backoffice.team.auth import save_user   # noqa: E402


def main():
    if len(sys.argv) != 2 or not re.fullmatch(r"[a-z0-9][a-z0-9_.\-]{2,31}", sys.argv[1]):
        sys.exit("Usage: python tools/set_password.py yourname   (3-32 lowercase letters, numbers, . _ -)")
    pw = getpass.getpass("New password (12+ characters): ")
    if pw != getpass.getpass("Same again: "):
        sys.exit("The two passwords don't match")
    try:
        save_user(sys.argv[1], pw)
    except ValueError as ex:
        sys.exit(str(ex))
    print(f"✅ Login saved: {sys.argv[1]}")


if __name__ == "__main__":
    main()
