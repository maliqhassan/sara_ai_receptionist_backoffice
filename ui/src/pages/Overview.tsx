import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { api, type Customer, type CustomerStatus, type EnquiryStatus } from "../api";
import { Empty, Failed, Loading, PageTop, Progress, Status } from "../components/bits";
import { CUSTOMER, ENQUIRY, plural, waited } from "../format";

/** The morning view: who to reply to, which clinics need you, how the live ones are doing. */
export function Overview() {
  const q = useQuery({ queryKey: ["overview"], queryFn: api.overview });
  if (q.isLoading) return <Loading />;
  if (q.error || !q.data) return <Failed error={q.error} />;
  const d = q.data;
  const openEnq = d.enquiries.new + d.enquiries.contacted + d.enquiries.demo_booked;
  const late = d.newEnquiries.filter((e) => e.hours >= 24).length;

  return (
    <>
      <PageTop title="Overview" meta={new Date(d.today).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })} />
      {!d.platform.configured && (
        <p className="callout warn">The Iris platform isn't connected yet, so clinics can't be set up from here.
          See <Link to="/settings">Settings</Link>.</p>
      )}
      {d.platform.configured && !d.platform.reachable && (
        <p className="callout warn">The Iris platform isn't answering. Clinic figures below may be missing.</p>
      )}
      <p className="lede">
        {d.newEnquiries.length
          ? <><b>{plural(d.newEnquiries.length, "new enquiry", "new enquiries")}</b> to reply to
              {late ? <>, {late} waiting over a day</> : ""}. </>
          : <span className="quiet">No new enquiries waiting. </span>}
        {d.live.length
          ? <>{plural(d.live.length, "clinic is", "clinics are")} live and Iris answered <b>{plural(d.liveCalls7, "call")}</b> for them this week, booking {d.liveBooked7}.</>
          : <span className="quiet">No clinics live yet.</span>}
      </p>

      <div className="cards">
        <Link to="/enquiries"><b>{openEnq}</b><span>Open enquiries</span></Link>
        <Link to="/customers?status=onboarding"><b>{d.customers.onboarding + d.customers.testing}</b><span>Clinics setting up</span></Link>
        <Link to="/customers?status=live"><b>{d.customers.live}</b><span>Live clinics</span></Link>
        <Link to="/numbers"><b>{d.freeNumbers}</b><span>Free routing numbers</span></Link>
      </div>
      <Pipeline counts={d.enquiries} />

      <div className="cols">
        <section>
          <h2>Reply to these<span className="aside"><Link to="/enquiries">All enquiries</Link></span></h2>
          {d.newEnquiries.length ? (
            <ul className="list">
              {d.newEnquiries.map((e) => (
                <li key={e.id} className="msg">
                  <div>
                    <div className="who"><Link to={`/enquiries/${e.id}`}>{e.clinicName}</Link></div>
                    <div className="said">{e.name}{e.clinicType ? `, ${e.clinicType}` : ""}{e.sites && e.sites !== "1" ? `, ${e.sites} sites` : ""}</div>
                  </div>
                  <span className={`age${e.hours >= 24 ? " late" : ""}`}>waiting {waited(e.hours)}</span>
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing to reply to. New enquiries from the website appear here.</Empty>}
        </section>
        <section>
          <h2>Needs you</h2>
          {d.attention.length ? (
            <ul className="list">
              {d.attention.map((c) => (
                <li key={c.id} className="msg">
                  <div>
                    <div className="who"><Link to={`/customers/${c.id}`}>{c.name}</Link></div>
                    {c.issues.map((i) => <div key={i} className="issue">{i}</div>)}
                  </div>
                  <Status {...CUSTOMER[c.status]} />
                </li>
              ))}
            </ul>
          ) : <Empty>Nothing needs you right now.</Empty>}
        </section>
      </div>

      <h2>Setting up<span className="aside">clinics in onboarding or testing</span></h2>
      <ClinicTable rows={d.setting_up} empty="No clinics being set up." />
      <h2>Live clinics<span className="aside">this week, from the Iris platform</span></h2>
      <ClinicTable rows={d.live} empty="No live clinics yet." live />
    </>
  );
}

function Pipeline({ counts }: { counts: Record<EnquiryStatus, number> }) {
  const order: EnquiryStatus[] = ["new", "contacted", "demo_booked", "won", "lost"];
  const total = order.reduce((a, k) => a + counts[k], 0);
  if (!total) return null;
  return (
    <div style={{ margin: "18px 0 8px" }}>
      <div className="pipeline" role="img" aria-label={order.map((k) => `${ENQUIRY[k].label}: ${counts[k]}`).join(", ")}>
        {order.map((k) => counts[k] ? <i key={k} style={{ flex: counts[k], background: ENQUIRY[k].colour }} /> : null)}
      </div>
      <div className="legend" style={{ marginTop: 0 }}>
        {order.map((k) => (
          <span key={k}><i className="dot" style={{ background: ENQUIRY[k].colour }} />{ENQUIRY[k].label} {counts[k]}</span>
        ))}
      </div>
    </div>
  );
}

export function ClinicTable({ rows, empty, live }: { rows: Customer[]; empty: string; live?: boolean }) {
  if (!rows.length) return <Empty>{empty}</Empty>;
  return (
    <div className="scroll">
      <table>
        <thead>
          <tr>
            <th scope="col">Clinic</th>
            <th scope="col">Status</th>
            <th scope="col">Set-up</th>
            <th scope="col" className="num">Calls (7 days)</th>
            <th scope="col" className="num hide-sm">Booked</th>
            <th scope="col" className="num hide-sm">Messages waiting</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((c) => (
            <tr key={c.id}>
              <td><Link className="who" to={`/customers/${c.id}`}>{c.name}</Link>
                {c.issues.length > 0 && <span className="issue" style={{ display: "block" }}>{c.issues[0]}</span>}</td>
              <td><Status {...CUSTOMER[c.status as CustomerStatus]} /></td>
              <td><Progress {...c.setup} /></td>
              <td className="num">{c.health?.calls7 ?? "–"}</td>
              <td className="num hide-sm">{c.health?.booked7 ?? "–"}</td>
              <td className="num hide-sm">{c.health?.messagesWaiting ?? "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {live && <p className="sub" style={{ marginTop: 8 }}>Counts only: calls and messages stay on the Iris platform.</p>}
    </div>
  );
}
