import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent, type ReactNode } from "react";
import type { HistoryItem } from "../api";
import { ago } from "../format";
import { useToast } from "./Toast";

export function PageTop({ title, meta, crumb }: { title: ReactNode; meta?: ReactNode; crumb?: ReactNode }) {
  return (
    <>
      {crumb && <p className="crumb">{crumb}</p>}
      <div className="top">
        <h1>{title}</h1>
        {meta && <div className="meta">{meta}</div>}
      </div>
    </>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;
export const Loading = () => <p className="loading" role="status">Loading…</p>;
export const Failed = ({ error }: { error: unknown }) => (
  <p className="error" role="alert">Couldn't load this: {(error as Error)?.message ?? "unknown error"}.</p>
);

export function Status({ label, colour }: { label: string; colour: string }) {
  return <span className="status" style={{ color: colour }}><i aria-hidden="true" />{label}</span>;
}

export function Progress({ done, total }: { done: number; total: number }) {
  return (
    <span className="nowrap" aria-label={`${done} of ${total} set-up steps done`}>
      <span className="bar"><i style={{ width: `${(done / total) * 100}%` }} /></span>
      <span className="sub" style={{ display: "inline" }}>{done}/{total}</span>
    </span>
  );
}

/**
 * Run a change against the API: shows a toast when it's done (or what went wrong), then refreshes the screens
 * that show that data. Returns [run, busy].
 */
export function useAction<A extends unknown[], R>(fn: (...args: A) => Promise<R>, opts: {
  done?: string | ((r: R) => string | null);
  refresh: unknown[][];
  onDone?: (r: R) => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const m = useMutation({
    mutationFn: (args: A) => fn(...args),
    onSuccess: (r) => {
      const text = typeof opts.done === "function" ? opts.done(r) : opts.done;
      if (text) toast({ text });
      opts.onDone?.(r);
    },
    onError: (e) => toast({ text: `Didn't work: ${(e as Error).message}` }),
    onSettled: () => opts.refresh.forEach((k) => qc.invalidateQueries({ queryKey: k })),
  });
  return [(...args: A) => m.mutate(args), m.isPending] as const;
}

export function History({ items, onNote, busy }: {
  items: HistoryItem[];
  onNote: (text: string) => void;
  busy?: boolean;
}) {
  const [text, setText] = useState("");
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    onNote(text);
    setText("");
  }
  return (
    <>
      <form className="note-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="note">Add a note</label>
        <textarea id="note" value={text} maxLength={2000} onChange={(e) => setText(e.target.value)}
                  placeholder="Add a note: a call, what they said, what's next" />
        <button className="btn" disabled={busy || !text.trim()}>Add note</button>
      </form>
      {items.length ? (
        <ol className="history" style={{ marginTop: 16 }}>
          {items.map((h, i) => (
            <li key={i} className={h.kind === "note" ? "is-note" : ""}>
              <div className="meta">{ago(h.at)}{h.by ? ` · ${h.by}` : ""}</div>
              <div className="note-text">{h.text}</div>
            </li>
          ))}
        </ol>
      ) : <p className="sub" style={{ marginTop: 12 }}>Nothing yet.</p>}
    </>
  );
}

/** A one-time password from the platform: shown once, never stored in the back office. */
export function Secret({ username, password, onClose }: { username: string; password: string; onClose: () => void }) {
  return (
    <div className="secret" role="status">
      Password for <b>{username}</b>: <code>{password}</code>
      <div className="sub" style={{ marginTop: 6 }}>
        Give it to them by phone, not email. It won't be shown again; they can't change it themselves yet,
        so reset it here if it's lost.
      </div>
      <button className="linkish" style={{ marginTop: 6 }} onClick={onClose}>I've noted it, hide it</button>
    </div>
  );
}
