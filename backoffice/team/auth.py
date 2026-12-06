"""
Team logins for the back office. Same approach as the clinic dashboard: hashed passwords, a signed HttpOnly
SameSite=Strict cookie (8 hours), changes only with the X-Backoffice header, slow-down on wrong passwords,
and two-step login (a code from an authenticator app) - required, because a back office login can reset a
clinic's portal password and so could reach patient data.
    BACKOFFICE_TWO_STEP=optional   turns the requirement off (only for a laptop test copy, never on the server)
    BACKOFFICE_COOKIE_SECURE=1     marks the login cookie HTTPS-only (automatic when the request is https)
    BACKOFFICE_TRUSTED_PROXIES     addresses of our own HTTPS proxy (default 127.0.0.1,::1)
"""
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from ..core import db
from . import two_step

COOKIE = "sara_backoffice"
SESSION_HOURS = 8
TICKET_MINUTES = 5
router = APIRouter(prefix="/api")
_failures: dict[str, tuple[int, float]] = {}
_DUMMY_SALT = secrets.token_hex(16)        # unknown usernames take as long to check as real ones
SETUP_ONLY = ("/api/me", "/api/logout", "/api/two-step")


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt, hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()


def save_user(username, password):
    if len(password) < 12:
        raise ValueError("Passwords need at least 12 characters")
    salt, digest = hash_password(password)
    con = db.connect()
    # changed_at: sessions signed in before this stop working (a new password signs out every device)
    con.execute("INSERT INTO users (username, salt, hash, created_at, changed_at) VALUES (?, ?, ?, ?, ?) "
                "ON CONFLICT(username) DO UPDATE SET salt = excluded.salt, hash = excluded.hash, "
                "changed_at = excluded.changed_at", (username, salt, digest, db.now(), time.time()))
    con.commit()


def users():
    return [r["username"] for r in db.connect().execute("SELECT username FROM users ORDER BY username")]


def user_row(username):
    return db.connect().execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()


def set_fields(username, **fields):
    con = db.connect()
    for k, v in fields.items():
        assert k in ("totp", "totp_pending", "changed_at")
        con.execute(f"UPDATE users SET {k} = ? WHERE username = ?",
                    (json.dumps(v) if isinstance(v, dict) else v, username))
    con.commit()


def totp_of(row):
    return json.loads(row["totp"]) if row and row["totp"] else None


def two_step_required():
    return os.getenv("BACKOFFICE_TWO_STEP", "required") != "optional"


def _secret():
    f = db.data_dir() / "session.key"                # random, made once, never leaves the server
    if not f.exists():
        f.write_text(secrets.token_hex(32))
        os.chmod(f, 0o600)
    try:
        if f.stat().st_mode & 0o077:
            os.chmod(f, 0o600)                       # an older key file: tighten who can read it
    except OSError:
        pass
    return f.read_text().strip().encode()


def _sign(payload, purpose=b"session"):
    key = _secret() if purpose == b"session" else hmac.new(_secret(), purpose, hashlib.sha256).digest()
    body = base64.urlsafe_b64encode(json.dumps(payload).encode())
    return f"{body.decode()}.{hmac.new(key, body, hashlib.sha256).hexdigest()}"


def _unsign(token, purpose=b"session"):
    try:
        key = _secret() if purpose == b"session" else hmac.new(_secret(), purpose, hashlib.sha256).digest()
        body, sig = token.rsplit(".", 1)
        if not hmac.compare_digest(sig, hmac.new(key, body.encode(), hashlib.sha256).hexdigest()):
            return None
        data = json.loads(base64.urlsafe_b64decode(body))
        return data if data["exp"] > time.time() else None
    except Exception:
        return None


def make_session(username):
    return _sign({"u": username, "iat": time.time(), "exp": time.time() + SESSION_HOURS * 3600})


def read_session(token):
    data = _unsign(token or "")
    if not data:
        return None
    row = user_row(data["u"])
    if not row or data.get("iat", 0) < (row["changed_at"] or 0):      # removed, or password changed since
        return None
    return data["u"]


def info(name):
    row = user_row(name)
    on = bool(totp_of(row))
    return {"name": name, "twoStep": on, "twoStepNeeded": two_step_required() and not on}


