import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { api, type Me } from "../api";

// Two-step login (Settings): set up with an authenticator app, then backup codes.
// The QR picture is drawn by our own server (backoffice/two_step.py); nothing loads from another website.

type Stage = "idle" | "password" | "scan" | "codes";

export function TwoStep({ me }: { me: Me }) {
  const status = useQuery({ queryKey: ["two-step"], queryFn: api.twoStep });
  const qc = useQueryClient();
  const [stage, setStage] = useState<Stage>(me.twoStepNeeded ? "password" : "idle");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ key: string; uri: string; qr: string | null } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [renew, setRenew] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const left = Number(sessionStorage.getItem("bo-backup-left") ?? "-1");

  async function run(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  const start = (e: FormEvent) => { e.preventDefault(); run(async () => {
    setSetup(await api.twoStepStart(password)); setPassword(""); setStage("scan");
  }); };
  const confirm = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api.twoStepConfirm(code); setCodes(r.backupCodes); setCode(""); setSetup(null); setStage("codes");
  }); };
  const doRenew = (e: FormEvent) => { e.preventDefault(); run(async () => {
    const r = await api.twoStepBackup(password, code); setCodes(r.backupCodes); setPassword(""); setCode("");
    setRenew(false); setStage("codes");
  }); };
  const finish = () => {
    setCodes([]); setSaved(false); setStage("idle"); sessionStorage.removeItem("bo-backup-left");
    qc.invalidateQueries({ queryKey: ["two-step"] }); qc.invalidateQueries({ queryKey: ["me"] });
  };
  function download() {
    const text = `Larkspur back office backup codes for ${me.name}\nEach code works once. Keep them somewhere safe, away from your phone.\n\n`
      + codes.join("\n") + "\n";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
    a.download = `larkspur-backoffice-backup-codes-${me.name}.txt`;
    a.click(); URL.revokeObjectURL(a.href); setSaved(true);
  }

  const s = status.data;
  return (
    <section className="panel two-step" aria-labelledby="ts-title">
      <h2 id="ts-title">Two-step login</h2>
      {me.twoStepNeeded && stage !== "codes" && (
        <p className="callout warn">A back office login can reset clinic portal passwords, so it needs a second step:
          a code from an app on your phone. Set this up once to continue. It takes about two minutes.</p>
      )}
      {stage === "codes" ? (
        <>
          <p className="sub"><b>Two-step login is on.</b> Save these backup codes now: they won't be shown again.
            If you lose your phone, each code lets you sign in once.</p>
          <ol className="backup-codes">{codes.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
          <div className="row-actions">
            <button type="button" className="btn" onClick={download}>Download as a text file</button>
            <button type="button" className="btn quiet" onClick={() => window.print()}>Print</button>
          </div>
          <label className="check-line">
            <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
            I've saved these codes somewhere safe
          </label>
          <button type="button" className="btn solid" disabled={!saved} onClick={finish}>Done</button>
        </>
      ) : stage === "scan" && setup ? (
        <form onSubmit={confirm}>
          <ol className="steps">
            <li>On your phone, open an authenticator app (Google Authenticator or Microsoft Authenticator are free).</li>
            <li>Tap <b>+</b>, then <b>Scan a QR code</b>, and point the camera at this:</li>
          </ol>
          {setup.qr ? <div className="qr" role="img" aria-label="QR code for your authenticator app"
                            dangerouslySetInnerHTML={{ __html: setup.qr }} />
            : <p className="form-error" role="alert">The QR picture can't be drawn: this server is missing the segno
                package. Stop it, run <code>pip install -r requirements.txt</code>, start it again and set up again.
                Or type the key below.</p>}
          <p className="sub">Can't scan? In the app choose <b>Enter a setup key</b>, pick <b>Time based</b>, and type
            the key below. It has only the letters A to Z and the numbers 2 to 7 (no zero, no one), and the spaces
            don't matter.</p>
          <p><code className="setup-key">{setup.key}</code>{" "}
            <button type="button" className="btn small" onClick={() => navigator.clipboard?.writeText(setup.key.replace(/ /g, ""))}>
              Copy the key</button>{" "}
            <a className="btn small" href={setup.uri}>Open in the authenticator app</a></p>
          <label className="f">3. The 6-digit code the app now shows
            <input inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code}
                   onChange={(e) => setCode(e.target.value)} required autoFocus /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="row-actions">
            <button className="btn solid" disabled={busy || code.replace(/\D/g, "").length !== 6}>
              {busy ? "Checking…" : "Turn on two-step login"}</button>
            {!me.twoStepNeeded && <button type="button" className="btn quiet" onClick={() => { setStage("idle"); setSetup(null); }}>Cancel</button>}
          </div>
        </form>
      ) : stage === "password" ? (
        <form onSubmit={start}>
          <label className="f">First, type your password to show it's you
            <input type="password" autoComplete="current-password" value={password}
                   onChange={(e) => setPassword(e.target.value)} required autoFocus /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="row-actions">
            <button className="btn solid" disabled={busy || !password}>{busy ? "Checking…" : "Continue"}</button>
            {!me.twoStepNeeded && <button type="button" className="btn quiet" onClick={() => setStage("idle")}>Cancel</button>}
          </div>
        </form>
      ) : !s ? null : s.on ? (
        <>
          <p className="sub"><b className="ok-text">On.</b> Signing in needs your password and a code from your phone.{" "}
            {s.backupLeft} backup code{s.backupLeft === 1 ? "" : "s"} left.</p>
          {left >= 0 && left <= 3 && <p className="callout warn">You signed in with a backup code and have {left} left.
            Make new ones below.</p>}
          {renew ? (
            <form onSubmit={doRenew}>
              <div className="form-grid">
                <label className="f">Password<input type="password" autoComplete="current-password" value={password}
                                                    onChange={(e) => setPassword(e.target.value)} required /></label>
                <label className="f">Code from your app<input inputMode="numeric" maxLength={7} value={code}
                                                              onChange={(e) => setCode(e.target.value)} required /></label>
              </div>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="row-actions">
                <button className="btn" disabled={busy}>Make new backup codes</button>
                <button type="button" className="btn quiet" onClick={() => setRenew(false)}>Cancel</button>
              </div>
            </form>
          ) : <div className="row-actions"><button type="button" className="btn" onClick={() => setRenew(true)}>New backup codes</button></div>}
          <p className="sub" style={{ marginTop: 12 }}>Lost your phone and your backup codes? On the server, run
            <code>python tools/reset_two_step.py {me.name}</code>, then set it up again here.</p>
        </>
      ) : (
        <div className="row-actions"><button type="button" className="btn solid" onClick={() => setStage("password")}>Set up two-step login</button></div>
      )}
    </section>
  );
}
