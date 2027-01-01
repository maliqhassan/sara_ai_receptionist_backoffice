import { useQuery } from "@tanstack/react-query";
import { api, type CustomerDetail } from "../api";
import { useAction } from "../components/bits";

// Test call: Iris's test-call agent for this clinic, started from here (no terminal). One clinic at a time.
export function TestCall({ c }: { c: CustomerDetail }) {
  const key = ["test-call", c.id];
  const q = useQuery({ queryKey: key, queryFn: () => api.testCall(c.id), enabled: !!c.platformClinicId,
                       refetchInterval: 5000 });
  const [start, busyStart] = useAction(() => api.startTestCall(c.id), {
    done: (r) => r.running ? "Iris is ready for a test call" : "Iris stopped straight away: see below", refresh: [key] });
  const [stop, busyStop] = useAction(() => api.stopTestCall(c.id), { done: "Test call agent stopped", refresh: [key] });
  if (!c.platformClinicId) return null;
  const s = q.data;
  const other = s?.running && !s.forThisClinic;

  return (
    <section className="panel">
      <h2>Test call<span className={`aside ${s?.forThisClinic ? "ok-text" : ""}`}>
        {s?.forThisClinic ? "Running for this clinic" : other ? `Running for ${s?.clinic}` : "Stopped"}</span></h2>
      <p className="sub" style={{ marginTop: 0 }}>Starts Iris for this clinic on the Iris computer, then you talk to her
        in the browser. {other && "Starting it here stops the one that's running for the other clinic."}</p>
      <div className="row-actions">
        {s?.forThisClinic ? (
          <>
            <a className="btn solid" href={s.url} target="_blank" rel="noreferrer">Open the test call</a>
            <button className="btn" disabled={busyStop} onClick={() => stop()}>Stop</button>
          </>
        ) : (
          <button className="btn solid" disabled={busyStart} onClick={() => start()}>
            {busyStart ? "Starting…" : "Start Iris for this clinic"}</button>
        )}
      </div>
      {s?.forThisClinic && <p className="sub">In the test call, press Connect and allow the microphone (Chrome or Edge).
        Iris takes a few seconds to load the first time.</p>}
      {s && !s.running && s.exitCode !== null && s.lastLines.length > 0 && (
        <details style={{ marginTop: 12 }} open>
          <summary className="sub">Iris stopped. Her last lines:</summary>
          <pre className="sub" style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{s.lastLines.join("\n")}</pre>
        </details>
      )}
    </section>
  );
}