def current_user(request: Request):
    name = read_session(request.cookies.get(COOKIE, ""))
    if not name:
        raise HTTPException(401, "Please sign in")
    if info(name)["twoStepNeeded"] and not request.url.path.startswith(SETUP_ONLY):
        raise HTTPException(403, "Set up two-step login in Settings first.")
    return name


def change(request: Request):
    """Changes must come from our own screens (they send X-Backoffice), never from another website's form."""
    if request.headers.get("x-backoffice") != "1":
        raise HTTPException(403, "Missing X-Backoffice header")


def client_ip(request: Request):
    """The visitor's address. Behind our own HTTPS proxy it's the last X-Forwarded-For entry (the one the proxy
    added); anything earlier is whatever the visitor sent, so it's ignored."""
    peer = request.client.host if request.client else "?"
    trusted = [t.strip() for t in os.getenv("BACKOFFICE_TRUSTED_PROXIES", "127.0.0.1,::1").split(",")]
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd and peer in trusted:
        return fwd.split(",")[-1].strip() or peer
    return peer


def _locked(key, base=5):
    count, last = _failures.get(key, (0, 0.0))
    if count >= base:
        wait = min(300 * 2 ** (count - base), 3600)
        if time.time() - last < wait:
            mins = max(1, round(wait / 60))
            raise HTTPException(429, f"Too many attempts. Try again in {mins} minute{'s' if mins > 1 else ''}.")


def _missed(key):
    count, _ = _failures.get(key, (0, 0.0))
    _failures[key] = (count + 1, time.time())
    if len(_failures) > 10_000:
        for k, _v in sorted(_failures.items(), key=lambda kv: kv[1][1])[:5_000]:
            _failures.pop(k, None)


def set_cookie(request: Request, response: Response, name):
    secure = request.url.scheme == "https" or os.getenv("BACKOFFICE_COOKIE_SECURE") == "1"
    response.set_cookie(COOKIE, make_session(name), max_age=SESSION_HOURS * 3600, httponly=True,
                        samesite="strict", secure=secure, path="/")


class Login(BaseModel):
    username: str
    password: str


@router.post("/login", dependencies=[Depends(change)])
def login(body: Login, request: Request, response: Response):
    name = body.username.strip().lower()
    ip = "ip:" + client_ip(request)
    _locked(ip, base=20)
    _locked(name)
    row = user_row(name) if len(name) <= 64 and len(body.password) <= 200 else None
    digest = hash_password(body.password[:200], row["salt"] if row else _DUMMY_SALT)[1]
    if not row or not hmac.compare_digest(digest, row["hash"]):
        _missed(name)
        _missed(ip)
        raise HTTPException(401, "Wrong username or password")
    _failures.pop(name, None)
    _failures.pop(ip, None)
    if totp_of(row):        # password right; now the code. The ticket proves the password step for 5 minutes.
        return {"needsCode": True, "ticket": _sign({"u": name, "iat": time.time(),
                                                    "exp": time.time() + TICKET_MINUTES * 60}, b"login-ticket")}
    set_cookie(request, response, name)
    return info(name)


class LoginCode(BaseModel):
    ticket: str
    code: str


def _check_code(name, row, code):
    """'app' or 'backup' if the code is right (and uses it up), else None."""
    totp = totp_of(row)
    if two_step.looks_like_backup(code):
        left = two_step.use_backup(totp.get("backup", []), code)
        if left is None:
            return None
        set_fields(name, totp={**totp, "backup": left})
        return "backup"
    step = two_step.check_code(totp["secret"], code, totp.get("last", -1))
    if step is None:
        return None
    set_fields(name, totp={**totp, "last": step})        # the same code can't be used twice
    return "app"


@router.post("/login/code", dependencies=[Depends(change)])
def login_code(body: LoginCode, request: Request, response: Response):
    t = _unsign(body.ticket, b"login-ticket")
    if not t:
        raise HTTPException(401, "That took too long. Please enter your password again.")
    name = t["u"]
    row = user_row(name)
    if not row or not totp_of(row) or t["iat"] < (row["changed_at"] or 0):
        raise HTTPException(401, "Please enter your password again.")
    key = "code:" + name
    _locked(key)
    how = _check_code(name, row, body.code)
    if not how:
        _missed(key)
        raise HTTPException(401, "That code isn't right. Check the time on your phone is set automatically.")
    _failures.pop(key, None)
    set_cookie(request, response, name)
    out = info(name)
    if how == "backup":
        out["backupLeft"] = len(totp_of(user_row(name)).get("backup", []))
    return out


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user=Depends(current_user)):
    return info(user)


