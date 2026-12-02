import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api } from "../api";

export function SignIn() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.login(username, password);
      await qc.invalidateQueries({ queryKey: ["me"] });
      navigate("/", { replace: true });
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="signin">
      <div className="story">
        <div className="brand" style={{ padding: 0 }}>Sara<span className="tag">Back office</span></div>
        <div>
          <h1>Enquiries, clinics and their set-up, in one place.</h1>
          <p className="small-hide">For the Sara team only. Clinic staff sign in to their own dashboard instead.</p>
        </div>
        <p className="small-hide" style={{ fontSize: 13 }}>No patient data is kept here: the Sara platform only sends counts.</p>
      </div>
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
    </div>
  );
}
