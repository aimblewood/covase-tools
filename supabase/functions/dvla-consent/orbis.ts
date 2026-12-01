// Shared code for the DVLA licence-check Edge Functions (dvla-check, dvla-consent).
// Orbis partner API v0.3 (Alan, 25 Nov 2026). The signing secret lives ONLY in the
// Supabase Edge Function secret ORBIS_SIGNING_SECRET — never in the browser or repo.
// Never log licence numbers, the secret or DVLA results. The full dvla_data is stored (Simon, 1 Dec 2026) but never returned to drivers or clients.
import { createClient } from "npm:@supabase/supabase-js@2";

export const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
}
export function svc() {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
}
const BASE = Deno.env.get("ORBIS_BASE_URL") || "https://app.orbisio.co.uk";
const PARTNER = Deno.env.get("ORBIS_PARTNER_ID") || "orbis-son";
// Key ID: not in spec v0.3, but Orbis rejects the signature without it (tested 1 Dec 2026: 401 without, accepted with).
const KEY_ID = Deno.env.get("ORBIS_KEY_ID") || "pk_f6c22eddbdb1e663";

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Serialise once, sign that exact string, send that exact string (spec §3).
export async function orbisCall(method: "GET" | "POST", path: string, body?: unknown): Promise<{ status: number; data: any }> {
  const secret = (Deno.env.get("ORBIS_SIGNING_SECRET") || "").trim();
  if (!secret) return { status: 0, data: { error: "no_secret", message: "The Orbis signing secret has not been added to Supabase yet." } };
  const raw = body === undefined ? "" : JSON.stringify(body);
  const ts = Math.floor(Date.now() / 1000).toString();
  const sig = await hmacHex(secret, `${ts}.${raw}`);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 30000);
  try {
    const r = await fetch(`${BASE}${path}`, {
      method,
      headers: { "Content-Type": "application/json", "X-Orbis-Partner": PARTNER, "X-Orbis-Key-Id": KEY_ID, "X-Orbis-Timestamp": ts, "X-Orbis-Signature": `sha256=${sig}` },
      body: body === undefined ? undefined : raw,
      signal: ctl.signal,
    });
    let data: any = null;
    try { data = await r.json(); } catch { data = {}; }
    return { status: r.status, data };
  } catch (_e) {
    return { status: 0, data: { error: "timeout", message: "No answer from Orbis." } };
  } finally { clearTimeout(t); }
}

export async function getPolicy(sb: any, c: any): Promise<any> {
  const { data } = await sb.from("covase_config").select("value").eq("key", "onboarding_policies").maybeSingle();
  const ps: any[] = Array.isArray(data?.value) ? data.value : [];
  return ps.find((p) => p.key === c.policy_key) || ps.find((p) => p.account_id && p.account_id === c.account_id) || null;
}

const norm = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z]/g, "");
const fmtUK = (iso: string) => iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "";
function addMonths(d: Date, m: number): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + m, d.getUTCDate()));
  return x.toISOString().slice(0, 10);
}

export type CheckInput = {
  caseRow: any; person: "driver" | "nominee";
  firstNames: string; lastName: string; email?: string | null; dob?: string | null;
  licence?: string | null; consentGiven: boolean;
  method: "web_form" | "in_person" | "phone" | "paper"; wordingVersion: string;
  consentRef?: string | null; ip?: string | null; requestedBy: string;
};

// Runs one check end to end: row first (request_uid), call Orbis with retries, store, tick the case.
// Returns a plain outcome; never DVLA detail.
export async function runCheck(sb: any, x: CheckInput): Promise<{ ok: boolean; outcome?: string; code?: string; message: string; row_id?: number }> {
  const pol = await getPolicy(sb, x.caseRow);
  const org = Number(pol?.orbis_organisation_id || 0);
  if (!org) return { ok: false, code: "no_org", message: "No Orbis organisation number is set for this client yet." };
  const licence = x.consentGiven ? String(x.licence || "").replace(/\s+/g, "").toUpperCase() : null;
  if (x.consentGiven && licence!.length !== 16) return { ok: false, code: "licence_format", message: "A GB driving licence number has 16 characters. Please check it." };
  const consentAt = new Date().toISOString();
  const ins = await sb.from("covase_licence_checks").insert({
    case_id: x.caseRow.id, person: x.person, first_names: x.firstNames, last_name: x.lastName, email: x.email || null,
    date_of_birth: x.dob || null, licence_number: licence, organisation_id: org,
    consent_given: x.consentGiven, consent_at: consentAt, consent_method: x.method, consent_wording_version: x.wordingVersion,
    consent_reference: x.consentRef || null, consent_ip: x.ip || null, requested_by: x.requestedBy,
  }).select("id, request_uid").single();
  if (ins.error) return { ok: false, code: "store", message: "Couldn't record the check: " + ins.error.message };
  const row = ins.data;
  const body: any = {
    request_uid: row.request_uid, organisation_id: org,
    driver: { first_names: x.firstNames.slice(0, 100), last_name: x.lastName.slice(0, 100), reference: (x.caseRow.case_ref || x.caseRow.id) + (x.person === "nominee" ? "-N" + row.id : "") },
    consent: { given: x.consentGiven, given_at: consentAt, method: x.method, wording_version: x.wordingVersion.slice(0, 50) },
  };
  if (x.dob) body.driver.date_of_birth = x.dob;
  if (x.email) body.driver.email = x.email;
  if (x.consentRef) body.consent.reference = x.consentRef;
  if (x.consentGiven) body.licence_number = licence;
  return await sendAndStore(sb, row.id, body, x, pol);
}

