import { useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { api, type CustomerDetail, type WebsiteDraft } from "../api";
import { useAction } from "../components/bits";

// Onboarding on the clinic's page: fill its setup from its own website, and connect its practice system.
// Iris keeps the setup and the key; the key is checked with the system there and never comes back here.

type Props = { c: CustomerDetail; refresh: unknown[][] };

const LABELS: Record<string, string> = {
  opening_hours: "Opening hours", doctors: "Team", faqs: "Questions and answers", treatments: "Treatments",
  prices: "Prices", parking: "Parking", address: "Address", phone: "Phone", email: "Email",
};

function show(v: unknown): string {
  if (v == null) return "–";
  if (typeof v === "string") return v;
  if (Array.isArray(v)) return v.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join("; ");
  return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${k}: ${typeof x === "string" ? x : JSON.stringify(x)}`).join("; ");
}

export function Onboarding({ c, refresh }: Props) {
  if (!c.platformClinicId) return null;
  return (<><Website c={c} refresh={refresh} /><PracticeSystem c={c} refresh={refresh} /></>);
}

function Website({ c, refresh }: Props) {
  const [url, setUrl] = useState("");
  const [draft, setDraft] = useState<WebsiteDraft | null>(null);
  const [keep, setKeep] = useState<Record<string, boolean>>({});
  const [load, busyLoad] = useAction((u: string) => api.importWebsite(c.id, u), {
    done: (r) => `Read ${r.pages.length} page${r.pages.length === 1 ? "" : "s"}: check it, then save`, refresh: [],
    onDone: (r) => { setDraft(r); setKeep(Object.fromEntries(Object.keys(r.draft).map((k) => [k, true]))); } });
  const [save, busySave] = useAction((changes: Record<string, unknown>) => api.saveSetup(c.id, changes), {
    done: "Saved to Iris: she uses it from the next call", refresh, onDone: () => setDraft(null) });
  const submit = (e: FormEvent) => { e.preventDefault(); if (url.trim()) load(url.trim()); };
  const chosen = draft ? Object.fromEntries(Object.entries(draft.draft).filter(([k]) => keep[k])) : {};

  return (
    <section className="panel">
      <h2>Clinic setup from its website</h2>
      <form className="inline-form" onSubmit={submit}>
        <label className="f">Website<input type="url" value={url} onChange={(e) => setUrl(e.target.value)}
                                           placeholder="https://www.clinic.co.uk" /></label>
        <button className="btn" disabled={busyLoad || !url.trim()}>{busyLoad ? "Reading…" : "Import"}</button>
      </form>
      {draft && (
        <>
          <p className="sub">From {draft.url}. Untick anything that's wrong, then save. Nothing is saved until you do.</p>
          {Object.keys(draft.draft).length ? (
            <ul className="list" style={{ borderTop: 0 }}>
              {Object.entries(draft.draft).map(([k, v]) => (
                <li key={k} className="msg" style={{ padding: "8px 0" }}>
                  <label style={{ display: "flex", gap: 8 }}>
                    <input type="checkbox" checked={!!keep[k]} onChange={(e) => setKeep({ ...keep, [k]: e.target.checked })} />
                    <span><b>{LABELS[k] ?? k.replace(/_/g, " ")}</b><span className="sub">{show(v).slice(0, 400)}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="sub">Nothing usable found on that site.</p>}
          {draft.notes.map((n) => <p key={n} className="sub">{n}</p>)}
          <div className="row-actions">
            <button className="btn solid" disabled={busySave || !Object.keys(chosen).length} onClick={() => save(chosen)}>
              Save to Iris</button>
            <button className="btn quiet" onClick={() => setDraft(null)}>Discard</button>
          </div>
        </>
      )}
    </section>
  );
}

function PracticeSystem({ c, refresh }: Props) {
  const systems = useQuery({ queryKey: ["practice-systems"], queryFn: api.practiceSystems });
  const st = useQuery({ queryKey: ["practice-system", c.id], queryFn: () => api.practiceSystem(c.id) });
  const [system, setSystem] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [choice, setChoice] = useState<Record<string, string>>({});
  const again = [...refresh, ["practice-system", c.id]];
  const [connect, busy] = useAction(() => api.connectPracticeSystem(c.id, system, fields, choice), {
    done: (r) => r.status === "choose" ? "Pick from the lists, then connect again" : `Connected: ${r.name ?? system}`,
    refresh: again, onDone: (r) => { if (r.status !== "choose") { setFields({}); setChoice({}); } } });
  const [disconnect] = useAction(() => api.disconnectPracticeSystem(c.id), { done: "Disconnected", refresh: again });
  const picked = systems.data?.systems.find((s) => s.key === system);
  const s = st.data;
  const lists = s?.status === "choose" ? s.choose ?? {} : {};

  return (
    <section className="panel">
      <h2>Practice system<span className="aside">{s ? (s.status === "none" ? s.inUseName : s.name) : ""}</span></h2>
      {s && s.status !== "none" && (
        <p className="sub">Key {s.key} saved{s.connectedBy ? ` by ${s.connectedBy}` : ""}. Iris books into {s.inUseName}.
          <button className="linkish" onClick={() => { if (confirm("Disconnect? Iris goes back to her own diary.")) disconnect(); }}>
            Disconnect</button></p>
      )}
      <form onSubmit={(e) => { e.preventDefault(); connect(); }}>
        <div className="form-grid">
          <label className="f full">System
            <select value={system} onChange={(e) => { setSystem(e.target.value); setFields({}); setChoice({}); }}>
              <option value="">Choose…</option>
              {systems.data?.systems.map((x) => <option key={x.key} value={x.key}>{x.name} ({x.for})</option>)}
            </select></label>
          {picked?.fields.map((f) => (
            <label key={f.key} className="f full">{f.label}
              <input type={f.secret ? "password" : "text"} autoComplete="off" value={fields[f.key] ?? ""}
                     onChange={(e) => setFields({ ...fields, [f.key]: e.target.value })} />
              <span className="sub">{f.help}</span></label>
          ))}
          {Object.entries(lists).map(([k, opts]) => (
            <label key={k} className="f full">{k.replace(/_/g, " ")}
              <select value={choice[k] ?? ""} onChange={(e) => setChoice({ ...choice, [k]: e.target.value })}>
                <option value="">Choose…</option>
                {opts.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select></label>
          ))}
        </div>
        {picked?.confirmEachBooking && <p className="sub">With this system the clinic confirms each booking Iris makes.</p>}
        <button className="btn" style={{ marginTop: 12 }} disabled={busy || !picked}>{busy ? "Checking…" : "Check and connect"}</button>
      </form>
      {systems.data && <p className="sub">{systems.data.notListed}</p>}
    </section>
  );
}
