"""
Talks to the Iris platform's provisioning API (portal/provision_api.py in the ai_receptionist repo).

    SARA_PLATFORM_URL   e.g. https://sara.yourdomain.co.uk   (the server running Iris + the clinic dashboard)
    SARA_PROVISION_KEY  the same long random secret that's set on the platform

Only counts, costs and settings come back from the platform - never patient data.
"""
import os

import httpx
from fastapi import HTTPException


def configured():
    return bool(os.getenv("SARA_PLATFORM_URL") and os.getenv("SARA_PROVISION_KEY"))


def base_url():
    return (os.getenv("SARA_PLATFORM_URL") or "").rstrip("/")


def call(method, path, json=None, timeout=15):
    if not configured():
        raise HTTPException(503, "The Iris platform isn't connected yet (see Settings)")
    try:
        r = httpx.request(method, f"{base_url()}/api/provision{path}", json=json, timeout=timeout,
                          headers={"Authorization": f"Bearer {os.getenv('SARA_PROVISION_KEY')}"})
    except httpx.HTTPError as ex:
        raise HTTPException(502, f"Couldn't reach the Iris platform: {type(ex).__name__}")
    if r.status_code in (401, 404) and path == "/clinics":
        raise HTTPException(502, "The Iris platform refused the provisioning key (check it matches on both sides)")
    if r.status_code >= 400:
        try:
            detail = r.json().get("detail", r.text)
        except ValueError:
            detail = r.text[:200]
        raise HTTPException(r.status_code if r.status_code < 500 else 502, f"Iris platform: {detail}")
    return r.json()


def clinics():
    return call("GET", "/clinics")


def clinic(clinic_id):
    return call("GET", f"/clinics/{clinic_id}")


def create_clinic(**fields):
    return call("POST", "/clinics", fields)


def update_settings(clinic_id, **fields):
    return call("PATCH", f"/clinics/{clinic_id}/settings", fields)


def add_login(clinic_id, username):
    return call("POST", f"/clinics/{clinic_id}/logins", {"username": username})


def reset_login(clinic_id, username):
    return call("POST", f"/clinics/{clinic_id}/logins/{username}/reset")


def remove_login(clinic_id, username):
    return call("DELETE", f"/clinics/{clinic_id}/logins/{username}")


def costs(days=30):
    """What each clinic's calls cost (AI and Deepgram) over the last `days` days. Numbers only."""
    return call("GET", f"/costs?days={int(days)}", timeout=30)


def setup(clinic_id):
    return call("GET", f"/clinics/{clinic_id}/setup")


def save_setup(clinic_id, changes, by):
    return call("PUT", f"/clinics/{clinic_id}/setup", {"changes": changes, "by": by})


def import_website(url):
    """A draft of the clinic's setup from its own website (FAQs, team, hours, prices). Nothing is saved."""
    return call("POST", "/setup/import-website", {"url": url}, timeout=90)


def practice_systems():
    return call("GET", "/practice-systems")


def practice_system(clinic_id):
    return call("GET", f"/clinics/{clinic_id}/practice-system")


def connect_practice_system(clinic_id, system, fields, choice, by):
    """Iris checks the key with the clinic's system and keeps it; it never comes back here."""
    return call("POST", f"/clinics/{clinic_id}/practice-system",
                {"system": system, "fields": fields, "choice": choice, "by": by}, timeout=60)


def disconnect_practice_system(clinic_id):
    return call("DELETE", f"/clinics/{clinic_id}/practice-system")


def test_agent():
    return call("GET", "/test-agent")


def start_test_agent(clinic_id):
    """Iris starts her test-call agent for this clinic (one at a time, on the Iris computer)."""
    return call("POST", f"/clinics/{clinic_id}/test-agent/start", timeout=30)


def stop_test_agent():
    return call("POST", "/test-agent/stop", timeout=30)


def test_call_url(port):
    """The browser test call: the Iris computer's address, on the agent's port."""
    from urllib.parse import urlsplit
    host = urlsplit(base_url()).hostname or "localhost"
    return f"http://{host}:{int(port)}"


def test_booking(clinic_id):
    return call("POST", f"/clinics/{clinic_id}/test-booking", timeout=60)


def status():
    """For the Settings page: is the platform there, and does it accept our key?"""
    if not configured():
        return {"connected": False, "url": base_url() or None, "message": "Not set up"}
    try:
        n = len(clinics())
        return {"connected": True, "url": base_url(), "message": f"Connected: {n} clinic{'s' if n != 1 else ''}"}
    except HTTPException as ex:
        return {"connected": False, "url": base_url(), "message": ex.detail}
