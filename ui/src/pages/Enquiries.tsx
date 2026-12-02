import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type EnquiryStatus } from "../api";
import { Empty, Failed, Loading, PageTop, Status } from "../components/bits";
import { ENQUIRY, ago } from "../format";

const TABS: (EnquiryStatus | "open" | "all")[] = ["open", "new", "contacted", "demo_booked", "won", "lost", "all"];
const OPEN: EnquiryStatus[] = ["new", "contacted", "demo_booked"];

export function Enquiries() {
  const q = useQuery({ queryKey: ["enquiries"], queryFn: api.enquiries });
  const [params, setParams] = useSearchParams();
  const tab = (params.get("show") ?? "open") as (typeof TABS)[number];
  const [text, setText] = useState("");
  const all = q.data ?? [];
  const pick = (t: (typeof TABS)[number]) =>
    all.filter((e) => t === "all" || (t === "open" ? OPEN.includes(e.status) : e.status === t));
  const s = text.trim().toLowerCase();
  const rows = useMemo(() => pick(tab).filter((e) =>
    !s || [e.clinicName, e.name, e.email, e.clinicType ?? "", e.message ?? ""].join(" ").toLowerCase().includes(s)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [all, tab, s]);

  return (
    <>
      <PageTop title="Enquiries" meta="From the website's Book a demo form" />
      <div className="search">
        <input type="search" value={text} onChange={(e) => setText(e.target.value)}
               placeholder="Search clinic, name, email or message" aria-label="Search enquiries" />
      </div>
      <div className="filters" role="group" aria-label="Show">
        {TABS.map((t) => (
          <button key={t} aria-pressed={tab === t} onClick={() => setParams(t === "open" ? {} : { show: t }, { replace: true })}>
            {t === "open" ? "Open" : t === "all" ? "All" : ENQUIRY[t].label} ({pick(t).length})
          </button>
        ))}
      </div>
      {q.isLoading ? <Loading /> : q.error ? <Failed error={q.error} /> : rows.length ? (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">Clinic</th>
                <th scope="col">Person</th>
                <th scope="col" className="hide-sm">Type</th>
                <th scope="col">Status</th>
                <th scope="col">Received</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id}>
                  <td><Link className="who" to={`/enquiries/${e.id}`}>{e.clinicName}</Link>
                    {e.sites && e.sites !== "1" && <span className="sub">{e.sites} sites</span>}</td>
                  <td>{e.name}<span className="sub">{e.role ?? e.email}</span></td>
                  <td className="hide-sm">{e.clinicType ?? "–"}</td>
                  <td><Status {...ENQUIRY[e.status]} /></td>
                  <td className="nowrap">{ago(e.receivedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <Empty>{all.length ? "No enquiries match." : "No enquiries yet. When the website form is connected, they appear here."}</Empty>}
    </>
  );
}
