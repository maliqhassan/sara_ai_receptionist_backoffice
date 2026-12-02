import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api, type EnquiryStatus } from "../api";
import { Failed, History, Loading, PageTop, Status, useAction } from "../components/bits";
import { IconBack } from "../components/icons";
import { ENQUIRY, ago, telHref } from "../format";

export function EnquiryPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["enquiry", id], queryFn: () => api.enquiry(id) });
  const refresh = [["enquiry", id], ["enquiries"], ["overview"]];
  const [setStatus, busyStatus] = useAction(api.setEnquiryStatus, {
    done: (r) => `Marked ${ENQUIRY[r.status].label.toLowerCase()}`, refresh });
  const [note, busyNote] = useAction(api.enquiryNote, { done: "Note added", refresh });
  const [convert, busyConvert] = useAction(api.convert, {
    done: "Customer created", refresh: [...refresh, ["customers"]],
    onDone: (r) => navigate(`/customers/${r.customerId}`) });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <Failed error={q.error} />;
  const e = q.data;
  const next: Partial<Record<EnquiryStatus, EnquiryStatus[]>> = {
    new: ["contacted", "demo_booked", "lost"], contacted: ["demo_booked", "lost"], demo_booked: ["lost"],
    lost: ["contacted"],
  };

  return (
    <>
      <PageTop crumb={<Link to="/enquiries"><IconBack size={14} /> Enquiries</Link>}
               title={e.clinicName} meta={<Status {...ENQUIRY[e.status]} />} />
      <div className="detail">
        <div>
          <section className="panel">
            <h2>What they told us<span className="aside">received {ago(e.receivedAt)}</span></h2>
            <dl className="kv">
              <dt>Name</dt><dd>{e.name}{e.role ? `, ${e.role}` : ""}</dd>
              <dt>Email</dt><dd><a href={`mailto:${e.email}`}>{e.email}</a></dd>
              <dt>Phone</dt><dd>{e.phone ? <a href={telHref(e.phone)}>{e.phone}</a> : "–"}</dd>
              <dt>Type of clinic</dt><dd>{e.clinicType ?? "–"}</dd>
              <dt>Sites</dt><dd>{e.sites ?? "–"}</dd>
              <dt>Booking system</dt><dd>{e.practiceSystem ?? "Not given"}</dd>
              <dt>Message</dt><dd style={{ whiteSpace: "pre-wrap" }}>{e.message ?? "–"}</dd>
            </dl>
          </section>
          <section className="panel">
            <h2>Notes and history</h2>
            <History items={e.history} onNote={(t) => note(e.id, t)} busy={busyNote} />
          </section>
        </div>
        <div>
          <section className="panel">
            <h2>Next step</h2>
            {e.customerId ? (
              <p>This enquiry became a customer. <Link to={`/customers/${e.customerId}`}>Open the customer</Link></p>
            ) : (
              <>
                <p className="sub" style={{ marginTop: 0 }}>Reply within one working day, as the website promises.</p>
                <div className="row-actions">
                  {(next[e.status] ?? []).map((s) => (
                    <button key={s} className={`btn${s === "lost" ? " quiet" : ""}`} disabled={busyStatus}
                            onClick={() => setStatus(e.id, s)}>
                      {s === "lost" ? "Mark lost" : s === "contacted" ? (e.status === "lost" ? "Reopen" : "Mark contacted") : "Demo booked"}
                    </button>
                  ))}
                </div>
                {e.status !== "lost" && (
                  <div className="row-actions" style={{ borderTop: "1px solid var(--rule2)", paddingTop: 14 }}>
                    <button className="btn solid" disabled={busyConvert} onClick={() => convert(e.id)}>They're signing up: make a customer</button>
                  </div>
                )}
              </>
            )}
          </section>
          <p className="sub">Enquiries that don't become customers are deleted automatically 24 months after the last
            activity, as the website's privacy notice says.</p>
        </div>
      </div>
    </>
  );
}
