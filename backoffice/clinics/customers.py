"""
Customers (clinics), their set-up, and the technical work done for them on the Iris platform.
"""
import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..core import db, iris_platform
from ..team.auth import change, current_user
from ..sales.enquiries import Note, add_note

router = APIRouter(prefix="/api")
PHONE = re.compile(r"\+?[0-9 ()\-]{7,20}")
EMAIL = re.compile(r"[^@\s]{1,64}@[^@\s]{1,190}\.[A-Za-z]{2,24}")
PHONE_SETUPS = {"forwarding": "The clinic forwards its number to Iris", "extension": "Iris is an extension on the clinic's phone system",
                "moved": "The clinic's number has moved to us"}

# The set-up checklist, in order. "auto" items come from the platform; "manual" ones the team ticks.
CHECKLIST = [
    ("agreement", "Contract and data processing agreement signed", "manual"),
    ("on_sara", "Set up on Iris", "auto"),
    ("details", "Clinic details complete", "auto"),
    ("number", "Routing number assigned", "auto"),
    ("forwarding", "Clinic forwards its calls to the routing number", "manual"),
    ("booking", "Booking system tested", "auto"),
    ("logins", "Staff logins created", "auto"),
    ("test_calls", "Three test calls made", "auto"),
    ("training", "Team shown the dashboard", "manual"),
]
MANUAL = {k for k, _, how in CHECKLIST if how == "manual"}


def uk(n):
    """+442039165407 -> 020 3916 5407 (for people to read)."""
    d = "0" + n[3:] if n.startswith("+44") else n
    return f"{d[:3]} {d[3:7]} {d[7:]}" if d.startswith("02") else f"{d[:5]} {d[5:]}"


def get(con, cid):
    r = con.execute("SELECT * FROM customers WHERE id = ?", (cid,)).fetchone()
    if not r:
        raise HTTPException(404, "No such customer")
    return dict(r)


def number_of(con, cid):
    r = con.execute("SELECT * FROM numbers WHERE customer_id = ? AND status = 'assigned'", (cid,)).fetchone()
    return dict(r) if r else None


def health_map():
    """Platform figures for every clinic, by clinic id ({} if the platform can't be reached)."""
    try:
        return {c["id"]: c for c in iris_platform.clinics()}
    except HTTPException:
        return {}


def setup(con, c, h):
    """Each checklist item: done or not, and a short line saying what's left. h = platform figures or None."""
    if h and isinstance(h.get("settingErrors"), list):        # the single-clinic answer lists them
        h = {**h, "settingErrors": len(h["settingErrors"])}
    ticks = {r["item"]: dict(r) for r in con.execute("SELECT * FROM checklist WHERE customer_id = ?", (c["id"],))}
    linked = bool(c["platform_clinic_id"])
    n = number_of(con, c["id"])
    unknown = "Waiting for the Iris platform"
    auto = {
        "on_sara": (linked and h is not None, f"Clinic id {c['platform_clinic_id']}" if linked else "Not set up yet"),
        "details": (bool(h) and not h.get("settingErrors") and not h.get("answersMissing") and not h.get("toConfirm"),
                    unknown if not h else "; ".join(filter(None, [
                        f"{h['settingErrors']} setting errors" if h.get("settingErrors") else "",
                        f"{h['answersMissing']} answers missing" if h.get("answersMissing") else "",
                        f"{h['toConfirm']} things to confirm" if h.get("toConfirm") else ""])) or "All answers filled in"),
        "number": (bool(n and h and h.get("routingNumber")),
                   uk(n["number"]) if n else "No number assigned"),
        "booking": (bool(c["booking_test_ok"]),
                    "Never tested" if not c["booking_test_at"] else
                    ("Last test passed" if c["booking_test_ok"] else f"Last test failed: {c['booking_test_msg']}")),
        "logins": (bool(h and h.get("logins")), unknown if not h else f"{h.get('logins', 0)} staff login(s)"),
        "test_calls": (bool(h and h.get("totalCalls", 0) >= 3),
                       unknown if not h else f"{min(h.get('totalCalls', 0), 3)} of 3 calls"),
    }
    items = []
    for key, label, how in CHECKLIST:
        if how == "manual":
            t = ticks.get(key)
            items.append({"key": key, "label": label, "auto": False, "done": bool(t),
                          "detail": f"Ticked by {t['done_by']}" if t else "Tick when done"})
        else:
            done, detail = auto[key]
            items.append({"key": key, "label": label, "auto": True, "done": done, "detail": detail})
    return items


