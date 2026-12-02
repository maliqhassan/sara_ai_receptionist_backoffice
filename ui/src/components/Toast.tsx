import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { IconClose } from "./icons";

/** Short confirmations at the bottom of the screen ("Marked done · Undo"). Read out by screen readers. */
interface Toast {
  id: number;
  text: ReactNode;
  action?: { label: string; run: () => void };
}

const Ctx = createContext<(t: Omit<Toast, "id">) => void>(() => undefined);
export const useToast = () => useContext(Ctx);

const SHOW_MS = 6000;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);
  const close = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const show = useCallback((t: Omit<Toast, "id">) => {
    const id = next.current++;
    setToasts((all) => [...all.slice(-2), { ...t, id }]);       // at most three on screen
  }, []);

  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => <ToastItem key={t.id} toast={t} onClose={() => close(t.id)} />)}
      </div>
    </Ctx.Provider>
  );
}

function ToastItem({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const timer = window.setTimeout(onClose, SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [paused, onClose]);
  return (
    <div className="toast" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
         onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <span>{toast.text}</span>
      {toast.action && (
        <button className="toast-action" onClick={() => { toast.action!.run(); onClose(); }}>
          {toast.action.label}
        </button>
      )}
      <button className="toast-close" onClick={onClose} aria-label="Dismiss"><IconClose size={14} /></button>
    </div>
  );
}
