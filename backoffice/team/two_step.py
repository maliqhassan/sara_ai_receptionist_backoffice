"""
Two-step login: a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator,
1Password, Authy...) as well as the password.

How it works (RFC 6238, "TOTP"): when you set it up, the server makes a random secret and shows it to you
as a QR code. Your phone keeps a copy. Every 30 seconds both sides mix the secret with the current time and
get the same 6 digits. Nothing is sent to any outside company: the phone app works offline and this file
uses only Python's own libraries (the QR picture is drawn here too, by the small "segno" package).

Backup codes: ten one-time codes for when the phone is lost. Only their hashes are stored.
"""
import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

STEP = 30            # seconds per code
DIGITS = 6
DRIFT = 1            # also accept the code just before and just after (phone clock a little off)
BACKUP_COUNT = 10
ISSUER = "Larkspur back office"


def new_secret():
    return base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")      # 160 bits, as the RFC suggests


def _key(secret):
    s = secret.replace(" ", "").upper()
    return base64.b32decode(s + "=" * (-len(s) % 8))


def code_at(secret, counter):
    mac = hmac.new(_key(secret), struct.pack(">Q", counter), hashlib.sha1).digest()
    off = mac[-1] & 0x0F
    n = (struct.unpack(">I", mac[off:off + 4])[0] & 0x7FFFFFFF) % 10 ** DIGITS
    return str(n).zfill(DIGITS)


def check_code(secret, code, last_used=-1, now=None):
    """The time-step the code belongs to, or None. A code can only be used once (last_used blocks a replay)."""
    code = "".join(ch for ch in str(code) if ch.isdigit())
    if len(code) != DIGITS:
        return None
    now_step = int((now if now is not None else time.time()) // STEP)
    for step in range(now_step - DRIFT, now_step + DRIFT + 1):
        if step > last_used and hmac.compare_digest(code_at(secret, step), code):
            return step
    return None


def grouped(secret):
    """ABCD EFGH ... : easier to type into the phone by hand."""
    return " ".join(secret[i:i + 4] for i in range(0, len(secret), 4))


def setup_uri(secret, username):
    label = quote(f"{ISSUER}:{username}", safe=":@")
    return f"otpauth://totp/{label}?secret={secret}&issuer={ISSUER}&algorithm=SHA1&digits={DIGITS}&period={STEP}"


def qr_svg(text):
    """The QR code as an SVG picture (drawn on the server; no outside website involved)."""
    try:
        import segno
    except ImportError:
        return None                       # the screen then shows only the key to type in
    import io
    out = io.BytesIO()
    segno.make(text, error="m").save(out, kind="svg", scale=5, border=2, dark="#14213d", light="#ffffff",
                                     xmldecl=False, svgns=True)
    return out.getvalue().decode()


# ---- backup codes ----
def _hash_backup(code):
    return hashlib.sha256(("sara-backup:" + _clean_backup(code)).encode()).hexdigest()


def _clean_backup(code):
    return "".join(ch for ch in str(code).lower() if ch.isalnum())


def new_backup_codes():
    """(codes to show once, hashes to store). Codes look like 'k7pq-m2xv': 40 bits each, easy to read out."""
    alphabet = "abcdefghjkmnpqrstuvwxyz23456789"           # no 0/o, 1/l/i
    codes = []
    while len(codes) < BACKUP_COUNT:
        c = "".join(secrets.choice(alphabet) for _ in range(8))
        codes.append(c[:4] + "-" + c[4:])
    return codes, [_hash_backup(c) for c in codes]


def use_backup(hashes, code):
    """The hashes left after using this code, or None if the code isn't one of them."""
    if len(_clean_backup(code)) != 8:
        return None
    h = _hash_backup(code)
    for stored in hashes:
        if hmac.compare_digest(stored, h):
            return [x for x in hashes if x != stored]
    return None


def looks_like_backup(code):
    return any(ch.isalpha() for ch in str(code))
