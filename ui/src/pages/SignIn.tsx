import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";
import { Mark } from "../components/icons";

export function SignIn() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [ticket, setTicket] = useState<string | null>(null);      // password right: now the code from the phone
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try { await fn(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  const done = async () => {
    await qc.invalidateQueries({ queryKey: ["me"] });
    navigate("/", { replace: true });
  };

  const submit = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api.login(username, password);
    setPassword("");
    if ("needsCode" in r) { setTicket(r.ticket); return; }
    await done();
  }); };

  const submitCode = (e: FormEvent) => { e.preventDefault(); run(async () => {
    try {
      const r = await api.loginCode(ticket!, code);
      if (r.backupLeft !== undefined) sessionStorage.setItem("bo-backup-left", String(r.backupLeft));
      await done();
    } catch (err) {
      if ((err as Error).message.includes("password again")) { setTicket(null); setCode(""); }
      throw err;
    }
  }); };

  return (
    <div className="signin">
      <div className="story">
        <div className="brand" style={{ padding: 0 }}><Mark size={34} /><span className="label">Iris<small>by Larkspur · Back office</small></span></div>
        <div>
          <h1>Enquiries, clinics and their set-up, in one place.</h1>
          <p className="small-hide">For the Larkspur team only. Clinic staff sign in to their own portal instead.</p>
        </div>
        <p className="small-hide" style={{ fontSize: 13 }}>No patient data is kept here: the Iris platform only sends counts.</p>
      </div>
      {ticket ? (
        <form onSubmit={submitCode} aria-labelledby="code-h">
          <h2 id="code-h">Enter your code</h2>
          <p className="sub">Open the authenticator app on your phone and type the 6-digit code for the Larkspur back
            office. Lost your phone? Type one of your backup codes instead.</p>
          <label htmlFor="c">Code</label>
          <input id="c" inputMode="numeric" autoComplete="one-time-code" maxLength={12} value={code}
                 onChange={(e) => setCode(e.target.value)} required autoFocus />
          <button className="btn solid" disabled={busy || code.replace(/\s/g, "").length < 6}>{busy ? "Checking…" : "Sign in"}</button>
          <button type="button" className="linkish" style={{ marginTop: 14 }} onClick={() => { setTicket(null); setCode(""); setError(null); }}>
            Start again</button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      ) : (
        <form onSubmit={submit} aria-labelledby="signin-h">
          <h2 id="signin-h">Sign in</h2>
          <label htmlFor="u">Username</label>
          <input id="u" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required />
          <label htmlFor="p">Password</label>
          <input id="p" type="password" autoComplete="current-password" value={password}
                 onChange={(e) => setPassword(e.target.value)} required />
          <button className="btn solid" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          {error && <p className="error" role="alert">{error}</p>}
        </form>
      )}
    </div>
  );
}
