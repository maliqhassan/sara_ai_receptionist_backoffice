"""
Back office API, end to end against a real Iris platform.

    python tests/test_backoffice.py /path/to/ai_receptionist

The platform is copied into a temporary folder and started there (so test clinics never touch the real one).
"""
import os
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parent.parent
PLATFORM_SRC = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT.parent / "ai_receptionist").resolve()
TMP = Path(tempfile.mkdtemp())
KEY = "test-provision-key-" + "x" * 24
WEBSITE = "https://www.example-website.co.uk"


def free_port():
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    p = s.getsockname()[1]
    s.close()
    return p


def start_platform():
    """A copy of the Iris platform, with its own data folder and the provisioning key set."""
    dest = TMP / "platform"
    files = subprocess.run(["git", "ls-files"], cwd=PLATFORM_SRC, capture_output=True, text=True).stdout.split()
    for f in files:
        if f.startswith("dashboard-ui/") and not f.startswith("dashboard-ui/dist"):
            continue
        (dest / f).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(PLATFORM_SRC / f, dest / f)
    port = free_port()
    env = dict(os.environ, SARA_DATA_DIR=str(TMP / "platform-data"), SARA_PROVISION_KEY=KEY)
    proc = subprocess.Popen([sys.executable, "-m", "portal.dashboard", "--port", str(port)], cwd=dest, env=env,
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(60):
        try:
            httpx.get(f"http://127.0.0.1:{port}/api/me", timeout=1)
            return proc, f"http://127.0.0.1:{port}", dest
        except httpx.HTTPError:
            time.sleep(0.25)
    proc.kill()
    raise SystemExit("The Iris platform didn't start")


def main():
    proc, url, platform_dir = start_platform()
    os.environ.update(BACKOFFICE_DATA_DIR=str(TMP / "bo-data"), SARA_PLATFORM_URL=url, SARA_PROVISION_KEY=KEY,
                      BACKOFFICE_WEBSITE_ORIGINS=WEBSITE)
    sys.path.insert(0, str(ROOT))
    from fastapi.testclient import TestClient
    from backoffice.team.auth import save_user
    from backoffice.server import app

    passed, total = 0, 0

    def ok(cond, label):
        nonlocal passed, total
        total += 1
        passed += bool(cond)
        print(f"{'✅' if cond else '❌'} {label}")

    H = {"X-Backoffice": "1"}
    try:
        save_user("superadmin", "owner-password-123")
        web = TestClient(app)
        form = {"name": "Priya Shah", "clinicName": "Willow Lane Skin Clinic", "email": "priya@example.co.uk",
                "clinicType": "Dermatology", "sites": "1", "message": "We miss calls at lunchtime", "consent": True,
                "page": "/demo"}

        # ---- the website's form
        r = web.options("/api/public/enquiries", headers={"Origin": WEBSITE, "Access-Control-Request-Method": "POST"})
        ok(r.status_code == 204 and r.headers.get("access-control-allow-origin") == WEBSITE, "website preflight allowed")
        ok(web.options("/api/public/enquiries", headers={"Origin": "https://evil.example"}).status_code == 403,
           "other websites can't send enquiries")
        r = web.post("/api/public/enquiries", json=form, headers={"Origin": WEBSITE})
        ok(r.status_code == 201 and r.headers.get("access-control-allow-origin") == WEBSITE, "enquiry received")
        ok(web.post("/api/public/enquiries", json=form, headers={"Origin": "https://evil.example"}).status_code == 403,
           "enquiry from another website refused")
        ok(web.post("/api/public/enquiries", json={**form, "consent": False}).status_code == 400, "consent required")
        ok(web.post("/api/public/enquiries", json={**form, "email": "not-an-email"}).status_code == 400, "bad email refused")
        ok(web.post("/api/public/enquiries", json={**form, "message": "x" * 5000}).status_code == 400, "too long refused")
        web.post("/api/public/enquiries", json={**form, "website": "http://spam", "name": "Bot"})
        statuses = [web.post("/api/public/enquiries", json={**form, "name": f"Flood {i}"}).status_code for i in range(6)]
        ok(429 in statuses, "flooding from one address is stopped")

        # ---- signing in
        team = TestClient(app)
        ok(team.get("/api/enquiries").status_code == 401, "enquiries need a login")
        ok(team.post("/api/login", json={"username": "superadmin", "password": "owner-password-123"}).status_code == 403,
           "login without X-Backoffice refused")
        r = team.post("/api/login", json={"username": "superadmin", "password": "owner-password-123"}, headers=H)
        ok(r.status_code == 200 and "httponly" in r.headers.get("set-cookie", "").lower(), "sign in")

        # ---- two-step login: required before anything else
        from backoffice.team import two_step
        ok(r.json().get("twoStepNeeded") is True and team.get("/api/enquiries").status_code == 403,
           "two-step login must be set up before the back office opens")
        ok(team.post("/api/two-step/start", json={"password": "wrong-password-xx"}, headers=H).status_code == 400,
           "setting up two-step needs the password")
        st = team.post("/api/two-step/start", json={"password": "owner-password-123"}, headers=H).json()
        secret = st["key"].replace(" ", "")
        ok(st["qr"].startswith("<svg") and st["uri"].startswith("otpauth://"), "QR code drawn by our own server")
        now_step = int(time.time() // 30)
        r = team.post("/api/two-step/confirm", json={"code": two_step.code_at(secret, now_step)}, headers=H)
        backup = r.json().get("backupCodes", [])
        ok(r.status_code == 200 and len(backup) == 10 and team.get("/api/enquiries").status_code == 200,
           "two-step on: ten backup codes, back office open")
        other = TestClient(app)
        r = other.post("/api/login", json={"username": "superadmin", "password": "owner-password-123"}, headers=H)
        ok(r.json().get("needsCode") and "set-cookie" not in r.headers and other.get("/api/me").status_code == 401,
           "password alone no longer signs in")
        ticket = r.json()["ticket"]
        ok(other.post("/api/login/code", json={"ticket": ticket, "code": "000000"}, headers=H).status_code == 401,
           "wrong code refused")
        ok(other.post("/api/login/code", json={"ticket": ticket, "code": two_step.code_at(secret, now_step)},
                      headers=H).status_code == 401, "the code used to switch it on can't be used again")
        r = other.post("/api/login/code", json={"ticket": ticket, "code": backup[0]}, headers=H)
        ok(r.status_code == 200 and r.json().get("backupLeft") == 9 and other.get("/api/me").status_code == 200,
           "a backup code works once")
        ok(other.post("/api/login/code", json={"ticket": ticket, "code": backup[0]}, headers=H).status_code == 401,
           "...and not twice")
        ok(TestClient(app).post("/api/login", json={"username": "nobody-here", "password": "x" * 12},
                                headers=H).status_code == 401, "unknown username: same answer as a wrong password")
        save_user("superadmin", "owner-password-456")
        ok(other.get("/api/me").status_code == 401, "a new password signs out every device")
        save_user("superadmin", "owner-password-123")
        r = team.post("/api/login", json={"username": "superadmin", "password": "owner-password-123"}, headers=H)
        team.post("/api/login/code", json={"ticket": r.json()["ticket"], "code": backup[1]}, headers=H)
        from backoffice.team.auth import client_ip
        fake = type("R", (), {"client": type("C", (), {"host": "203.0.113.9"})(),
                              "headers": {"x-forwarded-for": "1.1.1.1"}})()
        ok(client_ip(fake) == "203.0.113.9", "a visitor can't fake their address with X-Forwarded-For")

        # ---- enquiries
        lst = team.get("/api/enquiries").json()
        ok(not any(e["name"] == "Bot" for e in lst), "bot trap: nothing kept")
        eid = next(e["id"] for e in lst if e["name"] == "Priya Shah")
        ok(team.patch(f"/api/enquiries/{eid}", json={"status": "contacted"}).status_code == 403, "changes need X-Backoffice")
        team.patch(f"/api/enquiries/{eid}", json={"status": "demo_booked"}, headers=H)
        team.post(f"/api/enquiries/{eid}/notes", json={"text": "Demo Thursday 2pm"}, headers=H)
        e = team.get(f"/api/enquiries/{eid}").json()
        ok(e["status"] == "demo_booked" and any(h["text"] == "Demo Thursday 2pm" for h in e["history"]), "status + notes")
        r = team.post(f"/api/enquiries/{eid}/convert", headers=H)
        cid = r.json()["customerId"]
        ok(r.status_code == 201 and team.get(f"/api/enquiries/{eid}").json()["status"] == "won", "convert to customer")
        ok(team.post(f"/api/enquiries/{eid}/convert", headers=H).status_code == 409, "can't convert twice")

        # ---- customer set-up on the Iris platform
        c = team.get(f"/api/customers/{cid}").json()
        ok(c["contact"]["email"] == "priya@example.co.uk" and c["setup"]["done"] == 0, "customer from the enquiry")
        ok(team.post(f"/api/customers/{cid}/platform/create", headers=H).status_code == 400, "needs the doctor's name first")
        team.patch(f"/api/customers/{cid}", json={"doctor": "Dr Anna Reid", "address": "4 Willow Lane, London",
                                                  "clinicPhone": "020 7946 0000"}, headers=H)
        r = team.post(f"/api/customers/{cid}/platform/create", headers=H)
        clinic_id = r.json().get("platformClinicId")
        ok(r.status_code == 200 and clinic_id == "willow_lane_skin_clinic"
           and (platform_dir / "clinics" / f"{clinic_id}.py").exists(), "set up on Iris (clinic file made on the platform)")
        c = r.json()
        ok(next(i for i in c["checklist"] if i["key"] == "on_sara")["done"], "checklist: set up on Iris ticked automatically")

        r = team.post("/api/numbers", json={"number": "020 3916 5407", "provider": "Test SIP", "monthlyCost": "£1"}, headers=H)
        ok(r.status_code == 201 and r.json()["number"] == "+442039165407", "add a routing number (stored as +44)")
        ok(team.post("/api/numbers", json={"number": "+44 20 3916 5407"}, headers=H).status_code == 409, "no duplicates")
        ok(team.post("/api/numbers", json={"number": "12345"}, headers=H).status_code == 400, "not a UK number refused")
        nid = team.get("/api/numbers").json()[0]["id"]
        r = team.post(f"/api/customers/{cid}/number", json={"numberId": nid}, headers=H)
        ok(r.status_code == 200, "assign the number")
        plat = httpx.get(f"{url}/api/provision/clinics/{clinic_id}", headers={"Authorization": f"Bearer {KEY}"}).json()
        ok(plat["settings"]["routingNumber"] == "+442039165407", "the platform now routes that number to the clinic")
        ok(team.post(f"/api/customers/{cid}/number", json={"numberId": nid}, headers=H).status_code == 409,
           "one number per customer")

        r = team.post(f"/api/customers/{cid}/logins", json={"username": "willow.reception"}, headers=H)
        pw = r.json().get("password", "")
        clinic_login = httpx.post(f"{url}/api/login", json={"username": "willow.reception", "password": pw},
                                  headers={"X-Sara": "1"})
        ok(r.status_code == 201 and clinic_login.json().get("clinic") == clinic_id,
           "staff login made on the platform and it works")
        # onboarding: clinic setup and practice system, kept on Iris
        st = team.get(f"/api/customers/{cid}/platform/setup")
        ok(st.status_code == 200 and "profile" in st.json(), "onboarding: read the clinic setup from Iris")
        r = team.put(f"/api/customers/{cid}/platform/setup", json={"changes": {"parking": "Free parking at the back"}},
                     headers=H)
        ok(r.status_code == 200 and r.json()["profile"].get("parking") == "Free parking at the back",
           "onboarding: save the clinic setup to Iris")
        ok(team.post(f"/api/customers/{cid}/platform/import-website", json={"url": "not a website"}, headers=H)
           .status_code == 400, "onboarding: a bad website address is refused")
        ps = team.get("/api/practice-systems").json()
        ok(any(x["key"] == "dentally" for x in ps["systems"]), "onboarding: the practice system dropdown")
        ok(team.get(f"/api/customers/{cid}/platform/practice-system").json()["status"] == "none",
           "onboarding: no practice system yet")
        ok(team.post(f"/api/customers/{cid}/platform/practice-system", json={"system": "made_up"}, headers=H)
           .status_code == 400, "onboarding: an unknown system is refused")
        # the Test call button (here Iris can't really start: Pipecat isn't installed, so it stops and says why)
        tc = team.get(f"/api/customers/{cid}/platform/test-call")
        ok(tc.status_code == 200 and not tc.json()["running"] and tc.json()["url"].endswith(":7860"),
           "test call: stopped to begin with, and the address to open")
        ok(team.post(f"/api/customers/{cid}/platform/test-call/start").status_code == 403, "starting needs X-Backoffice")
        st = team.post(f"/api/customers/{cid}/platform/test-call/start", headers=H).json()
        ok(st["clinic"] == clinic_id and (st["forThisClinic"] or st["lastLines"]),
           "test call: started for this clinic (or says why it stopped)")
        ok(not team.post(f"/api/customers/{cid}/platform/test-call/stop", headers=H).json()["running"],
           "test call: stop")
        r = team.post(f"/api/customers/{cid}/platform/test-booking", headers=H).json()
        ok(r["ok"], f"booking system test ({r['message']})")
        team.post(f"/api/customers/{cid}/checklist", json={"item": "agreement", "done": True}, headers=H)
        ok(team.post(f"/api/customers/{cid}/checklist", json={"item": "on_sara", "done": True}, headers=H).status_code == 400,
           "automatic items can't be ticked by hand")
        c = team.get(f"/api/customers/{cid}").json()
        done = {i["key"] for i in c["checklist"] if i["done"]}
        ok({"agreement", "on_sara", "number", "booking", "logins"} <= done, f"checklist progress ({c['setup']['done']}/9)")
        team.patch(f"/api/customers/{cid}", json={"status": "live"}, headers=H)
        c = team.get(f"/api/customers/{cid}").json()
        ok(c["goLive"] and "Live with set-up unfinished" in c["issues"], "going live early is flagged")

        r = team.delete(f"/api/customers/{cid}/number", headers=H)
        plat = httpx.get(f"{url}/api/provision/clinics/{clinic_id}", headers={"Authorization": f"Bearer {KEY}"}).json()
        ok(r.status_code == 200 and plat["settings"]["routingNumber"] is None
           and team.get("/api/numbers").json()[0]["status"] == "free", "release the number (platform told too)")

        # ---- the rest
        ok(team.get("/api/platform/unlinked").status_code == 404
           and team.post("/api/customers/1/platform/link", json={"clinicId": "x"}, headers=H).status_code == 404,
           "no linking of clinics made outside the back office")
        r = team.post("/api/customers", json={"name": "Harbour Dental", "doctor": "Dr Lee Park",
                                              "address": "1 Quay Street, Bristol"}, headers=H)
        cid2 = r.json()["customerId"]
        c2 = team.get(f"/api/customers/{cid2}").json()
        ok(r.status_code == 201 and r.json()["onIris"] and c2["platformClinicId"],
           "adding a clinic with its doctor sets it up on Iris straight away")
        r = team.post("/api/customers", json={"name": "Later Clinic"}, headers=H)
        ok(r.status_code == 201 and not r.json()["onIris"], "without the doctor it waits for Set up on Iris")
        from backoffice.team import two_step as ts
        import base64
        import re as _re
        sec = ts.new_secret()
        ok(_re.fullmatch(r"[A-Z2-7]{32}", sec) and len(base64.b32decode(sec)) == 20
           and ts.grouped(sec).replace(" ", "") == sec,
           "the two-step setup key is plain base32 (A-Z, 2-7, no padding), as Google Authenticator wants")
        ov = team.get("/api/overview").json()
        ok(ov["enquiries"]["new"] >= 1 and ov["customers"]["live"] >= 0 and ov["platform"]["reachable"], "overview")
        s = team.get("/api/settings").json()
        ok(s["platform"]["connected"] and s["website"]["allowedOrigins"] == [WEBSITE], "settings: connections")
        ok(team.post("/api/team", json={"username": "helper", "password": "a-long-password-123"}, headers=H).status_code
           in (404, 405), "no other back office login can be added")
        ok(s["team"] == ["superadmin"], "one back office login: superadmin")
        try:
            save_user("maliq", "another-password-123")
            ok(False, "no other login can be saved")
        except ValueError:
            ok(True, "no other login can be saved")
        everything = str(team.get("/api/customers").json()) + str(team.get(f"/api/customers/{cid2}").json())
        ok("transcript" not in everything.lower(), "no transcripts come back from the platform")
        co = team.get("/api/costs?days=30")
        ok(co.status_code == 200 and {"clinics", "totals"} <= set(co.json())
           and any(c.get("customerId") == cid2 for c in co.json()["clinics"]),
           "costs: every clinic's call costs, linked to its customer (needs the platform's cost PR)")
        ok(team.get("/api/costs?days=12").status_code == 400, "costs: only 7, 30 or 90 days")
        ok(TestClient(app).get("/api/costs").status_code == 401, "costs need a team login")

        os.environ["SARA_PROVISION_KEY"] = "wrong-key-" + "y" * 24
        ok(not team.get("/api/settings").json()["platform"]["connected"], "a wrong key shows as not connected")
        os.environ["SARA_PROVISION_KEY"] = KEY
    finally:
        proc.kill()
        shutil.rmtree(TMP, ignore_errors=True)

    print(f"\n{passed}/{total} passed")
    return passed == total


if __name__ == "__main__":
    sys.exit(0 if main() else 1)
