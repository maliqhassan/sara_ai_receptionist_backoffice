// Types mirror the JSON from backoffice/*.py. Change the API -> change them here -> `npm run typecheck`.

export type EnquiryStatus = "new" | "contacted" | "demo_booked" | "won" | "lost";
export type CustomerStatus = "onboarding" | "testing" | "live" | "paused" | "ended";
export type NumberStatus = "free" | "assigned" | "reserved" | "retired";

export interface HistoryItem { at: string; by: string | null; kind: string; text: string }
export interface Option<K extends string = string> { key: K; label: string }

export interface Enquiry {
  id: number; receivedAt: string; name: string; role: string | null; clinicName: string; email: string;
  phone: string | null; clinicType: string | null; sites: string | null; practiceSystem: string | null;
  message: string | null; page: string | null; status: EnquiryStatus; customerId: number | null; updatedAt: string;
}
export interface EnquiryDetail extends Enquiry { history: HistoryItem[]; statuses: Option<EnquiryStatus>[] }

export interface Health {
  calls7: number | null; booked7: number | null; messagesWaiting: number | null; avgReply: number | null;
  lastCall: string | null; totalCalls: number | null; unanswered7: number | null;
}
export interface Customer {
  id: number; name: string; status: CustomerStatus; createdAt: string; goLive: string | null;
  platformClinicId: string | null; contact: { name: string | null; email: string | null; phone: string | null };
  routingNumber: string | null; setup: { done: number; total: number }; health: Health | null; issues: string[];
}
export interface ChecklistItem { key: string; label: string; auto: boolean; done: boolean; detail: string }
export interface CustomerDetail extends Customer {
  details: { doctor: string | null; address: string | null; clinicPhone: string | null; clinicEmail: string | null;
             clinicType: string | null; practiceSystem: string | null };
  enquiryId: number | null;
  checklist: ChecklistItem[];
  history: HistoryItem[];
  statuses: Option<CustomerStatus>[];
  phoneSetups: Option[];
  platform: {
    connected: boolean; error: string | null; url: string | null;
    clinic: null | {
      extension: string | null; backend: string;
      settings: { phoneSetup: string | null; clinicPhone: string | null; transferNumber: string | null;
                  routingNumber: string | null };
      logins: string[]; settingErrors: string[]; warnings: string[]; file: string;
    };
  };
  bookingTest: { at: string; ok: boolean; message: string } | null;
}

export interface PhoneNumber {
  id: number; number: string; display: string; provider: string | null; monthlyCost: string | null;
  status: NumberStatus; customerId: number | null; customerName: string | null; assignedAt: string | null;
  notes: string | null; addedAt: string;
}

export interface Overview {
  today: string;
  enquiries: Record<EnquiryStatus, number>;
  newEnquiries: { id: number; clinicName: string; name: string; clinicType: string | null; sites: string | null;
                  receivedAt: string; hours: number }[];
  customers: Record<CustomerStatus, number>;
  attention: Customer[];
  setting_up: Customer[];
  live: Customer[];
  liveCalls7: number;
  liveBooked7: number;
  freeNumbers: number;
  platform: { configured: boolean; reachable: boolean };
}

export interface Settings {
  platform: { connected: boolean; url: string | null; message: string };
  website: { enquiryUrl: string; allowedOrigins: string[] };
  team: string[];
  me: string;
}

export type TestCall = { running: boolean; clinic: string | null; forThisClinic: boolean; url: string;
                         exitCode: number | null; lastLines: string[] };
export type WebsiteDraft = { url: string; draft: Record<string, unknown>; imported: string[]; pages: string[]; notes: string[] };
export type PracticeField = { key: string; label: string; secret: boolean; help: string };
export type PracticeSystems = {
  systems: { key: string; name: string; for: string; fields: PracticeField[]; confirmEachBooking: boolean }[];
  planned: { key: string; name: string }[]; notListed: string;
};
export type PracticeStatus = {
  status: "none" | "saved" | "connected" | "choose"; system?: string; name?: string; key?: string;
  connectedAt?: string | null; connectedBy?: string | null; inUse: string; inUseName: string; proof?: string;
  unmatched?: string[]; choose?: Record<string, { id: string; name: string }[]>;
};

export interface CostFigures {
  calls: number; callsCosted: number; aiUsd: number; speechUsd: number; totalUsd: number; perCallUsd: number;
  aiRequests: number; inputTokens: number; outputTokens: number; cachedTokens: number;
  remembered: number; written: number; speechMinutes: number; models: Record<string, number>;
}
export interface ClinicCosts extends CostFigures {
  id: string; name: string; customerId: number | null; customerName: string | null; error?: string;
}
export interface Costs { days: number; clinics: ClinicCosts[]; totals: CostFigures; note: string }
export interface Me { name: string; twoStep: boolean; twoStepNeeded: boolean; backupLeft?: number }
export type LoginResult = Me | { needsCode: true; ticket: string };
export interface TwoStepStatus { on: boolean; required: boolean; backupLeft: number; since: number | null }

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: "same-origin",
    ...init,
    headers: { "Content-Type": "application/json", "X-Backoffice": "1", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    let detail = res.statusText;
    try { detail = (await res.json()).detail ?? detail; } catch { /* not JSON */ }
    throw new ApiError(res.status, typeof detail === "string" ? detail : "Check the details and try again");
  }
  return res.json() as Promise<T>;
}

