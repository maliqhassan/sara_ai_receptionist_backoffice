"""
The Costs page (admin only): what Iris's calls cost, per clinic and in total, for the last 7, 30 or 90 days.
AI (Claude) and Deepgram, from the Iris platform's GET /api/provision/costs. Numbers only: the platform never sends
callers, words or phone numbers. Clinic logins can't see this: they use the clinic portal, never the back office.
"""
from fastapi import APIRouter, Depends, HTTPException

from ..core import db, iris_platform
from ..team.auth import current_user

router = APIRouter(prefix="/api")
PERIODS = (7, 30, 90)


@router.get("/costs")
def costs(days: int = 30, user=Depends(current_user)):
    if days not in PERIODS:
        raise HTTPException(400, f"Choose one of {', '.join(map(str, PERIODS))} days")
    data = iris_platform.costs(days)
    con = db.connect()
    customers = {r["platform_clinic_id"]: (r["id"], r["name"])
                 for r in con.execute("SELECT id, name, platform_clinic_id FROM customers "
                                      "WHERE platform_clinic_id IS NOT NULL")}
    for c in data.get("clinics", []):
        cust = customers.get(c.get("id"))
        c["customerId"], c["customerName"] = (cust if cust else (None, None))
    return data