def issues(c, h, items):
    out = []
    if h and isinstance(h.get("settingErrors"), list):
        h = {**h, "settingErrors": len(h["settingErrors"])}
    if c["status"] in ("testing", "live") and not c["platform_clinic_id"]:
        out.append("Not set up on Iris")
    if c["platform_clinic_id"] and h is None:
        out.append("Iris platform not answering")
    if h:
        if h.get("settingErrors"):
            out.append("Setting errors on Iris")
        if c["status"] == "live" and not h.get("calls7"):
            out.append("Live but no calls this week")
        if h.get("messagesWaiting", 0) >= 5:
            out.append(f"{h['messagesWaiting']} messages waiting at the clinic")
    if c["booking_test_at"] and not c["booking_test_ok"]:
        out.append("Booking system test failed")
    if c["status"] == "live" and not all(i["done"] for i in items):
        out.append("Live with set-up unfinished")
    return out


def summary(con, c, hm):
    h = hm.get(c["platform_clinic_id"]) if c["platform_clinic_id"] else None
    items = setup(con, c, h)
    n = number_of(con, c["id"])
    return {"id": c["id"], "name": c["name"], "status": c["status"], "createdAt": c["created_at"],
            "goLive": c["go_live"], "platformClinicId": c["platform_clinic_id"],
            "contact": {"name": c["contact_name"], "email": c["contact_email"], "phone": c["contact_phone"]},
            "routingNumber": n["number"] if n else None,
            "setup": {"done": sum(i["done"] for i in items), "total": len(items)},
            "health": {k: h.get(k) for k in ("calls7", "booked7", "messagesWaiting", "avgReply", "lastCall",
                                              "totalCalls", "unanswered7")} if h else None,
            "issues": issues(c, h, items)}


@router.get("/customers")
def customers(user=Depends(current_user)):
    con = db.connect()
    hm = health_map()
    return [summary(con, dict(r), hm) for r in con.execute("SELECT * FROM customers ORDER BY created_at DESC")]