const send = <T,>(method: string, path: string, body?: unknown) =>
  request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

export const api = {
  me: () => request<Me>("/me"),
  login: (username: string, password: string) => send<LoginResult>("POST", "/login", { username, password }),
  loginCode: (ticket: string, code: string) => send<Me>("POST", "/login/code", { ticket, code }),
  twoStep: () => request<TwoStepStatus>("/two-step"),
  twoStepStart: (password: string) => send<{ key: string; uri: string; qr: string | null }>("POST", "/two-step/start", { password }),
  twoStepConfirm: (code: string) => send<{ ok: true; backupCodes: string[] }>("POST", "/two-step/confirm", { code }),
  twoStepBackup: (password: string, code: string) =>
    send<{ ok: true; backupCodes: string[] }>("POST", "/two-step/backup-codes", { password, code }),
  logout: () => send("POST", "/logout"),
  overview: () => request<Overview>("/overview"),
  costs: (days: number) => request<Costs>(`/costs?days=${days}`),

  enquiries: () => request<Enquiry[]>("/enquiries"),
  enquiry: (id: string) => request<EnquiryDetail>(`/enquiries/${id}`),
  setEnquiryStatus: (id: number, status: EnquiryStatus) => send<EnquiryDetail>("PATCH", `/enquiries/${id}`, { status }),
  enquiryNote: (id: number, text: string) => send("POST", `/enquiries/${id}/notes`, { text }),
  convert: (id: number) => send<{ customerId: number }>("POST", `/enquiries/${id}/convert`),

  customers: () => request<Customer[]>("/customers"),
  customer: (id: string) => request<CustomerDetail>(`/customers/${id}`),
  addCustomer: (body: { name: string; doctor?: string; address?: string; clinicPhone?: string; clinicEmail?: string;
                         contactName?: string; contactEmail?: string; contactPhone?: string }) =>
    send<{ customerId: number; onIris: boolean; irisProblem?: string }>("POST", "/customers", body),
  updateCustomer: (id: number, body: Record<string, string | null>) => send<CustomerDetail>("PATCH", `/customers/${id}`, body),
  customerNote: (id: number, text: string) => send("POST", `/customers/${id}/notes`, { text }),
  tick: (id: number, item: string, done: boolean) => send("POST", `/customers/${id}/checklist`, { item, done }),
  createOnSara: (id: number) => send<CustomerDetail>("POST", `/customers/${id}/platform/create`),
  phoneSettings: (id: number, body: { phoneSetup?: string | null; transferNumber?: string | null }) =>
    send<CustomerDetail>("PATCH", `/customers/${id}/platform/phone`, body),
  clinicSetup: (id: number) => request<{ profile: Record<string, unknown> }>(`/customers/${id}/platform/setup`),
  importWebsite: (id: number, url: string) => send<WebsiteDraft>("POST", `/customers/${id}/platform/import-website`, { url }),
  saveSetup: (id: number, changes: Record<string, unknown>) =>
    send<{ profile: Record<string, unknown> }>("PUT", `/customers/${id}/platform/setup`, { changes }),
  practiceSystems: () => request<PracticeSystems>("/practice-systems"),
  practiceSystem: (id: number) => request<PracticeStatus>(`/customers/${id}/platform/practice-system`),
  connectPracticeSystem: (id: number, system: string, fields: Record<string, string>, choice: Record<string, string>) =>
    send<PracticeStatus>("POST", `/customers/${id}/platform/practice-system`, { system, fields, choice }),
  disconnectPracticeSystem: (id: number) => send<PracticeStatus>("DELETE", `/customers/${id}/platform/practice-system`),
  testCall: (id: number) => request<TestCall>(`/customers/${id}/platform/test-call`),
  startTestCall: (id: number) => send<TestCall>("POST", `/customers/${id}/platform/test-call/start`),
  stopTestCall: (id: number) => send<TestCall>("POST", `/customers/${id}/platform/test-call/stop`),
  testBooking: (id: number) => send<{ ok: boolean; message: string }>("POST", `/customers/${id}/platform/test-booking`),
  addLogin: (id: number, username: string) => send<{ username: string; password: string }>("POST", `/customers/${id}/logins`, { username }),
  resetLogin: (id: number, username: string) =>
    send<{ username: string; password: string }>("POST", `/customers/${id}/logins/${encodeURIComponent(username)}/reset`),
  removeLogin: (id: number, username: string) => send("DELETE", `/customers/${id}/logins/${encodeURIComponent(username)}`),
  assignNumber: (id: number, numberId: number) => send("POST", `/customers/${id}/number`, { numberId }),
  releaseNumber: (id: number) => send("DELETE", `/customers/${id}/number`),

  numbers: () => request<PhoneNumber[]>("/numbers"),
  addNumber: (body: { number: string; provider?: string; monthlyCost?: string; notes?: string }) =>
    send<{ number: string }>("POST", "/numbers", body),
  updateNumber: (id: number, body: { status?: NumberStatus; provider?: string; monthlyCost?: string; notes?: string }) =>
    send("PATCH", `/numbers/${id}`, body),

  settings: () => request<Settings>("/settings"),
};
