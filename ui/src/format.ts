import type { CustomerStatus, EnquiryStatus, NumberStatus } from "./api";

// Status colours always come with the word (never colour alone).
export const ENQUIRY: Record<EnquiryStatus, { label: string; colour: string }> = {
  new: { label: "New", colour: "#0e6b62" },
  contacted: { label: "Contacted", colour: "#3b67b8" },
  demo_booked: { label: "Demo booked", colour: "#7b57b0" },
  won: { label: "Won", colour: "#2f7a4f" },
  lost: { label: "Lost", colour: "#6f7a87" },
};
export const CUSTOMER: Record<CustomerStatus, { label: string; colour: string }> = {
  onboarding: { label: "Onboarding", colour: "#9a6510" },
  testing: { label: "Testing", colour: "#7b57b0" },
  live: { label: "Live", colour: "#2f7a4f" },
  paused: { label: "Paused", colour: "#6f7a87" },
  ended: { label: "Ended", colour: "#4a5568" },
};
export const NUMBER: Record<NumberStatus, { label: string; colour: string }> = {
  free: { label: "Free", colour: "#2f7a4f" },
  assigned: { label: "Assigned", colour: "#3b67b8" },
  reserved: { label: "Reserved", colour: "#9a6510" },
  retired: { label: "Retired", colour: "#6f7a87" },
};

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const hm = (d: Date) => d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });

export function ago(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso);
  const now = new Date();
  const s = (now.getTime() - t.getTime()) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (sameDay(t, now)) return `today ${hm(t)}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (sameDay(t, y)) return `yesterday ${hm(t)}`;
  return `${t.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: t.getFullYear() === now.getFullYear() ? undefined : "numeric" })}, ${hm(t)}`;
}

export function day(iso: string | null | undefined) {
  if (!iso) return "–";
  return new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** Hours an enquiry has waited, in words. Over one working day (~24h) is late. */
export function waited(hours: number) {
  if (hours < 1) return "under an hour";
  if (hours < 24) return plural(Math.floor(hours), "hour");
  return plural(Math.floor(hours / 24), "day");
}

/** +442039165407 -> 020 3916 5407 */
export function ukNumber(n: string | null | undefined) {
  if (!n) return "";
  const d = n.startsWith("+44") ? `0${n.slice(3)}` : n.replace(/\D/g, "");
  if (d.length !== 11) return n;
  return d.startsWith("02") ? `${d.slice(0, 3)} ${d.slice(3, 7)} ${d.slice(7)}` : `${d.slice(0, 5)} ${d.slice(5)}`;
}

export const telHref = (p: string) => `tel:${p.replace(/[^\d+]/g, "")}`;
