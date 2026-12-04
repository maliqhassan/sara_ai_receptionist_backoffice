import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, type Me } from "../api";
import { TwoStep } from "../components/TwoStep";
import { Failed, Loading, PageTop, useAction } from "../components/bits";

export function Settings({ me }: { me: Me }) {
  if (me.twoStepNeeded) return (<><PageTop title="Set up two-step login" /><div className="detail"><div><TwoStep me={me} /></div></div></>);
  return <SettingsPage me={me} />;
}

function SettingsPage({ me }: { me: Me }) {
  const q = useQuery({ queryKey: ["settings"], queryFn: api.settings });
  const [f, setF] = useState({ username: "", password: "" });
  const [add, busy] = useAction(api.addTeam, { done: "Login created", refresh: [["settings"]],
                                              onDone: () => setF({ username: "", password: "" }) });
  const [remove] = useAction(api.removeTeam, { done: "Login removed", refresh: [["settings"]] });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <Failed error={q.error} />;
  const s = q.data;
  function submit(e: FormEvent) {
    e.preventDefault();
    add(f.username.trim().toLowerCase(), f.password);
  }

  return (
    <>
      <PageTop title="Settings" />
      <div className="detail">
        <div>
          <section className="panel">
            <h2>Iris platform<span className={`aside ${s.platform.connected ? "ok-text" : "issue"}`}>{s.platform.message}</span></h2>
            <dl className="kv">
              <dt>Address</dt><dd>{s.platform.url ?? "Not set"}</dd>
            </dl>
            <p className="sub">Set on the server that runs the back office (in its <code>.env</code> file):
              <code>SARA_PLATFORM_URL</code> and <code>SARA_PROVISION_KEY</code>. The key must be the same long random
              secret that's set on the Iris platform.</p>
          </section>
          <section className="panel">
            <h2>Website enquiry form</h2>
            <dl className="kv">
              <dt>Enquiry address</dt><dd><code>{s.website.enquiryUrl}</code></dd>
              <dt>Allowed websites</dt>
              <dd>{s.website.allowedOrigins.length ? s.website.allowedOrigins.map((o) => <div key={o}><code>{o}</code></div>)
                   : <span className="issue">None: the website can't send enquiries yet</span>}</dd>
            </dl>
            <p className="sub">On the website, set <code>NEXT_PUBLIC_ENQUIRY_URL</code> to the enquiry address above (with the back
              office's public HTTPS address). Here, set <code>BACKOFFICE_WEBSITE_ORIGINS</code> to the website's address.</p>
          </section>
        </div>
        <div>
          <TwoStep me={me} />
          <section className="panel">
            <h2>Team logins</h2>
            <ul className="list" style={{ borderTop: 0 }}>
              {s.team.map((u) => (
                <li key={u} className="msg" style={{ padding: "8px 0" }}>
                  <span>{u}{u === s.me && <span className="sub" style={{ display: "inline" }}> (you)</span>}</span>
                  {u !== s.me && <button className="btn danger small" onClick={() => { if (confirm(`Remove ${u}?`)) remove(u); }}>Remove</button>}
                </li>
              ))}
            </ul>
            <form onSubmit={submit} style={{ marginTop: 12 }}>
              <div className="form-grid">
                <label className="f">Username<input required value={f.username} pattern="[a-z0-9][a-z0-9_.\-]{2,31}"
                                                    onChange={(e) => setF({ ...f, username: e.target.value })} /></label>
                <label className="f">Password <span>(12+ characters)</span>
                  <input required type="password" minLength={12} autoComplete="new-password" value={f.password}
                         onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
              </div>
              <button className="btn" style={{ marginTop: 12 }} disabled={busy}>Add team member</button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
