"""
Lost the phone and the backup codes: turn the superadmin's two-step login off, so you can sign in with the
password and set it up again (Settings). Run on the back office server:

    python tools/reset_two_step.py
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backoffice.team import auth  # noqa: E402


def main():
    name = (sys.argv[1] if len(sys.argv) > 1 else auth.SUPER).strip().lower()
    if name not in auth.users():
        sys.exit(f"No login called {name}")
    auth.set_fields(name, totp=None, totp_pending=None, changed_at=time.time())
    print(f"✅ Two-step login is off for {name}. Sign in with the password and set it up again in Settings.")


if __name__ == "__main__":
    main()
