# Iris back office

> **The super admin's place (31 December 2026).** This is where you, the one super admin (`superadmin`), run
> everything: create and onboard clinics (website import, practice system and its key), make and reset clinic
> logins, watch every clinic, and see Costs. The Iris repository (AI_Receptionist) runs only the agent and each
> clinic's own portal login. There is one back office login; `python tools/set_password.py` sets it.


Where the business is run: enquiries from the website, clinics, their set-up,
routing numbers, and the technical work on the Iris platform. Super admin only.

| Project | What it is | Who uses it |
|---|---|---|
| `sara_ai_receptionist_home` | public website + "Book a demo" form | anyone |
| **this repo** | enquiries, clinics, onboarding, clinic logins, numbers, costs | the super admin (you) |
| `ai_receptionist` | Iris herself + each clinic's own portal login (all patient data) | clinics |

```
website form ──POST /api/public/enquiries──▶ back office ──provisioning API (secret key)──▶ Iris platform
```

**No patient data comes here.** The Iris platform only sends counts (calls, bookings, messages waiting), costs and
settings, never names, numbers, messages or transcripts. That keeps patient data on the UK Iris server.

## What's in it

- **Overview:** enquiries waiting for a reply (red after a day), clinics that need you, clinics being set up,
  and live clinics' calls this week.
- **Enquiries:** every website form submission. Mark contacted / demo booked / lost, add notes, and press
  **"They're signing up: add the clinic"** when they say yes.
- **Clinics:** the only place clinics are made. **Add a clinic** with its lead doctor sets it up on Iris straight
  away; Iris has only the clinics made here. Each clinic's status (onboarding, testing, live, paused, ended) and a
  nine-step set-up checklist: six steps tick themselves from the platform; you tick the other three. On a clinic's page:
  - **Set up on Iris:** for a clinic added without its doctor; creates it on the platform (settings + extension).
  - **Phone:** assign a routing number (the platform then routes it to that clinic) and choose how calls arrive.
  - **Test call:** Start Iris for this clinic, then Open the test call (the browser call on the Iris computer,
    port 7860). One clinic at a time; Stop when done. No terminal needed.
  - **Test booking system:** reads today's diary from the clinic's booking system, as Iris would.
  - **Clinic dashboard logins:** create, reset or remove the clinic team's logins. Passwords are shown once and
    never stored here.
- **Routing numbers:** the UK numbers you buy from your phone provider, free or assigned.
- **Costs:** what each clinic's calls cost you over the last 7, 30 or 90 days: AI (Claude) and speech (Deepgram),
  in total and per call, and how many questions were answered without the AI. Super admin only; clinics never see it.
- **Onboarding** (on each clinic's page): import its setup from its website (checked, then saved to Iris), and
  pick its practice system and paste its API key (Iris checks the key and keeps it; it never comes back here).
- **Settings:** two-step login, the platform connection, and what to set on the website.

## Run it

Python 3.11+ (and Node.js 20+ only if you change the screens).

```
pip install -r requirements.txt
python tools/set_password.py               # the superadmin password (also removes old logins such as maliq)
python tools/set_password.py --two-step-off   # ...and turn two-step off if the codes don't work
cp .env.example .env                       # fill it in, then load it into the environment
python -m backoffice.server                # http://localhost:8070
```

On Windows PowerShell, set the variables like `$env:SARA_PLATFORM_URL = "http://localhost:8080"`.

Connecting the pieces:
1. Make one long random key: `python -c "import secrets; print(secrets.token_urlsafe(32))"`.
2. Iris platform: set `SARA_PROVISION_KEY` to it and restart `dashboard.py`.
3. Back office: set `SARA_PROVISION_KEY` to the same value and `SARA_PLATFORM_URL` to the platform's address.
   Settings should then say "Connected".
4. Website: set `NEXT_PUBLIC_ENQUIRY_URL` to `https://<back office address>/api/public/enquiries`.
   Back office: set `BACKOFFICE_WEBSITE_ORIGINS` to the website's address.

The first time you sign in, the back office asks you to set up **two-step login**: scan a QR code with an
authenticator app (Google or Microsoft Authenticator) and save the ten backup codes. Every sign-in after that
needs your password and the 6-digit code. Lost phone and backup codes: `python tools/reset_two_step.py`
on the server.

Online, run it behind HTTPS (e.g. Caddy or nginx on the same machine) with `--host 0.0.0.0` only behind that
proxy, and set `BACKOFFICE_COOKIE_SECURE=1`. The proxy must add the visitor's address to the end of
`X-Forwarded-For` (Caddy does by default; nginx: `$proxy_add_x_forwarded_for`), so the enquiry limit counts each
visitor rather than everyone as one.

## Tests

```
python tests/test_backoffice.py ../ai_receptionist     # 52 checks, against a real copy of the Iris platform
```

The platform is copied to a temporary folder, so test clinics never touch the real one.

## Security

- **The superadmin login:** passwords are hashed (PBKDF2, 12+ characters). A signed HttpOnly, SameSite=Strict cookie
  lasts 8 hours (HTTPS-only when `BACKOFFICE_COOKIE_SECURE=1`). Five wrong passwords means a wait that doubles
  each time; one address trying many usernames is slowed too. A new password signs out every device.
- **Two-step login is required** (authenticator app + backup codes): a back office login can reset a clinic's
  portal password, so it could reach patient data. `BACKOFFICE_TWO_STEP=optional` is only for a laptop test copy.
- **Changes:** they need the `X-Backoffice` header, so a form on another website can't make them.
- **The website's form:** only the websites in `BACKOFFICE_WEBSITE_ORIGINS` can send enquiries (CORS).
  - Size and format checks on every field, and consent is required.
  - A hidden bot trap: people never fill it in.
  - At most 5 enquiries per hour from one address and 300 a day in total. Addresses are only held in memory,
    hashed, never stored. Behind the proxy, `X-Forwarded-For` is believed only from `BACKOFFICE_TRUSTED_PROXIES`
    (default this machine), and only its last entry, so a visitor can't fake their address.
- **The provisioning key:** it never reaches the browser. Only this server uses it.
- **Old enquiries:** those that never became clinics are deleted 24 months after the last activity, as the
  website's privacy notice says.

## Where things are

```
backoffice/server.py       starts the back office: security headers, serves the screens
backoffice/overview.py     the Overview and Settings pages
backoffice/team/           the one superadmin login: auth.py (passwords, sessions), two_step.py (authenticator codes)
backoffice/sales/          enquiries.py: the public "Book a demo" endpoint + working through enquiries
backoffice/clinics/        customers.py (customers, set-up checklist, actions on the Iris platform),
                           numbers.py (UK routing numbers)
backoffice/core/           db.py (the SQLite database, data/backoffice.db),
                           iris_platform.py (the client for the Iris platform's provisioning API)
tools/                     set_password.py, reset_two_step.py, clear_test_data.py
tests/test_backoffice.py   52 checks against a real copy of the Iris platform
ui/                        React 19 + TypeScript + Vite screens: src/pages (one per screen), src/components;
                           ui/dist is the built copy (in git)
```

Change the screens: `cd ui && npm install && npm run dev` (http://localhost:5173, API on :8070), then
`npm run build` and commit `ui/dist`.

## Not built yet

- **Email alert for new enquiries:** this needs an email account to send from.
- **Billing:** plans, invoices, payments.
- **Restarting the phone system after a number change:** for now, restart Iris's phone container.
- **Several Iris platforms:** this connects to one for now.
