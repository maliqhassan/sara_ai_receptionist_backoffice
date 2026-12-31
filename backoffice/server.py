"""
Iris back office - the API, and the screens built into ui/dist.

    python tools/set_password.py yourname          # your login (once)
    python -m backoffice.server                    # http://localhost:8070

Settings (environment variables, see .env.example):
    SARA_PLATFORM_URL, SARA_PROVISION_KEY      how to reach the Iris platform
    BACKOFFICE_WEBSITE_ORIGINS                 the website(s) allowed to send enquiries
    BACKOFFICE_DATA_DIR                        where the database lives (default: data/)
"""
import argparse

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse

from .team import auth
from .clinics import costs, customers, numbers
from .core import db
from .sales import enquiries
from . import overview

UI_DIST = db.ROOT / "ui" / "dist"

app = FastAPI(title="Iris back office", docs_url=None, redoc_url=None, openapi_url=None)
for module in (auth, enquiries, customers, numbers, costs, overview):
    app.include_router(module.router)


@app.on_event("startup")
def startup():
    db.purge_old_enquiries(db.connect())


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PATCH", "PUT", "DELETE"], include_in_schema=False)
def api_404(rest: str):
    raise HTTPException(404, "Not found")


@app.get("/{path:path}", include_in_schema=False)
def ui(path: str):
    """The React screens: real files from ui/dist, otherwise index.html (the app picks the page)."""
    if not (UI_DIST / "index.html").exists():
        return HTMLResponse("<h1>Screens not built</h1><p>cd ui &amp;&amp; npm install &amp;&amp; npm run build</p>", 503)
    f = (UI_DIST / path).resolve()
    if path and f.is_file() and UI_DIST.resolve() in f.parents:
        return FileResponse(f, headers={"Cache-Control": "public, max-age=31536000, immutable"}
                            if path.startswith("assets/") else {})
    return FileResponse(UI_DIST / "index.html", headers={"Cache-Control": "no-store"})


@app.middleware("http")
async def security_headers(request: Request, call_next):
    try:
        response = await call_next(request)
    except Exception:
        response = JSONResponse({"detail": "Something went wrong"}, status_code=500)
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Content-Security-Policy"] = ("default-src 'self'; img-src 'self' data:; style-src 'self' "
                                                   "'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; "
                                                   "form-action 'self'")
    if request.url.path.startswith("/api/") and not request.url.path.startswith("/api/public/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def main():
    import uvicorn
    ap = argparse.ArgumentParser(description="Iris back office")
    ap.add_argument("--host", default="127.0.0.1", help="0.0.0.0 to allow other computers (only behind HTTPS)")
    ap.add_argument("--port", type=int, default=8070)
    a = ap.parse_args()
    if not auth.users():
        print("No login yet. First run:  python tools/set_password.py")
    from backoffice.team import two_step
    if two_step.qr_svg("otpauth://totp/check?secret=AAAA") is None:
        print("⚠️  Two-step QR codes can't be drawn: the segno package is missing. Run: pip install -r requirements.txt")
    print(f"Iris back office: http://localhost:{a.port}")
    uvicorn.run(app, host=a.host, port=a.port)


if __name__ == "__main__":
    main()
