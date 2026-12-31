"""
Set or reset the back office's one login, the super admin (you): every clinic, onboarding, clinic logins, costs.

    python tools/set_password.py                  # set or reset the superadmin password
    python tools/set_password.py --two-step-off   # ...and turn two-step off, if the codes don't work
    python tools/set_password.py superadmin --two-step-off   # the same (the name can be given or left out)

A new password clears "too many attempts" and signs out other devices. It also removes any other back office
login (the old team logins, such as "maliq").
"""
import argparse
import getpass
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from backoffice.team.auth import SUPER, remove_other_logins, save_user, set_fields   # noqa: E402


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("username", nargs="?", default=SUPER, help=f"only {SUPER}")
    ap.add_argument("--two-step-off", action="store_true", help="also turn two-step login off")
    ap.add_argument("--password", help="(for scripts) otherwise you'll be asked")
    args = sys.argv[1:]
    for i, x in enumerate(args):                  # "--two-step off", "--twostep-off", "--2fa-off": all the same
        if x in ("--two-step", "--twostep") and i + 1 < len(args) and args[i + 1].lower() == "off":
            args[i:i + 2] = ["--two-step-off"]
            break
    args = ["--two-step-off" if x in ("--twostep-off", "--2fa-off", "--two_step_off") else x for x in args]
    a = ap.parse_args(args)
    if a.username.strip().lower() != SUPER:
        sys.exit(f"The back office has one login: {SUPER}.   python tools/set_password.py")
    pw = a.password or getpass.getpass("New password (12+ characters): ")
    if not a.password and pw != getpass.getpass("Same again: "):
        sys.exit("The two passwords don't match")
    try:
        save_user(SUPER, pw)
    except ValueError as ex:
        sys.exit(str(ex))
    if a.two_step_off:
        set_fields(SUPER, totp=None, totp_pending=None, changed_at=time.time())
    print(f"✅ Login saved: {SUPER}{' (two-step off: set it up again in Settings after you sign in)' if a.two_step_off else ''}")
    for old in remove_other_logins():
        print(f"   Removed the old login {old!r}.")


if __name__ == "__main__":
    main()
