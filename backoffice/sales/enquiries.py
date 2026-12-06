"""
Enquiries from the website's "Book a demo" form, and what happens to them.

The one public endpoint is POST /api/public/enquiries. Everything else needs a team login.
    BACKOFFICE_WEBSITE_ORIGINS   the website's address(es), comma separated, e.g. https://www.yourdomain.co.uk
Only those websites' browsers may send enquiries (CORS). The form's JSON shape is in the website's README.
"""
import hashlib
import os
import re
import time
from collections import deque

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ..core import db
from ..team.auth import change, client_ip, current_user

router = APIRouter(prefix="/api")
EMAIL = re.compile(r"[^@\s]{1,64}@[^@\s]{1,190}\.[A-Za-z]{2,24}")

# ------------------------------------------------------------------ public: the website form
_recent: dict[str, deque] = {}            # hashed IP -> times of recent enquiries (memory only, never stored)
_all: deque = deque()
PER_IP_PER_HOUR, PER_DAY = 5, 300


def allowed_origins():
    return [o.strip().rstrip("/") for o in os.getenv("BACKOFFICE_WEBSITE_ORIGINS", "").split(",") if o.strip()]


def cors(request: Request, response: Response):
    origin = (request.headers.get("origin") or "").rstrip("/")
    if origin and origin in allowed_origins():
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
        response.headers["Access-Control-Allow-Methods"] = "POST, OPTIONS"
        response.headers["Access-Control-Allow-Headers"] = "Content-Type"
        response.headers["Access-Control-Max-Age"] = "86400"
        return True
    return False


def too_many(request: Request):
    who = hashlib.sha256(client_ip(request).encode()).hexdigest()[:16]     # behind our proxy: the real visitor
    t = time.time()
    for k in [k for k, q in _recent.items() if not q or t - q[-1] > 3600]:
        _recent.pop(k, None)                                                 # forget visitors after an hour
    q = _recent.setdefault(who, deque())
    while q and t - q[0] > 3600:
        q.popleft()
    while _all and t - _all[0] > 86400:
        _all.popleft()
    if len(q) >= PER_IP_PER_HOUR or len(_all) >= PER_DAY:
        return True
    q.append(t)
    _all.append(t)
    return False


class Enquiry(BaseModel):
    name: str
    clinicName: str
    email: str
    role: str | None = None
    phone: str | None = None
    clinicType: str | None = None
    sites: str | None = None
    practiceSystem: str | None = None
    message: str | None = None
    consent: bool = False
    page: str | None = None
    sentAt: str | None = None
    website: str | None = None               # the form's hidden bot trap: people never fill it in


LIMITS = {"name": 80, "clinicName": 120, "email": 190, "role": 80, "phone": 20, "clinicType": 60, "sites": 20,
          "practiceSystem": 80, "message": 2000, "page": 100}


@router.options("/public/enquiries", include_in_schema=False)
def enquiry_preflight(request: Request):
    r = Response(status_code=204)
    if not cors(request, r):
        return Response(status_code=403)
    return r


@router.post("/public/enquiries", status_code=201)
def receive(body: Enquiry, request: Request, response: Response):
    origin = request.headers.get("origin")
    if origin and not cors(request, response):
        return JSONResponse({"detail": "This website can't send enquiries here"}, status_code=403)
    if body.website:                                     # a bot: say thanks, keep nothing
        return {"ok": True}
    if too_many(request):
        return JSONResponse({"detail": "Too many enquiries - please email us instead"}, status_code=429,
                            headers=dict(response.headers))
    data = {k: (v.strip() if isinstance(v, str) else v) for k, v in body.model_dump().items()}
    for k, n in LIMITS.items():
        if data.get(k) and len(data[k]) > n:
            raise HTTPException(400, f"{k} is too long")
    if not data["name"] or not data["clinicName"] or not EMAIL.fullmatch(data["email"] or ""):
        raise HTTPException(400, "Name, clinic name and a valid email are needed")
    if not data["consent"]:
        raise HTTPException(400, "Consent to be contacted is needed")
    con = db.connect()
    cur = con.execute(
        "INSERT INTO enquiries (received_at, name, role, clinic_name, email, phone, clinic_type, sites, "
        "practice_system, message, page, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (db.now(), data["name"], data["role"] or None, data["clinicName"], data["email"], data["phone"] or None,
         data["clinicType"] or None, data["sites"] or None, data["practiceSystem"] or None, data["message"] or None,
         data["page"] or None, db.now()))
    db.log(con, "enquiry", cur.lastrowid, None, "received", "Enquiry received from the website")
    con.commit()
    return {"ok": True}


