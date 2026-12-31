import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useParams } from "react-router-dom";
import { api, type CustomerDetail, type CustomerStatus } from "../api";
import { Empty, Failed, History, Loading, PageTop, Secret, useAction } from "../components/bits";
import { IconBack, IconCheck } from "../components/icons";
import { CUSTOMER, ago, day, ukNumber } from "../format";
import { Onboarding } from "./Onboarding";

// Practice systems Iris connects to (keep in step with pms/__init__.py on the platform)
const SYSTEM_NAMES: Record<string, string> = {
  local: "Iris's own diary", openemr: "OpenEMR", cliniko: "Cliniko", semble: "Semble",
  dentally: "Dentally", practicehub: "PracticeHub", pabau: "Pabau (team confirms each booking)",
};

export function CustomerPage() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["customer", id], queryFn: () => api.customer(id), refetchInterval: 60_000 });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <Failed error={q.error} />;
  return <Customer c={q.data} />;
}

function Customer({ c }: { c: CustomerDetail }) {
  const refresh = [["customer", String(c.id)], ["customers"], ["overview"], ["numbers"]];
  const [setStatus, busyStatus] = useAction(
    (s: CustomerStatus) => api.updateCustomer(c.id, { status: s }),
    { done: (r) => `Status: ${CUSTOMER[r.status].label}`, refresh });
  const [note, busyNote] = useAction((t: string) => api.customerNote(c.id, t), { done: "Note added", refresh });

  return (
    <>
      <PageTop crumb={<Link to="/customers"><IconBack size={14} /> Customers</Link>} title={c.name}
               meta={<label className="nowrap">
                 <span className="sr-only">Status</span>
                 <select className="select-status" value={c.status} disabled={busyStatus}
                         style={{ color: CUSTOMER[c.status].colour }}
                         onChange={(e) => setStatus(e.target.value as CustomerStatus)}>
                   {c.statuses.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
                 </select></label>} />
      <div className="facts">
        <div>Customer since<b>{day(c.createdAt)}</b></div>
        <div>Live since<b>{c.goLive ? day(c.goLive) : "Not live yet"}</b></div>
        <div>Set-up<b>{c.setup.done} of {c.setup.total} done</b></div>
        <div>Calls (7 days)<b>{c.health?.calls7 ?? "–"}</b></div>
        <div>Last call<b>{c.health?.lastCall ? ago(c.health.lastCall) : "–"}</b></div>
      </div>
      {c.issues.length > 0 && <p className="callout warn">{c.issues.join(". ")}.</p>}
      {c.platform.error && <p className="callout warn">Iris platform: {c.platform.error}</p>}

      <div className="detail">
        <div>
          <Checklist c={c} refresh={refresh} />
          <section className="panel">
            <h2>Notes and history</h2>
            <History items={c.history} onNote={note} busy={busyNote} />
          </section>
        </div>
        <div>
          <Iris c={c} refresh={refresh} />
          <Onboarding c={c} refresh={refresh} />
          <Phone c={c} refresh={refresh} />
          <Logins c={c} refresh={refresh} />
          <Details c={c} refresh={refresh} />
        </div>
      </div>
    </>
  );
}

type Props = { c: CustomerDetail; refresh: unknown[][] };

/* ---------- the set-up checklist ---------- */
function Checklist({ c, refresh }: Props) {
  // the tick shows at once; if the server says no, the next refresh puts it back
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const [tick] = useAction((item: string, done: boolean) => api.tick(c.id, item, done), {
    refresh, onDone: () => setShown({}) });
  return (
    <section className="panel">
      <h2>Set-up<span className="aside">{c.setup.done} of {c.setup.total} done</span></h2>
      <ol className="checklist">
        {c.checklist.map((i) => (
          <li key={i.key} className={(shown[i.key] ?? i.done) ? "done" : ""}>
            <span className="tickbox" aria-hidden="true">{(shown[i.key] ?? i.done) && <IconCheck size={14} />}</span>
            <div>
              <div className="what">{i.label}</div>
              <div className="how">{i.detail}</div>
            </div>
            {i.auto ? <span className="auto">automatic</span> : (
              <input type="checkbox" checked={shown[i.key] ?? i.done} aria-label={`${i.label}: done`}
                     onChange={(e) => { setShown({ ...shown, [i.key]: e.target.checked }); tick(i.key, e.target.checked); }} />
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ---------- on the Iris platform ---------- */
function Iris({ c, refresh }: Props) {
  const [create, busyCreate] = useAction(() => api.createOnSara(c.id), { done: "Set up on Iris", refresh });
  const [test, busyTest] = useAction(() => api.testBooking(c.id), {
    done: (r) => r.ok ? "Booking system test passed" : `Booking system test failed: ${r.message}`, refresh });
  const [link, busyLink] = useAction((cid: string) => api.linkToSara(c.id, cid), { done: "Linked", refresh });
  const [linking, setLinking] = useState(false);
  const unlinked = useQuery({ queryKey: ["unlinked"], queryFn: api.unlinked, enabled: linking });
  const p = c.platform.clinic;

  if (!c.platform.connected) {
    return <section className="panel"><h2>On Iris</h2>
      <p className="sub">The Iris platform isn't connected. See <Link to="/settings">Settings</Link>.</p></section>;
  }
  if (!c.platformClinicId) {
    return (
      <section className="panel">
        <h2>On Iris</h2>
        <p className="sub" style={{ marginTop: 0 }}>Creates the clinic on the Iris platform with a phone extension
          and a settings file to fill in. Needs the lead doctor's name (Clinic details below).</p>
        <div className="row-actions">
          <button className="btn solid" disabled={busyCreate || !c.details.doctor} onClick={() => create()}>Set up on Iris</button>
          <button className="linkish" onClick={() => setLinking((l) => !l)}>It's already on Iris: link it</button>
        </div>
        {linking && (unlinked.data?.length ? (
          <div className="inline-form" style={{ marginTop: 12 }}>
            <select id="link-to" aria-label="Clinic on Iris" defaultValue="">
              <option value="" disabled>Choose the clinic</option>
              {unlinked.data.map((u) => <option key={u.id} value={u.id}>{u.name ?? u.id} ({u.id})</option>)}
            </select>
            <button className="btn" disabled={busyLink} onClick={() => {
              const v = (document.getElementById("link-to") as HTMLSelectElement).value;
              if (v) link(v);
            }}>Link this clinic</button>
          </div>
        ) : <p className="sub">{unlinked.isLoading ? "Loading…" : "Every clinic on Iris is already linked to a customer."}</p>)}
      </section>
    );
  }
  return (
    <section className="panel">
      <h2>On Iris<span className="aside">{c.platformClinicId}</span></h2>
      {p ? (
        <>
          <dl className="kv">
            <dt>Phone extension</dt><dd>{p.extension ?? "–"}</dd>
            <dt>Bookings go to</dt><dd>{SYSTEM_NAMES[p.backend] ?? p.backend}</dd>
            <dt>Booking test</dt>
            <dd>{c.bookingTest ? <><span className={c.bookingTest.ok ? "ok-text" : "issue"}>
              {c.bookingTest.ok ? "Passed" : "Failed"}</span> {ago(c.bookingTest.at)}{!c.bookingTest.ok && `: ${c.bookingTest.message}`}</>
              : "Not tested yet"}</dd>
            <dt>Settings file</dt><dd><code>{p.file}</code></dd>
          </dl>
          {(p.settingErrors.length > 0 || p.warnings.length > 0) && (
            <details style={{ marginTop: 12 }}>
              <summary className="sub" style={{ cursor: "pointer" }}>
                {p.settingErrors.length ? `${p.settingErrors.length} errors, ` : ""}{p.warnings.length} things to fill in or confirm
              </summary>
              <ul className="sub" style={{ paddingLeft: 18 }}>
                {[...p.settingErrors, ...p.warnings].map((w) => <li key={w}>{w}</li>)}
              </ul>
            </details>
          )}
          <div className="row-actions">
            <button className="btn" disabled={busyTest} onClick={() => test()}>{busyTest ? "Testing…" : "Test booking system"}</button>
            {c.platform.url && <a className="btn quiet" href={`${c.platform.url}/clinic/${c.platformClinicId}`}
                                  target="_blank" rel="noreferrer">Open clinic dashboard</a>}
          </div>
        </>
      ) : <p className="sub">The Iris platform isn't answering right now.</p>}
    </section>
  );
}

/* ---------- phone: routing number + how calls arrive ---------- */
function Phone({ c, refresh }: Props) {
  const numbers = useQuery({ queryKey: ["numbers"], queryFn: api.numbers });
  const [assign, busyAssign] = useAction((nid: number) => api.assignNumber(c.id, nid), { done: "Routing number assigned", refresh });
  const [release, busyRelease] = useAction(() => api.releaseNumber(c.id), { done: "Routing number released", refresh });
  const [setPhone, busyPhone] = useAction((v: string | null) => api.phoneSettings(c.id, { phoneSetup: v }), { done: "Saved on Iris", refresh });
  const free = numbers.data?.filter((n) => n.status === "free") ?? [];
  const s = c.platform.clinic?.settings;
  const [choice, setChoice] = useState<string>("");

  return (
    <section className="panel">
      <h2>Phone</h2>
      {!c.platformClinicId ? <p className="sub" style={{ margin: 0 }}>Set the clinic up on Iris first.</p> : (
        <>
          <dl className="kv">
            <dt>Routing number</dt>
            <dd>{c.routingNumber ? <b className="mono-num">{ukNumber(c.routingNumber)}</b> : "None yet"}</dd>
            <dt>Clinic's own number</dt><dd>{c.details.clinicPhone ?? "–"}</dd>
          </dl>
          {c.routingNumber ? (
            <div className="row-actions">
              <button className="btn danger small" disabled={busyRelease} onClick={() => {
                if (confirm(`Release ${ukNumber(c.routingNumber)}? Calls to it will stop reaching ${c.name}'s Iris.`)) release();
              }}>Release number</button>
            </div>
          ) : free.length ? (
            <div className="inline-form" style={{ marginTop: 12 }}>
              <select aria-label="Free routing number" value={choice} onChange={(e) => setChoice(e.target.value)}>
                <option value="">Choose a free number</option>
                {free.map((n) => <option key={n.id} value={n.id}>{n.display}{n.provider ? ` (${n.provider})` : ""}</option>)}
              </select>
              <button className="btn" disabled={!choice || busyAssign} onClick={() => assign(Number(choice))}>Assign</button>
            </div>
          ) : <p className="sub">No free numbers. <Link to="/numbers">Add one</Link> first.</p>}
          <label className="f" style={{ marginTop: 16 }}>How calls reach Iris
            <select value={s?.phoneSetup ?? ""} disabled={busyPhone || !s} onChange={(e) => setPhone(e.target.value || null)}>
              <option value="">Not decided yet</option>
              {c.phoneSetups.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
            </select>
          </label>
          <p className="sub" style={{ marginBottom: 0 }}>Phone changes take effect when Iris's phone system next restarts.</p>
        </>
      )}
    </section>
  );
}

/* ---------- clinic staff logins (on the platform) ---------- */
function Logins({ c, refresh }: Props) {
  const [secret, setSecret] = useState<{ username: string; password: string } | null>(null);
  const [name, setName] = useState("");
  const [add, busyAdd] = useAction((u: string) => api.addLogin(c.id, u), {
    done: (r) => `Login created: ${r.username}`, refresh, onDone: (r) => { setSecret(r); setName(""); } });
  const [reset, busyReset] = useAction((u: string) => api.resetLogin(c.id, u), {
    done: (r) => `New password for ${r.username}`, refresh, onDone: setSecret });
  const [remove] = useAction((u: string) => api.removeLogin(c.id, u), { done: "Login removed", refresh });
  const logins = c.platform.clinic?.logins ?? [];
  function submit(e: FormEvent) {
    e.preventDefault();
    if (name.trim()) add(name.trim());
  }
  if (!c.platformClinicId) return null;
  return (
    <section className="panel">
      <h2>Clinic dashboard logins<span className="aside">{logins.length}</span></h2>
      {logins.length ? (
        <ul className="list" style={{ borderTop: 0 }}>
          {logins.map((u) => (
            <li key={u} className="msg" style={{ padding: "8px 0" }}>
              <span>{u}</span>
              <span className="row-actions" style={{ margin: 0 }}>
                <button className="btn quiet small" disabled={busyReset} onClick={() => reset(u)}>New password</button>
                <button className="btn danger small" onClick={() => { if (confirm(`Remove ${u}'s access?`)) remove(u); }}>Remove</button>
              </span>
            </li>
          ))}
        </ul>
      ) : <Empty>No logins yet: the clinic's team can't see their calls.</Empty>}
      <form className="inline-form" style={{ marginTop: 12 }} onSubmit={submit}>
        <label className="f">New username<input value={name} onChange={(e) => setName(e.target.value.toLowerCase())}
                                                 placeholder="e.g. reception" pattern="[a-z0-9][a-z0-9_.\-]{2,31}" /></label>
        <button className="btn" disabled={busyAdd || !name.trim()}>Create login</button>
      </form>
      {secret && <Secret {...secret} onClose={() => setSecret(null)} />}
    </section>
  );
}

/* ---------- contact + clinic details ---------- */
function Details({ c, refresh }: Props) {
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({
    name: c.name, contactName: c.contact.name ?? "", contactEmail: c.contact.email ?? "", contactPhone: c.contact.phone ?? "",
    doctor: c.details.doctor ?? "", address: c.details.address ?? "", clinicPhone: c.details.clinicPhone ?? "",
    clinicEmail: c.details.clinicEmail ?? "", practiceSystem: c.details.practiceSystem ?? "",
  });
  const [save, busy] = useAction(() => api.updateCustomer(c.id, f), { done: "Details saved", refresh, onDone: () => setEditing(false) });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  if (!editing) {
    return (
      <section className="panel">
        <h2>Clinic details<button className="linkish" onClick={() => setEditing(true)}>Edit</button></h2>
        <dl className="kv">
          <dt>Contact</dt><dd>{c.contact.name ?? "–"}{c.contact.email && <> · <a href={`mailto:${c.contact.email}`}>{c.contact.email}</a></>}{c.contact.phone && <> · {c.contact.phone}</>}</dd>
          <dt>Lead doctor</dt><dd>{c.details.doctor ?? <span className="issue">Needed to set up on Iris</span>}</dd>
          <dt>Address</dt><dd>{c.details.address ?? "–"}</dd>
          <dt>Clinic phone</dt><dd>{c.details.clinicPhone ?? "–"}</dd>
          <dt>Clinic email</dt><dd>{c.details.clinicEmail ?? "–"}</dd>
          <dt>Type</dt><dd>{c.details.clinicType ?? "–"}</dd>
          <dt>Booking system</dt><dd>{c.details.practiceSystem ?? "–"}</dd>
          {c.enquiryId && <><dt>Came from</dt><dd><Link to={`/enquiries/${c.enquiryId}`}>Enquiry #{c.enquiryId}</Link></dd></>}
        </dl>
      </section>
    );
  }
  return (
    <form className="panel" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <h2>Clinic details</h2>
      <div className="form-grid">
        <label className="f full">Clinic name<input required value={f.name} onChange={set("name")} /></label>
        <label className="f">Lead doctor<input value={f.doctor} onChange={set("doctor")} placeholder="Dr Jane Smith" /></label>
        <label className="f">Booking system<input value={f.practiceSystem} onChange={set("practiceSystem")} /></label>
        <label className="f full">Address<input value={f.address} onChange={set("address")} /></label>
        <label className="f">Clinic phone<input type="tel" value={f.clinicPhone} onChange={set("clinicPhone")} /></label>
        <label className="f">Clinic email<input type="email" value={f.clinicEmail} onChange={set("clinicEmail")} /></label>
        <label className="f">Contact name<input value={f.contactName} onChange={set("contactName")} /></label>
        <label className="f">Contact email<input type="email" value={f.contactEmail} onChange={set("contactEmail")} /></label>
        <label className="f">Contact phone<input type="tel" value={f.contactPhone} onChange={set("contactPhone")} /></label>
      </div>
      <p className="sub">Name, doctor and address are copied to Iris when you set the clinic up. After that, change them
        in the clinic's settings file on Iris.</p>
      <div className="row-actions">
        <button className="btn solid" disabled={busy}>Save</button>
        <button type="button" className="btn quiet" onClick={() => setEditing(false)}>Cancel</button>
      </div>
    </form>
  );
}
