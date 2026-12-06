"""The Overview page and the Settings page."""
from datetime import datetime

from fastapi import APIRouter, Depends, Request

from .core import db, iris_platform
from .team.auth import current_user, users
from .clinics.customers import health_map, summary
from .sales.enquiries import allowed_origins

router = APIRouter(prefix="/api")


@router.get("/overview")
def overview(user=Depends(current_user)):
    con = db.connect()
    enq = [dict(r) for r in con.execute("SELECT * FROM enquiries")]
    hm = health_map()
    cust = [summary(con, dict(r), hm) for r in con.execute("SELECT * FROM customers")]
    now = datetime.now()
    waiting = sorted((e for e in enq if e["status"] == "new"), key=lambda e: e["received_at"])
    live = [c for c in cust if c["status"] == "live"]
    return {
        "today": now.date().isoformat(),
        "enquiries": {k: sum(1 for e in enq if e["status"] == k) for k in db.ENQUIRY_STATUSES},
        "newEnquiries": [{"id": e["id"], "clinicName": e["clinic_name"], "name": e["name"], "clinicType": e["clinic_type"],
                          "sites": e["sites"], "receivedAt": e["received_at"],
                          "hours": round((now - datetime.fromisoformat(e["received_at"])).total_seconds() / 3600, 1)}
                         for e in waiting],
        "customers": {k: sum(1 for c in cust if c["status"] == k) for k in db.CUSTOMER_STATUSES},
        "attention": [c for c in cust if c["issues"] and c["status"] != "ended"],
        "setting_up": [c for c in cust if c["status"] in ("onboarding", "testing")],
        "live": live,
        "liveCalls7": sum((c["health"] or {}).get("calls7") or 0 for c in live),
        "liveBooked7": sum((c["health"] or {}).get("booked7") or 0 for c in live),
        "freeNumbers": con.execute("SELECT COUNT(*) FROM numbers WHERE status = 'free'").fetchone()[0],
        "platform": {"configured": iris_platform.configured(), "reachable": bool(hm) or not iris_platform.configured()},
    }


@router.get("/settings")
def settings(request: Request, user=Depends(current_user)):
    base = str(request.base_url).rstrip("/")
    return {"platform": iris_platform.status(),
            "website": {"enquiryUrl": f"{base}/api/public/enquiries", "allowedOrigins": allowed_origins()},
            "team": users(), "me": user}
