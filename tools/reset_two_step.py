"""
A team member lost their phone and their backup codes: turn their two-step login off, so they can sign in
with their password and set it up again (Settings). Run on the back office server:

    python tools/reset_two_step.py theirname
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backoffice.team import auth  # noqa: E402


def main():
    if len(sys.argv) != 2:
        sys.exit("Usage: python tools/reset_two_step.py username")
    name = sys.argv[1].strip().lower()
    if name not in auth.users():
        sys.exit(f"No login called {name}")
    auth.set_fields(name, totp=None, totp_pending=None, changed_at=time.time())
    print(f"✅ Two-step login is off for {name}. They sign in with their password and set it up again in Settings.")


if __name__ == "__main__":
    main()