@router.get("/customers/{cid}")
def customer(cid: int, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    detail, platform_error = None, None
    if c["platform_clinic_id"]:
        try:
            detail = iris_platform.clinic(c["platform_clinic_id"])
        except HTTPException as ex:
            platform_error = ex.detail
    hm = {c["platform_clinic_id"]: detail} if detail else {}
    return {**summary(con, c, hm),
            "details": {"doctor": c["doctor"], "address": c["address"], "clinicPhone": c["clinic_phone"],
                        "clinicEmail": c["clinic_email"], "clinicType": c["clinic_type"],
                        "practiceSystem": c["practice_system"]},
            "enquiryId": c["enquiry_id"],
            "checklist": setup(con, c, detail),
            "history": db.history(con, "customer", cid),
            "statuses": [{"key": k, "label": v} for k, v in db.CUSTOMER_STATUSES.items()],
            "phoneSetups": [{"key": k, "label": v} for k, v in PHONE_SETUPS.items()],
            "platform": {"connected": iris_platform.configured(), "error": platform_error,
                         "url": iris_platform.base_url() or None,
                         "clinic": None if not detail else {
                             "extension": detail.get("extension"), "backend": detail.get("backend"),
                             "settings": detail.get("settings"), "logins": detail.get("loginNames", []),
                             "settingErrors": detail.get("settingErrors", []), "warnings": detail.get("warnings", []),
                             "file": detail.get("file")}},
            "bookingTest": {"at": c["booking_test_at"], "ok": bool(c["booking_test_ok"]),
                            "message": c["booking_test_msg"]} if c["booking_test_at"] else None}


class NewCustomer(BaseModel):
    name: str
    contactName: str | None = None
    contactEmail: str | None = None
    contactPhone: str | None = None
    doctor: str | None = None
    address: str | None = None
    clinicPhone: str | None = None
    clinicEmail: str | None = None


@router.post("/customers", dependencies=[Depends(change)], status_code=201)
def add_customer(body: NewCustomer, user=Depends(current_user)):
    """Add a clinic. With the lead doctor's name it's set up on Iris straight away (Iris only has the clinics
    made here). Without it, it waits until the details are in and Set up on Iris is pressed."""
    name = body.name.strip()
    if not 2 <= len(name) <= 120:
        raise HTTPException(400, "Clinic name: 2-120 characters")
    contact = clean_contact(body.contactName, body.contactEmail, body.contactPhone)
    doctor, address = (body.doctor or "").strip()[:120] or None, (body.address or "").strip()[:300] or None
    phone, email = (body.clinicPhone or "").strip() or None, (body.clinicEmail or "").strip() or None
    if phone and not PHONE.fullmatch(phone):
        raise HTTPException(400, "Clinic phone: digits, spaces and + only")
    if email and not EMAIL.fullmatch(email):
        raise HTTPException(400, "Clinic email doesn't look right")
    con = db.connect()
    cur = con.execute("INSERT INTO customers (created_at, name, contact_name, contact_email, contact_phone, doctor, "
                      "address, clinic_phone, clinic_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                      (db.now(), name, *contact, doctor, address, phone, email))
    cid = cur.lastrowid
    db.log(con, "customer", cid, user, "created", "Clinic added")
    con.commit()
    out = {"customerId": cid, "onIris": False}
    if doctor and iris_platform.configured():
        try:
            create_on_platform(cid, user)
            out["onIris"] = True
        except HTTPException as ex:
            out["irisProblem"] = ex.detail                # the clinic is kept; Set up on Iris can be pressed again
    return out


def clean_contact(name, email, phone):
    name, email, phone = [(v or "").strip() or None for v in (name, email, phone)]
    if name and len(name) > 80:
        raise HTTPException(400, "Contact name is too long")
    if email and not EMAIL.fullmatch(email):
        raise HTTPException(400, "Contact email doesn't look right")
    if phone and not PHONE.fullmatch(phone):
        raise HTTPException(400, "Phone numbers: digits, spaces and + only")
    return name, email, phone


class CustomerChange(BaseModel):
    status: str | None = None
    name: str | None = None
    contactName: str | None = None
    contactEmail: str | None = None
    contactPhone: str | None = None
    doctor: str | None = None
    address: str | None = None
    clinicPhone: str | None = None
    clinicEmail: str | None = None
    practiceSystem: str | None = None


@router.patch("/customers/{cid}", dependencies=[Depends(change)])
def update(cid: int, body: CustomerChange, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    f = body.model_dump(exclude_unset=True)
    if "status" in f:
        if f["status"] not in db.CUSTOMER_STATUSES:
            raise HTTPException(400, "Unknown status")
        if f["status"] != c["status"]:
            con.execute("UPDATE customers SET status = ? WHERE id = ?", (f["status"], cid))
            db.log(con, "customer", cid, user, "status",
                   f"{db.CUSTOMER_STATUSES[c['status']]} → {db.CUSTOMER_STATUSES[f['status']]}")
            if f["status"] == "live" and not c["go_live"]:
                con.execute("UPDATE customers SET go_live = ? WHERE id = ?", (db.now()[:10], cid))
    if {"contactName", "contactEmail", "contactPhone"} & f.keys():
        name, email, phone = clean_contact(f.get("contactName", c["contact_name"]), f.get("contactEmail", c["contact_email"]),
                                           f.get("contactPhone", c["contact_phone"]))
        con.execute("UPDATE customers SET contact_name = ?, contact_email = ?, contact_phone = ? WHERE id = ?",
                    (name, email, phone, cid))
        db.log(con, "customer", cid, user, "details", "Contact details updated")
    plain = {"name": "name", "doctor": "doctor", "address": "address", "clinicPhone": "clinic_phone",
             "clinicEmail": "clinic_email", "practiceSystem": "practice_system"}
    changed = []
    for key, col in plain.items():
        if key in f:
            v = (f[key] or "").strip() or None
            if key == "name" and not v:
                raise HTTPException(400, "The clinic needs a name")
            if v and len(v) > 160:
                raise HTTPException(400, f"{key} is too long")
            if key == "clinicPhone" and v and not PHONE.fullmatch(v):
                raise HTTPException(400, "Clinic phone: digits, spaces and + only")
            if key == "clinicEmail" and v and not EMAIL.fullmatch(v):
                raise HTTPException(400, "Clinic email doesn't look right")
            con.execute(f"UPDATE customers SET {col} = ? WHERE id = ?", (v, cid))
            changed.append(key)
    if changed:
        db.log(con, "customer", cid, user, "details", "Clinic details updated")
    con.commit()
    return customer(cid, user)


@router.post("/customers/{cid}/notes", dependencies=[Depends(change)])
def customer_note(cid: int, body: Note, user=Depends(current_user)):
    get(db.connect(), cid)
    add_note("customer", cid, body.text, user)
    return {"ok": True}


class Tick(BaseModel):
    item: str
    done: bool


@router.post("/customers/{cid}/checklist", dependencies=[Depends(change)])
def tick(cid: int, body: Tick, user=Depends(current_user)):
    con = db.connect()
    get(con, cid)
    if body.item not in MANUAL:
        raise HTTPException(400, "That item is worked out automatically")
    label = next(lbl for k, lbl, _ in CHECKLIST if k == body.item)
    if body.done:
        con.execute("INSERT OR REPLACE INTO checklist (customer_id, item, done_at, done_by) VALUES (?, ?, ?, ?)",
                    (cid, body.item, db.now(), user))
        db.log(con, "customer", cid, user, "setup", f"Ticked: {label}")
    else:
        con.execute("DELETE FROM checklist WHERE customer_id = ? AND item = ?", (cid, body.item))
        db.log(con, "customer", cid, user, "setup", f"Unticked: {label}")
    con.commit()
    return {"ok": True}


# ------------------------------------------------------------------ work on the Iris platform
def linked(c):
    if not c["platform_clinic_id"]:
        raise HTTPException(400, "Set the clinic up on Iris first")
    return c["platform_clinic_id"]


@router.post("/customers/{cid}/platform/create", dependencies=[Depends(change)])
def create_on_platform(cid: int, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    if c["platform_clinic_id"]:
        raise HTTPException(409, "Already set up on Iris")
    if not c["doctor"]:
        raise HTTPException(400, "Add the lead doctor's name first (Clinic details)")
    r = iris_platform.create_clinic(name=c["name"], doctor=c["doctor"], address=c["address"] or "London",
                               clinicPhone=c["clinic_phone"], clinicEmail=c["clinic_email"])
    con.execute("UPDATE customers SET platform_clinic_id = ? WHERE id = ?", (r["id"], cid))
    db.log(con, "customer", cid, user, "platform", f"Set up on Iris as {r['id']} (extension {r['extension']})")
    con.commit()
    return customer(cid, user)


class PhoneSettings(BaseModel):
    phoneSetup: str | None = None
    transferNumber: str | None = None


@router.patch("/customers/{cid}/platform/phone", dependencies=[Depends(change)])
def phone_settings(cid: int, body: PhoneSettings, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    f = body.model_dump(exclude_unset=True)
    if "phoneSetup" in f and f["phoneSetup"] not in (None, *PHONE_SETUPS):
        raise HTTPException(400, "Unknown phone set-up")
    iris_platform.update_settings(linked(c), **f, **({"clinicPhone": c["clinic_phone"]} if c["clinic_phone"] else {}))
    db.log(con, "customer", cid, user, "platform", "Phone settings changed on Iris")
    con.commit()
    return customer(cid, user)


@router.post("/customers/{cid}/platform/test-booking", dependencies=[Depends(change)])
def test_booking(cid: int, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    r = iris_platform.test_booking(linked(c))
    con.execute("UPDATE customers SET booking_test_at = ?, booking_test_ok = ?, booking_test_msg = ? WHERE id = ?",
                (db.now(), int(r["ok"]), r["message"], cid))
    db.log(con, "customer", cid, user, "platform", f"Booking system test {'passed' if r['ok'] else 'failed'}: {r['message']}")
    con.commit()
    return r


class NewLogin(BaseModel):
    username: str


@router.post("/customers/{cid}/logins", dependencies=[Depends(change)], status_code=201)
def add_login(cid: int, body: NewLogin, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    r = iris_platform.add_login(linked(c), body.username.strip().lower())
    db.log(con, "customer", cid, user, "login", f"Staff login created: {r['username']}")
    con.commit()
    return r                                             # the password is shown once and not kept here


@router.post("/customers/{cid}/logins/{username}/reset", dependencies=[Depends(change)])
def reset_login(cid: int, username: str, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    r = iris_platform.reset_login(linked(c), username)
    db.log(con, "customer", cid, user, "login", f"Password reset: {username}")
    con.commit()
    return r


@router.delete("/customers/{cid}/logins/{username}", dependencies=[Depends(change)])
def remove_login(cid: int, username: str, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    iris_platform.remove_login(linked(c), username)
    db.log(con, "customer", cid, user, "login", f"Staff login removed: {username}")
    con.commit()
    return {"ok": True}


# ---------- onboarding: the clinic's setup from its website, and its practice system ----------
class WebsiteImport(BaseModel):
    url: str


class SetupSave(BaseModel):
    changes: dict


class PracticeConnect(BaseModel):
    system: str
    fields: dict = {}
    choice: dict = {}


_imports = {}          # username -> times of recent website imports (each one fetches pages)


@router.get("/customers/{cid}/platform/setup")
def clinic_setup(cid: int, user=Depends(current_user)):
    con = db.connect()
    return iris_platform.setup(linked(get(con, cid)))


@router.post("/customers/{cid}/platform/import-website", dependencies=[Depends(change)])
def import_website(cid: int, body: WebsiteImport, user=Depends(current_user)):
    """A draft from the clinic's website, shown for checking; nothing is saved until Save."""
    import time
    con = db.connect()
    linked(get(con, cid))
    now = time.time()
    recent = [t for t in _imports.get(user, []) if now - t < 600]
    if len(recent) >= 10:
        raise HTTPException(429, "That's a lot of website imports: please wait a few minutes.")
    _imports[user] = recent + [now]
    return iris_platform.import_website(body.url.strip())


@router.put("/customers/{cid}/platform/setup", dependencies=[Depends(change)])
def save_clinic_setup(cid: int, body: SetupSave, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    r = iris_platform.save_setup(linked(c), body.changes, user)
    db.log(con, "customer", cid, user, "platform", f"Clinic setup saved: {', '.join(sorted(body.changes))[:200]}")
    con.commit()
    return r


@router.get("/practice-systems")
def practice_systems(user=Depends(current_user)):
    return iris_platform.practice_systems()


@router.get("/customers/{cid}/platform/practice-system")
def practice_system(cid: int, user=Depends(current_user)):
    con = db.connect()
    return iris_platform.practice_system(linked(get(con, cid)))


@router.post("/customers/{cid}/platform/practice-system", dependencies=[Depends(change)])
def connect_practice_system(cid: int, body: PracticeConnect, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    r = iris_platform.connect_practice_system(linked(c), body.system, body.fields, body.choice, user)
    db.log(con, "customer", cid, user, "platform", f"Practice system connected: {body.system}")   # never the key
    con.commit()
    return r


@router.delete("/customers/{cid}/platform/practice-system", dependencies=[Depends(change)])
def disconnect_practice_system(cid: int, user=Depends(current_user)):
    con = db.connect()
    c = get(con, cid)
    r = iris_platform.disconnect_practice_system(linked(c))
    db.log(con, "customer", cid, user, "platform", "Practice system disconnected")
    con.commit()
    return r


# ---------- the Test call button: Iris's test-call agent for this clinic ----------
def _agent(clinic_id, s):
    return {**s, "forThisClinic": s.get("running") and s.get("clinic") == clinic_id,
            "url": iris_platform.test_call_url(s.get("port") or 7860)}


@router.get("/customers/{cid}/platform/test-call")
def test_call_status(cid: int, user=Depends(current_user)):
    con = db.connect()
    return _agent(linked(get(con, cid)), iris_platform.test_agent())


@router.post("/customers/{cid}/platform/test-call/start", dependencies=[Depends(change)])
def test_call_start(cid: int, user=Depends(current_user)):
    con = db.connect()
    clinic_id = linked(get(con, cid))
    s = iris_platform.start_test_agent(clinic_id)
    db.log(con, "customer", cid, user, "platform", "Test call agent started")
    con.commit()
    return _agent(clinic_id, s)


@router.post("/customers/{cid}/platform/test-call/stop", dependencies=[Depends(change)])
def test_call_stop(cid: int, user=Depends(current_user)):
    con = db.connect()
    clinic_id = linked(get(con, cid))
    return _agent(clinic_id, iris_platform.stop_test_agent())
