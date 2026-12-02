"""
Team logins for the back office. Same approach as the clinic dashboard: hashed passwords, a signed HttpOnly
SameSite=Strict cookie (8 hours), changes only with the X-Backoffice header, slow-down on wrong passwords.
"""
import base64
import hashlib
import hmac
import json
import secrets
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from . import db

COOKIE = "sara_backoffice"
SESSION_HOURS = 8
router = APIRouter(prefix="/api")
_failures: dict[str, tuple[int, float]] = {}


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    return salt, hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()


def save_user(username, password):
    if len(password) < 12:
        raise ValueError("Passwords need at least 12 characters")
    salt, digest = hash_password(password)
    con = db.connect()
    con.execute("INSERT INTO users (username, salt, hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(username) "
                "DO UPDATE SET salt = excluded.salt, hash = excluded.hash", (username, salt, digest, db.now()))
    con.commit()


def users():
    return [r["username"] for r in db.connect().execute("SELECT username FROM users ORDER BY username")]


def _secret():
    f = db.data_dir() / "session.key"                # random, made once, never leaves the server
    if not f.exists():
        f.write_text(secrets.token_hex(32))
    return f.read_text().strip().encode()


def make_session(username):
    body = base64.urlsafe_b64encode(json.dumps({"u": username, "exp": time.time() + SESSION_HOURS * 3600}).encode())
    return f"{body.decode()}.{hmac.new(_secret(), body, hashlib.sha256).hexdigest()}"


def read_session(token):
    try:
        body, sig = token.rsplit(".", 1)
        if not hmac.compare_digest(sig, hmac.new(_secret(), body.encode(), hashlib.sha256).hexdigest()):
            return None
        data = json.loads(base64.urlsafe_b64decode(body))
        return data["u"] if data["exp"] > time.time() else None
    except Exception:
        return None


def current_user(request: Request):
    name = read_session(request.cookies.get(COOKIE, ""))
    if not name or name not in users():
        raise HTTPException(401, "Please sign in")
    return name


def change(request: Request):
    """Changes must come from our own screens (they send X-Backoffice), never from another website's form."""
    if request.headers.get("x-backoffice") != "1":
        raise HTTPException(403, "Missing X-Backoffice header")


class Login(BaseModel):
    username: str
    password: str


@router.post("/login", dependencies=[Depends(change)])
def login(body: Login, response: Response):
    name = body.username.strip().lower()
    count, last = _failures.get(name, (0, 0.0))
    if count >= 5 and time.time() - last < 300:
        raise HTTPException(429, "Too many wrong passwords. Try again in 5 minutes.")
    row = db.connect().execute("SELECT salt, hash FROM users WHERE username = ?", (name,)).fetchone()
    if not row or not hmac.compare_digest(hash_password(body.password, row["salt"])[1], row["hash"]):
        _failures[name] = (count + 1, time.time())
        raise HTTPException(401, "Wrong username or password")
    _failures.pop(name, None)
    response.set_cookie(COOKIE, make_session(name), max_age=SESSION_HOURS * 3600, httponly=True,
                        samesite="strict", secure=False)
    return {"name": name}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.get("/me")
def me(user=Depends(current_user)):
    return {"name": user}


# ---- team logins (Settings page) ----
class NewTeamLogin(BaseModel):
    username: str
    password: str


@router.get("/team")
def team(user=Depends(current_user)):
    return users()


@router.post("/team", dependencies=[Depends(change)], status_code=201)
def add_team(body: NewTeamLogin, user=Depends(current_user)):
    import re
    name = body.username.strip().lower()
    if not re.fullmatch(r"[a-z0-9][a-z0-9_.\-]{2,31}", name):
        raise HTTPException(400, "Username: 3-32 lowercase letters, numbers, . _ or -")
    if name in users():
        raise HTTPException(409, "That username is taken")
    try:
        save_user(name, body.password)
    except ValueError as ex:
        raise HTTPException(400, str(ex))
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
