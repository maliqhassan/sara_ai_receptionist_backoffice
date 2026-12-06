"""
Routing numbers: the UK numbers you buy from your phone (SIP) provider. Each live clinic gets one; the clinic
forwards its own number to it. Assigning a number here also tells the Iris platform, so calls to it reach
that clinic's Iris (the phone system picks it up on its next restart).
"""
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..core import db, iris_platform
from ..team.auth import change, current_user
from .customers import get as get_customer, linked, number_of

router = APIRouter(prefix="/api")


def normalise(number):
    """'020 3916 5407' / '+44 20 3916 5407' / '442039165407' -> '+442039165407' (UK numbers only)."""
    d = re.sub(r"\D", "", number or "")
    if d.startswith("44"):
        d = d[2:]
    if d.startswith("0"):
        d = d[1:]
    if not re.fullmatch(r"[1-37]\d{9}", d):
        raise HTTPException(400, "Enter a UK number, e.g. 020 3916 5407 or +44 20 3916 5407")
    return f"+44{d}"


def pretty(n):
    d = "0" + n[3:]
    return f"{d[:3]} {d[3:7]} {d[7:]}" if d.startswith("02") else f"{d[:5]} {d[5:]}"


def row(r, names):
    return {"id": r["id"], "number": r["number"], "display": pretty(r["number"]), "provider": r["provider"],
            "monthlyCost": r["monthly_cost"], "status": r["status"], "customerId": r["customer_id"],
            "customerName": names.get(r["customer_id"]), "assignedAt": r["assigned_at"], "notes": r["notes"],
            "addedAt": r["added_at"]}


@router.get("/numbers")
def numbers(user=Depends(current_user)):
    con = db.connect()
    names = {r["id"]: r["name"] for r in con.execute("SELECT id, name FROM customers")}
    return [row(r, names) for r in con.execute("SELECT * FROM numbers ORDER BY status = 'free' DESC, number")]


class NewNumber(BaseModel):
    number: str
    provider: str | None = None
    monthlyCost: str | None = None
    notes: str | None = None


@router.post("/numbers", dependencies=[Depends(change)], status_code=201)
def add_number(body: NewNumber, user=Depends(current_user)):
    n = normalise(body.number)
    con = db.connect()
    if con.execute("SELECT 1 FROM numbers WHERE number = ?", (n,)).fetchone():
        raise HTTPException(409, "That number is already in the list")
    for v in (body.provider, body.monthlyCost, body.notes):
        if v and len(v) > 200:
            raise HTTPException(400, "Too long")
    con.execute("INSERT INTO numbers (number, provider, monthly_cost, notes, added_at) VALUES (?, ?, ?, ?, ?)",
                (n, (body.provider or "").strip() or None, (body.monthlyCost or "").strip() or None,
                 (body.notes or "").strip() or None, db.now()))
    con.commit()
    return {"number": n}


class NumberChange(BaseModel):
    status: str | None = None
    provider: str | None = None
    monthlyCost: str | None = None
    notes: str | None = None


@router.patch("/numbers/{nid}", dependencies=[Depends(change)])
def update_number(nid: int, body: NumberChange, user=Depends(current_user)):
    con = db.connect()
    r = con.execute("SELECT * FROM numbers WHERE id = ?", (nid,)).fetchone()
    if not r:
        raise HTTPException(404, "No such number")
    f = body.model_dump(exclude_unset=True)
    if "status" in f:
        if f["status"] not in ("free", "reserved", "retired"):
            raise HTTPException(400, "Use a customer's page to assign a number")
        if r["status"] == "assigned":
            raise HTTPException(409, "Release it from the customer first")
        con.execute("UPDATE numbers SET status = ? WHERE id = ?", (f["status"], nid))
    for key, col in (("provider", "provider"), ("monthlyCost", "monthly_cost"), ("notes", "notes")):
        if key in f:
            con.execute(f"UPDATE numbers SET {col} = ? WHERE id = ?", ((f[key] or "").strip()[:200] or None, nid))
    con.commit()
    return {"ok": True}


class Assign(BaseModel):
    numberId: int


@router.post("/customers/{cid}/number", dependencies=[Depends(change)])
def assign(cid: int, body: Assign, user=Depends(current_user)):
    con = db.connect()
    c = get_customer(con, cid)
    clinic_id = linked(c)
    if number_of(con, cid):
        raise HTTPException(409, "This customer already has a routing number - release it first")
    r = con.execute("SELECT * FROM numbers WHERE id = ?", (body.numberId,)).fetchone()
    if not r or r["status"] != "free":
        raise HTTPException(409, "That number isn't free")
    iris_platform.update_settings(clinic_id, routingNumber=r["number"])        # the platform first: if it says no, nothing changes
    con.execute("UPDATE numbers SET status = 'assigned', customer_id = ?, assigned_at = ? WHERE id = ?",
                (cid, db.now(), r["id"]))
    db.log(con, "customer", cid, user, "number", f"Routing number {pretty(r['number'])} assigned")
    con.commit()
    return {"ok": True, "number": r["number"]}


@router.delete("/customers/{cid}/number", dependencies=[Depends(change)])
def release(cid: int, user=Depends(current_user)):
    con = db.connect()
    c = get_customer(con, cid)
    n = number_of(con, cid)
    if not n:
        raise HTTPException(404, "No routing number to release")
    if c["platform_clinic_id"]:
        iris_platform.update_settings(c["platform_clinic_id"], routingNumber=None)
    con.execute("UPDATE numbers SET status = 'free', customer_id = NULL, assigned_at = NULL WHERE id = ?", (n["id"],))
    db.log(con, "customer", cid, user, "number", f"Routing number {pretty(n['number'])} released")
    con.commit()
    return {"ok": True}