# ------------------------------------------------------------------ team: working through enquiries
def row(r):
    return {"id": r["id"], "receivedAt": r["received_at"], "name": r["name"], "role": r["role"],
            "clinicName": r["clinic_name"], "email": r["email"], "phone": r["phone"], "clinicType": r["clinic_type"],
            "sites": r["sites"], "practiceSystem": r["practice_system"], "message": r["message"], "page": r["page"],
            "status": r["status"], "customerId": r["customer_id"], "updatedAt": r["updated_at"]}


@router.get("/enquiries")
def list_enquiries(user=Depends(current_user)):
    con = db.connect()
    return [row(r) for r in con.execute("SELECT * FROM enquiries ORDER BY (status = 'new') DESC, received_at DESC")]


def get(con, eid):
    r = con.execute("SELECT * FROM enquiries WHERE id = ?", (eid,)).fetchone()
    if not r:
        raise HTTPException(404, "No such enquiry")
    return r


@router.get("/enquiries/{eid}")
def enquiry(eid: int, user=Depends(current_user)):
    con = db.connect()
    return {**row(get(con, eid)), "history": db.history(con, "enquiry", eid),
            "statuses": [{"key": k, "label": v} for k, v in db.ENQUIRY_STATUSES.items()]}


class StatusChange(BaseModel):
    status: str


@router.patch("/enquiries/{eid}", dependencies=[Depends(change)])
def set_status(eid: int, body: StatusChange, user=Depends(current_user)):
    con = db.connect()
    r = get(con, eid)
    if body.status not in db.ENQUIRY_STATUSES:
        raise HTTPException(400, "Unknown status")
    if body.status != r["status"]:
        con.execute("UPDATE enquiries SET status = ?, updated_at = ? WHERE id = ?", (body.status, db.now(), eid))
        db.log(con, "enquiry", eid, user, "status",
               f"{db.ENQUIRY_STATUSES[r['status']]} → {db.ENQUIRY_STATUSES[body.status]}")
        con.commit()
    return enquiry(eid, user)


class Note(BaseModel):
    text: str


def add_note(subject, sid, text, user):
    text = text.strip()
    if not text or len(text) > 2000:
        raise HTTPException(400, "Write a note (up to 2000 characters)")
    con = db.connect()
    db.log(con, subject, sid, user, "note", text)
    if subject == "enquiry":
        con.execute("UPDATE enquiries SET updated_at = ? WHERE id = ?", (db.now(), sid))
    con.commit()


@router.post("/enquiries/{eid}/notes", dependencies=[Depends(change)])
def enquiry_note(eid: int, body: Note, user=Depends(current_user)):
    get(db.connect(), eid)
    add_note("enquiry", eid, body.text, user)
    return {"ok": True}


@router.post("/enquiries/{eid}/convert", dependencies=[Depends(change)], status_code=201)
def convert(eid: int, user=Depends(current_user)):
    """Won: make a customer from the enquiry (the clinic isn't set up on Iris until you press that button)."""
    con = db.connect()
    r = get(con, eid)
    if r["customer_id"]:
        raise HTTPException(409, "Already a customer")
    cur = con.execute(
        "INSERT INTO customers (created_at, name, clinic_type, contact_name, contact_email, contact_phone, "
        "practice_system, enquiry_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        (db.now(), r["clinic_name"], r["clinic_type"], r["name"], r["email"], r["phone"], r["practice_system"], eid))
    cid = cur.lastrowid
    con.execute("UPDATE enquiries SET status = 'won', customer_id = ?, updated_at = ? WHERE id = ?", (cid, db.now(), eid))
    db.log(con, "enquiry", eid, user, "status", "Won: became a customer")
    db.log(con, "customer", cid, user, "created", f"Customer created from enquiry #{eid}")
    con.commit()
    return {"customerId": cid}