# ---- two-step login (Settings page) ----
class PasswordOnly(BaseModel):
    password: str


class CodeOnly(BaseModel):
    code: str


class PasswordAndCode(BaseModel):
    password: str
    code: str


def _check_password(name, password):
    key = "password:" + name
    _locked(key)
    row = user_row(name)
    if not hmac.compare_digest(hash_password(password[:200], row["salt"])[1], row["hash"]):
        _missed(key)
        raise HTTPException(400, "Your password isn't right.")
    _failures.pop(key, None)
    return row


@router.get("/two-step")
def two_step_status(user=Depends(current_user)):
    t = totp_of(user_row(user))
    return {"on": bool(t), "required": two_step_required(), "backupLeft": len(t.get("backup", [])) if t else 0,
            "since": t.get("since") if t else None}


@router.post("/two-step/start", dependencies=[Depends(change)])
def two_step_start(body: PasswordOnly, user=Depends(current_user)):
    row = _check_password(user, body.password)
    if totp_of(row):
        raise HTTPException(400, "Two-step login is already on.")
    secret = two_step.new_secret()
    set_fields(user, totp_pending={"secret": secret, "made": time.time()})
    uri = two_step.setup_uri(secret, user)
    return {"key": two_step.grouped(secret), "uri": uri, "qr": two_step.qr_svg(uri)}


@router.post("/two-step/confirm", dependencies=[Depends(change)])
def two_step_confirm(body: CodeOnly, request: Request, response: Response, user=Depends(current_user)):
    row = user_row(user)
    pending = json.loads(row["totp_pending"]) if row["totp_pending"] else None
    if not pending or time.time() - pending["made"] > 15 * 60:
        raise HTTPException(400, "Start again: the set-up key is more than 15 minutes old.")
    key = "code:" + user
    _locked(key)
    step = two_step.check_code(pending["secret"], body.code)
    if step is None:
        _missed(key)
        raise HTTPException(400, "That code isn't right. Make sure you scanned the newest QR code, "
                                 "and that the phone's time is set automatically.")
    _failures.pop(key, None)
    codes, hashes = two_step.new_backup_codes()
    set_fields(user, totp={"secret": pending["secret"], "last": step, "backup": hashes, "since": time.time()},
               totp_pending=None, changed_at=time.time())        # other devices signed in as you are signed out
    set_cookie(request, response, user)
    return {"ok": True, "backupCodes": codes}


@router.post("/two-step/backup-codes", dependencies=[Depends(change)])
def two_step_new_backup(body: PasswordAndCode, user=Depends(current_user)):
    row = _check_password(user, body.password)
    if not totp_of(row):
        raise HTTPException(400, "Two-step login isn't on.")
    _locked("code:" + user)
    if two_step.looks_like_backup(body.code) or not _check_code(user, row, body.code):
        _missed("code:" + user)
        raise HTTPException(400, "That code from your authenticator app isn't right.")
    codes, hashes = two_step.new_backup_codes()
    set_fields(user, totp={**totp_of(user_row(user)), "backup": hashes})
    return {"ok": True, "backupCodes": codes}


# ---- team logins (Settings page) ----
class NewTeamLogin(BaseModel):
    username: str
    password: str


@router.get("/team")
def team(user=Depends(current_user)):
    return users()


@router.post("/team", dependencies=[Depends(change)], status_code=201)
def add_team(body: NewTeamLogin, user=Depends(current_user)):
    name = body.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_.\-]{2,31}", name):
        raise HTTPException(400, "Username: 3-32 lowercase letters, numbers, . _ or -")
    if name in users():
        raise HTTPException(409, "That username is taken")
    if len(body.password) > 200:
        raise HTTPException(400, "Use 200 characters or fewer")
    try:
        save_user(name, body.password)
    except ValueError as ex:
        raise HTTPException(400, str(ex))
    db.log(db.connect(), "team", 0, user, "login", f"Team login created: {name}")
    return {"username": name}


@router.delete("/team/{username}", dependencies=[Depends(change)])
def remove_team(username: str, user=Depends(current_user)):
    if username == user:
        raise HTTPException(400, "You can't remove your own login")
    if username not in users():
        raise HTTPException(404, "No such login")
    con = db.connect()
    con.execute("DELETE FROM users WHERE username = ?", (username,))
    con.commit()
    return {"ok": True}
