import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, type CustomerStatus } from "../api";
import { Empty, Failed, Loading, PageTop, Progress, Status, useAction } from "../components/bits";
import { CUSTOMER, ukNumber } from "../format";

const TABS: (CustomerStatus | "all")[] = ["all", "onboarding", "testing", "live", "paused", "ended"];

export function Customers() {
  const q = useQuery({ queryKey: ["customers"], queryFn: api.customers });
  const [params, setParams] = useSearchParams();
  const tab = (params.get("status") ?? "all") as (typeof TABS)[number];
  const [adding, setAdding] = useState(false);
  const all = q.data ?? [];
  const pick = (t: (typeof TABS)[number]) => all.filter((c) => t === "all" ? c.status !== "ended" : c.status === t);
  const rows = pick(tab);

  return (
    <>
      <PageTop title="Customers" meta={<button className="btn" onClick={() => setAdding((a) => !a)}>Add a customer</button>} />
      {adding && <AddCustomer onClose={() => setAdding(false)} />}
      <div className="filters" role="group" aria-label="Show">
        {TABS.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setParams(t === "all" ? {} : { status: t }, { replace: true })}>
            {t === "all" ? "Current" : CUSTOMER[t].label} ({pick(t).length})
          </button>
        ))}
      </div>
      {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error} /> : rows.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Clinic</th>
                <th scope="col">Status</th>
                <th scope="col">Set-up</th>
                <th scope="col" className="hide-sm">Routing number</th>
                <th scope="col" className="num">Calls (7 days)</th>
                <th scope="col" className="hide-sm">Contact</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td><Link className="who" to={`/customers/${c.id}`}>{c.name}</Link>
                    {c.issues.map((i) => <span key={i} className="issue" style={{ display: "block" }}>{i}</span>)}</td>
                  <td><Status {...CUSTOMER[c.status]} /></td>
                  <td><Progress {...c.setup} /></td>
                  <td className="hide-sm mono-num">{c.routingNumber ? ukNumber(c.routingNumber) : <span className="sub">None</span>}</td>
                  <td className="num">{c.health?.calls7 ?? "–"}</td>
                  <td className="hide-sm">{c.contact.name ?? "–"}<span className="sub">{c.contact.email}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>{all.length ? "No customers here." : "No customers yet. Make one from a won enquiry, or add one here."}</Empty>}
    </>
  );
}

function AddCustomer({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const [f, setF] = useState({ name: "", contactName: "", contactEmail: "", contactPhone: "" });
  const [add, busy] = useAction(api.addCustomer, {
    done: "Customer added", refresh: [["customers"], ["overview"]], onDone: (r) => navigate(`/customers/${r.customerId}`) });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  function submit(e: FormEvent) {
    e.preventDefault();
    add(f);
  }
  return (
    <form className="panel" onSubmit={submit} style={{ maxWidth: 720 }}>
      <h2>Add a customer<span className="aside">for clinics that didn't come through the website</span></h2>
      <div className="form-grid">
        <label className="f full">Clinic name<input required value={f.name} onChange={set("name")} /></label>
        <label className="f">Contact name <span>(optional)</span><input value={f.contactName} onChange={set("contactName")} /></label>
        <label className="f">Contact email <span>(optional)</span><input type="email" value={f.contactEmail} onChange={set("contactEmail")} /></label>
        <label className="f">Contact phone <span>(optional)</span><input type="tel" value={f.contactPhone} onChange={set("contactPhone")} /></label>
      </div>
      <div className="row-actions">
        <button className="btn solid" disabled={busy}>Add customer</button>
        <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