export async function sendAndStore(sb: any, rowId: number, body: any, x: CheckInput | null, pol: any) {
  const waits = [0, 5000, 30000];
  let res = { status: 0, data: {} as any };
  for (const w of waits) {
    if (w) await new Promise((r) => setTimeout(r, w));
    res = await orbisCall("POST", "/api/partner/dvla/licence-checks", body);
    const e = res.data?.error;
    const retry = res.status === 0 && e !== "no_secret" || (res.status === 409 && e === "in_progress") || res.status === 502 || res.status === 503;
    if (!retry) break;
  }
  return await store(sb, rowId, res, x, pol);
}

export async function store(sb: any, rowId: number, res: { status: number; data: any }, x: CheckInput | null, pol: any) {
  const d = res.data || {};
  const upd: any = { http_status: res.status || null, updated_at: new Date().toISOString() };
  const { data: row } = await sb.from("covase_licence_checks").select("*").eq("id", rowId).single();
  let outcome: string | undefined, message = "", stepPatch: any = null;
  if (res.status === 200 && d.status === "checked") {
    const s = d.summary || {};
    const points = Number(s.penalty_points?.total || 0);
    const notes: string[] = [];
    const lic = s.licence || {};
    if (lic.status !== "Valid") notes.push("licence status " + (lic.status || "unknown"));
    if (lic.type !== "Full") notes.push("licence type " + (lic.type || "unknown"));
    if (!lic.can_drive_cars) notes.push("no full car (B) entitlement");
    const dv = d.dvla_data?.driver || {};
    let match: boolean | null = null; let matchNote = "";
    if (dv.lastName || dv.firstNames || dv.dateOfBirth) {
      const nameOk = norm(dv.lastName) === norm(row.last_name) && norm(dv.firstNames).startsWith(norm(String(row.first_names).split(/\s+/)[0]));
      const dobOk = !row.date_of_birth || !dv.dateOfBirth || String(dv.dateOfBirth).slice(0, 10) === row.date_of_birth;
      match = nameOk && dobOk;
      if (!nameOk) matchNote = "Name on the DVLA record doesn't match the name given";
      if (!dobOk) matchNote = (matchNote ? matchNote + "; " : "") + "date of birth doesn't match";
      if (match === false) notes.push(matchNote.toLowerCase());
    }
    const bands: any[] = Array.isArray(pol?.recheck_bands) ? pol.recheck_bands : [{ max_points: 4, months: 12 }, { max_points: 8, months: 6 }, { max_points: null, months: 3 }];
    const band = bands.find((b) => b.max_points == null || points <= Number(b.max_points)) || { months: 12 };
    const checkedAt = d.checked_at || new Date().toISOString();
    outcome = notes.length ? "attention" : "passed";
    Object.assign(upd, {
      status: "checked", check_id: d.check_id ?? null, checked_at: checkedAt,
      unit_price_pence: d.charge?.unit_price_pence ?? null, recharge_pence: Number(pol?.licence_check_recharge_pence ?? 1000),
      summary: s, dvla_data: d.dvla_data ?? null, name_dob_match: match, match_note: matchNote || null, penalty_points: points,
      outcome, outcome_note: notes.join("; ") || null, next_check_due: addMonths(new Date(checkedAt), Number(band.months) || 12),
      error: null, error_message: null,
    });
    stepPatch = outcome === "passed"
      ? { status: "done", result: `DVLA check passed · ${points} point${points === 1 ? "" : "s"} · next check by ${fmtUK(upd.next_check_due)}`, error: null, done_at: upd.updated_at, done_by: "DVLA check" }
      : { status: "failed", error: "DVLA check needs your attention: " + notes.join("; ") };
    message = outcome === "passed" ? "Thank you. Your licence check is complete." : "Thank you. We've received your licence check and Covase will be in touch if anything else is needed.";
  } else if (res.status === 200 && d.status === "not_checked") {
    outcome = "refused";
    Object.assign(upd, { status: "not_checked", outcome: "refused", outcome_note: "Did not agree to the check", check_id: null });
    stepPatch = { status: "failed", error: "Driver did not agree to the DVLA check" };
    message = "We've recorded that you don't agree to the check. Covase will be in touch, as a check is needed before you drive on company business.";
  } else {
    const code = d.error || (res.status ? "http_" + res.status : "timeout");
    const pending = ["timeout", "in_progress", "dvla_unavailable", "paused", "not_recorded", "throttled"].includes(code);
    Object.assign(upd, { status: pending ? "pending" : "error", error: code, error_message: String(d.message || "").slice(0, 300) });
    message = code === "licence_not_found" ? "The DVLA has no licence with that number. Please check it and try again."
      : code === "licence_format" ? "A GB driving licence number has 16 characters. Please check it and try again."
      : pending ? "The DVLA check is taking longer than usual. There's nothing more you need to do; we'll finish it shortly."
      : "We couldn't complete the check just now. Covase has been told and will be in touch.";
    if (!pending && row.person === "driver") stepPatch = { error: "DVLA check problem: " + code + (d.message ? " – " + String(d.message).slice(0, 120) : "") };
  }
  await sb.from("covase_licence_checks").update(upd).eq("id", rowId);
  if (stepPatch && row.case_id && row.person === "driver") {
    await sb.from("covase_onboarding_steps").update({ ...stepPatch, updated_at: upd.updated_at }).eq("case_id", row.case_id).eq("step_key", "licence");
  }
  const ok = upd.status === "checked" || upd.status === "not_checked";
  return { ok, outcome, code: upd.error || undefined, message, row_id: rowId, pending: upd.status === "pending" } as any;
}
