import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api, type CostFigures } from "../api";
import { Empty, Failed, Loading, PageTop } from "../components/bits";
import { plural } from "../format";

const PERIODS = [7, 30, 90];

/** Dollars: small amounts keep enough digits to be useful ($0.0042), bigger ones two ($12.40). */
const usd = (n: number) => `$${n >= 1 ? n.toFixed(2) : n >= 0.01 ? n.toFixed(3) : n.toFixed(4)}`;
const num = (n: number) => n.toLocaleString("en-GB");

/** Questions Claude didn't have to answer: remembered answers and the clinic's own written answers. */
function saved(c: CostFigures) {
  const free = c.remembered + c.written;
  const all = free + c.aiRequests;
  return all ? `${Math.round((free / all) * 100)}%` : "–";
}

export function Costs() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["costs", days], queryFn: () => api.costs(days) });
  const t = q.data?.totals;

  return (
    <>
      <PageTop title="Costs" meta={t ? `${plural(t.calls, "call")} in the last ${days} days` : undefined} />
      <p className="section-note sub" style={{ maxWidth: "66ch", marginTop: -12 }}>
        What Iris's calls cost you, per clinic: the AI (Claude) and the speech recognition (Deepgram). Only the
        back office team sees this page; clinics never do.
      </p>
      <div className="inline-form" role="group" aria-label="Period">
        {PERIODS.map((d) => (
          <button key={d} type="button" className={`btn${d === days ? " solid" : ""}`} aria-pressed={d === days}
                  onClick={() => setDays(d)}>Last {d} days</button>
        ))}
      </div>
      {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error} /> : t && q.data && (
        <>
          <div className="panel">
            <h2>All clinics</h2>
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Total</th><th scope="col">Per call</th><th scope="col">AI</th>
                    <th scope="col">Speech</th><th scope="col" className="hide-sm">Answered without AI</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className="mono-num"><b>{usd(t.totalUsd)}</b></td>
                    <td className="mono-num">{t.callsCosted ? usd(t.perCallUsd) : "–"}</td>
                    <td className="mono-num">{usd(t.aiUsd)}</td>
                    <td className="mono-num">{usd(t.speechUsd)}<span className="sub">{num(t.speechMinutes)} min</span></td>
                    <td className="mono-num hide-sm">{saved(t)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          {q.data.clinics.length ? (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    <th scope="col">Clinic</th><th scope="col">Calls</th><th scope="col">Total</th>
                    <th scope="col">Per call</th><th scope="col" className="hide-sm">AI</th>
                    <th scope="col" className="hide-sm">Speech</th>
                    <th scope="col" className="hide-sm">AI tokens in / out</th>
                    <th scope="col" className="hide-sm">Without AI</th>
                  </tr>
                </thead>
                <tbody>
                  {q.data.clinics.map((c) => (
                    <tr key={c.id}>
                      <td>
                        {c.customerId ? <Link to={`/customers/${c.customerId}`}><b>{c.customerName ?? c.name}</b></Link>
                                      : <b>{c.name}</b>}
                        {c.error && <span className="sub">Couldn't read this clinic's calls</span>}
                        {!c.error && c.calls > c.callsCosted &&
                          <span className="sub">{plural(c.calls - c.callsCosted, "call")} from before costs were kept</span>}
                      </td>
                      <td className="mono-num">{num(c.calls)}</td>
                      <td className="mono-num"><b>{usd(c.totalUsd)}</b></td>
                      <td className="mono-num">{c.callsCosted ? usd(c.perCallUsd) : "–"}</td>
                      <td className="mono-num hide-sm">{usd(c.aiUsd)}</td>
                      <td className="mono-num hide-sm">{usd(c.speechUsd)}</td>
                      <td className="mono-num hide-sm">{num(c.inputTokens + c.cachedTokens)} / {num(c.outputTokens)}</td>
                      <td className="mono-num hide-sm">{saved(c)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty>No clinics on the platform yet.</Empty>}
          <p className="section-note sub" style={{ maxWidth: "66ch" }}>{q.data.note}</p>
        </>
      )}
    </>
  );
}
