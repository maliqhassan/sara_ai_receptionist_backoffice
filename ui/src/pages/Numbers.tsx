import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api, type NumberStatus } from "../api";
import { Empty, Failed, Loading, PageTop, Status, useAction } from "../components/bits";
import { NUMBER, day, plural } from "../format";

export function Numbers() {
  const q = useQuery({ queryKey: ["numbers"], queryFn: api.numbers });
  const refresh = [["numbers"], ["overview"]];
  const [f, setF] = useState({ number: "", provider: "", monthlyCost: "", notes: "" });
  const [add, busy] = useAction(api.addNumber, { done: (r) => `Added ${r.number}`, refresh,
                                                 onDone: () => setF({ number: "", provider: f.provider, monthlyCost: f.monthlyCost, notes: "" }) });
  const [setStatus] = useAction((id: number, status: NumberStatus) => api.updateNumber(id, { status }),
                                { done: "Number updated", refresh });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  function submit(e: FormEvent) {
    e.preventDefault();
    add(f);
  }
  const rows = q.data ?? [];
  const free = rows.filter((n) => n.status === "free").length;

  return (
    <>
      <PageTop title="Routing numbers" meta={q.data ? `${plural(free, "free number")} of ${rows.length}` : undefined} />
      <p className="section-note sub" style={{ maxWidth: "62ch", marginTop: -12 }}>
        UK numbers you've bought from your phone provider. Each clinic gets one, and forwards its own number to it.
        Assign them from a customer's page: Sara then routes calls on that number to the clinic.
      </p>
      <form className="panel" onSubmit={submit}>
        <h2>Add a number</h2>
        <div className="inline-form">
          <label className="f">Number<input required value={f.number} onChange={set("number")} placeholder="020 3916 5407" /></label>
          <label className="f">Provider <span>(optional)</span><input value={f.provider} onChange={set("provider")} /></label>
          <label className="f">Monthly cost <span>(optional)</span><input value={f.monthlyCost} onChange={set("monthlyCost")} placeholder="£1.50" /></label>
          <label className="f">Notes <span>(optional)</span><input value={f.notes} onChange={set("notes")} /></label>
          <button className="btn solid" disabled={busy}>Add</button>
        </div>
      </form>
      {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error} /> : rows.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Number</th><th scope="col">Status</th><th scope="col">Clinic</th>
                <th scope="col" className="hide-sm">Provider</th><th scope="col" className="hide-sm">Cost</th>
                <th scope="col" className="hide-sm">Added</th><th scope="col"><span className="sr-only">Change</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((n) => (
                <tr key={n.id}>
                  <td className="mono-num"><b>{n.display}</b>{n.notes && <span className="sub">{n.notes}</span>}</td>
                  <td><Status {...NUMBER[n.status]} /></td>
                  <td>{n.customerId ? <Link to={`/customers/${n.customerId}`}>{n.customerName}</Link> : <span className="sub">–</span>}</td>
                  <td className="hide-sm">{n.provider ?? "–"}</td>
                  <td className="hide-sm">{n.monthlyCost ?? "–"}</td>
                  <td className="hide-sm nowrap">{day(n.addedAt)}</td>
                  <td>{n.status !== "assigned" && (
                    <select className="select-status" aria-label={`Status of ${n.display}`} value={n.status}
                            onChange={(e) => setStatus(n.id, e.target.value as NumberStatus)}>
                      <option value="free">Free</option><option value="reserved">Reserved</option><option value="retired">Retired</option>
                    </select>)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>No numbers yet. Buy UK numbers from your phone provider and add them here.</Empty>}
    </>
  );
}
