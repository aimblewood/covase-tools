// vehicle-data — read connected-car data from Orbis-Dad (Alan's Orbis) for signed-in staff.
// Orbis Vehicle Data Partner API v0.2 (Alan, 14 Dec 2026: every signal is sent, location included). Read-only, one direction.
//   POST {action:"list", account_id}                 → that client's connected cars (reg, VIN, make, model, what each reports)
//   POST {action:"read", vehicle_ids:[…]} (up to 20)  → fetch each car's latest readings, store them, return a summary
// Same partner ID and signing key as the DVLA checks; the secret lives ONLY in the Edge Function
// secret ORBIS_SIGNING_SECRET. The permission is per organisation and off until Alan turns it on.
// Alan's rules kept here: response bodies are never logged; every reading is stored with the time
// the car stamped it and its source; a missing reading stays missing (never zero, never estimated).
// Units are converted once, here: kilometres → miles, 0–1 levels → %.
import { createClient } from "npm:@supabase/supabase-js@2";

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const BASE = Deno.env.get("ORBIS_BASE_URL") || "https://app.orbisio.co.uk";
const PARTNER = Deno.env.get("ORBIS_PARTNER_ID") || "orbis-son";
const KEY_ID = Deno.env.get("ORBIS_KEY_ID") || "pk_f6c22eddbdb1e663";
const ROOT = "/api/partner/vehicle-data/vehicles";

async function hmacHex(secret: string, msg: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
// Every request is a GET with no body, so the signature is over "<timestamp>." (spec §3).
async function orbisGet(path: string): Promise<{ status: number; data: any }> {
  const secret = (Deno.env.get("ORBIS_SIGNING_SECRET") || "").trim();
  if (!secret) return { status: 0, data: { error: "no_secret" } };
  const ts = Math.floor(Date.now() / 1000).toString();
  const sig = await hmacHex(secret, `${ts}.`);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(`${BASE}${path}`, { method: "GET", headers: { "X-Orbis-Partner": PARTNER, "X-Orbis-Key-Id": KEY_ID, "X-Orbis-Timestamp": ts, "X-Orbis-Signature": `sha256=${sig}` }, signal: ctl.signal });
    let data: any = null;
    try { data = await r.json(); } catch { data = {}; }
    return { status: r.status, data };
  } catch (_e) {
    return { status: 0, data: { error: "timeout" } };
  } finally { clearTimeout(t); }
}
// What to tell staff for each way a call can fail. Never the response body.
function problem(res: { status: number; data: any }): { code: string; message: string } {
  const code = String(res.data?.error || (res.status ? "http_" + res.status : "timeout"));
  const m: Record<string, string> = {
    no_secret: "The connected-car link has no signing key in Supabase yet.",
    timeout: "The connected-car service did not answer. Try again in a moment.",
    signature: "The connected-car service did not accept our key.",
    partner_suspended: "Our access to the connected-car service has been suspended.",
    organisation_not_authorised: "Connected-car data has not been switched on for this client yet.",
    not_found: "The connected-car service has no car with this VIN for this client.",
    invalid: "The connected-car service did not understand the request.",
    throttled: "Too many requests just now. Wait a minute and try again.",
    paused: "The connected-car service is switched off at the moment.",
  };
  return { code, message: m[code] || "The connected-car service could not answer (" + code + ")." };
}

const KM = 0.621371;
const isVin = (s: unknown) => /^[A-HJ-NPR-Z0-9]{17}$/.test(String(s || ""));
const prim = (v: unknown) => v === null || ["string", "number", "boolean"].includes(typeof v);
// A list or structure as one readable line: its plain values, entry by entry.
function flat(v: any): string {
  const leaves = (x: any): string[] => prim(x) ? (x === null || x === "" ? [] : [String(x).replace(/_/g, " ")]) : Array.isArray(x) ? x.flatMap(leaves) : Object.values(x || {}).flatMap(leaves);
  const s = Array.isArray(v) ? v.map((e) => leaves(e).join(" ")).filter(Boolean).join("; ") : leaves(v).join(" ");
  return s.slice(0, 600);
}
// Friendly names for the signals asked for first (spec §5.2). Anything else keeps the car's own name.
const LEVELS: Record<string, string> = { "charging.battery_level": "battery_level", "diagnostics.fuel_level": "fuel_level" };
const RANGES = ["charging.estimated_range", "diagnostics.estimated_range", "diagnostics.estimated_primary_powertrain_range"];
const NAMES: Record<string, string> = {
  "diagnostics.odometer": "odometer",
  "dashboard_lights.dashboard_lights": "warning_lights",
  "diagnostics.tire_pressures": "tyre_pressures",
  "maintenance.distance_to_next_service": "service_due_distance",
  "maintenance.time_to_next_service": "service_due_days",
  // spec v0.2: location and live driving are sent like any other signal
  "vehicle_location.coordinates": "location",
  "vehicle_location.heading": "location_heading",
  "vehicle_location.altitude": "location_altitude",
  "trips.start_coordinates": "trip_start",
  "trips.end_coordinates": "trip_end",
  "diagnostics.speed": "speed",
};
// Readings that say where a person is or how they drive. Only the newest of each is kept here:
// the spec gives the latest position, not a track, and we do not build one by collecting them.
const PRIVATE = /^(vehicle_location|trips|race|cruise_control)\.|(^|[._])(speed|average_speed|coordinates)$/;
const isPrivate = (signal: string, point: string) => PRIVATE.test(signal) || /^(location|trip_|speed)/.test(point);
// A position as "lat, lng" (5 decimal places, about a metre), whatever shape it arrives in.
function coords(v: any): string | null {
  const num = (x: any) => (typeof x === "number" && isFinite(x) ? x : typeof x === "string" && x.trim() !== "" && isFinite(Number(x)) ? Number(x) : null);
  const pick = (o: any): [number, number] | null => {
    if (!o || typeof o !== "object") return null;
    if (Array.isArray(o)) { const a = num(o[0]), b = num(o[1]); return o.length === 2 && a !== null && b !== null ? [a, b] : null; }
    const la = num(o.latitude ?? o.lat), lo = num(o.longitude ?? o.lng ?? o.lon ?? o.long);
    if (la !== null && lo !== null) return [la, lo];
    for (const k of Object.keys(o)) { const got = pick(o[k]); if (got) return got; }
    return null;
  };
  const c = pick(v);
  if (!c || Math.abs(c[0]) > 90 || Math.abs(c[1]) > 180) return null;
  return c[0].toFixed(5) + ", " + c[1].toFixed(5);
}
type Row = { data_point: string; value_num: number | null; value_text: string | null; unit: string | null; taken_at: string; source: string; raw: any };
function toRows(readings: any[], fuel: string): Row[] {
  const have = new Set(readings.map((r) => String(r?.signal || "")));
  const electric = /electric/i.test(fuel || "");
  const range = RANGES.find((s) => have.has(s));
  const out: Row[] = [];
  for (const r of readings) {
    const signal = String(r?.signal || "").trim();
    const taken = r?.taken_at && !isNaN(Date.parse(r.taken_at)) ? new Date(r.taken_at).toISOString() : null;
    if (!signal || !taken || r.value === undefined || r.value === null) continue;
    let point = NAMES[signal] || LEVELS[signal] || signal;
    if (signal === range) point = "estimated_range";
    // the general energy level stands in for battery or fuel only when the car sends no specific one
    if (signal === "diagnostics.primary_energy_level") {
      const want = electric ? "charging.battery_level" : "diagnostics.fuel_level";
      if (!have.has(want)) point = electric ? "battery_level" : "fuel_level";
    }
    let unit: string | null = r.unit ? String(r.unit) : null;
    let num: number | null = null, text: string | null = null;
    if (typeof r.value === "number" && isFinite(r.value)) {
      num = r.value;
      if (unit && /(kilomet.*per.*hour|^km\/?h$|^kph$)/i.test(unit)) { num = Math.round(num * KM); unit = "mph"; }
      else if (unit && /^kilomet(er|re)s?$/i.test(unit)) { num = Math.round(num * KM * 10) / 10; unit = "miles"; }
      else if (/(^|[._])(battery_level|fuel_level|primary_energy_level)$/.test(signal) && num >= 0 && num <= 1) { num = Math.round(num * 100); unit = "%"; }
      if (point === "odometer" || point === "estimated_range" || point === "service_due_distance") num = Math.round(num);
      if (point === "service_due_days" && !unit) unit = "days";
    } else if (typeof r.value === "boolean") text = r.value ? "Yes" : "No";
    else if (typeof r.value === "string") text = r.value.replace(/_/g, " ").slice(0, 600);
    else text = (/coordinates$/.test(signal) ? coords(r.value) : null) || flat(r.value);
    if (num === null && !text) continue;
    out.push({ data_point: point, value_num: num, value_text: text, unit, taken_at: taken, source: r.source === "vehicle" ? "car" : "unknown", raw: { signal, value: r.value, unit: r.unit ?? null, received_at: r.received_at ?? null } });
  }
  return out;
}
// London calendar date of a moment, for the mileage log.
function londonDate(iso: string): string {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(iso)).reduce((o: any, x) => (o[x.type] = x.value, o), {});
  return `${p.year}-${p.month}-${p.day}`;
}

async function orgFor(sb: any, accountId: string): Promise<number> {
  if (!accountId) return 0;
  const { data } = await sb.from("covase_config").select("value").eq("key", "onboarding_policies").maybeSingle();
  const ps: any[] = Array.isArray(data?.value) ? data.value : [];
  const hits = ps.filter((p) => p.account_id === accountId && Number(p.orbis_organisation_id) > 0);
  const ids = [...new Set(hits.map((p) => Number(p.orbis_organisation_id)))];
  if (ids.length === 1) return ids[0];
  if (ids.length > 1) return 0;
  // clients with no onboarding policy: covase_config orbis_organisations {account id: organisation number}
  const { data: m } = await sb.from("covase_config").select("value").eq("key", "orbis_organisations").maybeSingle();
  const n = Number(m?.value?.[accountId]);
  return Number.isInteger(n) && n > 0 ? n : 0;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") || "";
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: isMember } = await user.rpc("covase_is_member");
    if (isMember !== true) return json({ ok: false, code: "not_member", message: "Only signed-in staff can read connected-car data." }, 403);
    const { data: who } = await user.auth.getUser();
    const me = who?.user?.email || "staff";
    const p = await req.json().catch(() => ({}));
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    if (p.action === "list") {
      const org = await orgFor(sb, String(p.account_id || ""));
      if (!org) return json({ ok: false, code: "no_org", message: "This client has no connected-car organisation number yet." });
      const vehicles: any[] = [];
      let cursor: string | null = null;
      for (let page = 0; page < 20; page++) {
        const res = await orbisGet(`${ROOT}?organisation_id=${org}&limit=100${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`);
        if (res.status !== 200) return json({ ok: false, ...problem(res) });
        for (const v of Array.isArray(res.data?.data) ? res.data.data : []) {
          vehicles.push({ registration: String(v.registration || "").toUpperCase().replace(/\s+/g, ""), vin: String(v.vin || "").toUpperCase(), make: v.make || null, model: v.model || null, fuel_type: v.fuel_type || null, last_heard_at: v.last_heard_at || null, signals: Array.isArray(v.signals) ? v.signals.map(String) : [] });
        }
        cursor = res.data?.next_cursor || null;
        if (!cursor) break;
      }
      return json({ ok: true, vehicles });
    }

    if (p.action === "read") {
      const ids: string[] = [...new Set((Array.isArray(p.vehicle_ids) ? p.vehicle_ids : [p.vehicle_id]).filter(Boolean).map(String))].slice(0, 20);
      if (!ids.length) return json({ ok: false, code: "invalid", message: "No vehicle chosen." }, 400);
      const { data: cars } = await sb.from("covase_vehicles").select("id, account_id, chassis_number, fuel_type, connected_car, connected_info").in("id", ids);
      const orgs = new Map<string, number>();
      const results: any[] = [];
      for (const id of ids) {
        const car = (cars || []).find((c: any) => c.id === id);
        if (!car) { results.push({ id, ok: false, code: "no_vehicle", message: "Vehicle not found." }); continue; }
        const vin = String(car.chassis_number || "").toUpperCase().replace(/[\s-]/g, "");
        if (!isVin(vin)) { results.push({ id, ok: false, code: "no_vin", message: "This vehicle needs its VIN before readings can be fetched." }); continue; }
        if (!orgs.has(car.account_id)) orgs.set(car.account_id, await orgFor(sb, car.account_id));
        const org = orgs.get(car.account_id) || 0;
        if (!org) { results.push({ id, ok: false, code: "no_org", message: "This client has no connected-car organisation number yet." }); continue; }
        const res = await orbisGet(`${ROOT}/${vin}?organisation_id=${org}`);
        const now = new Date().toISOString();
        if (res.status !== 200) {
          const pr = problem(res);
          results.push({ id, ok: false, ...pr });
          // a call that fails for everyone will fail for the rest of the batch too
          if (["no_secret", "signature", "partner_suspended", "paused", "throttled", "timeout"].includes(pr.code)) { for (const rest of ids.slice(ids.indexOf(id) + 1)) results.push({ id: rest, ok: false, ...pr }); break; }
          continue;
        }
        const veh = res.data?.vehicle || {};
        const rows = toRows(Array.isArray(res.data?.readings) ? res.data.readings : [], String(veh.fuel_type || car.fuel_type || ""));
        let stored = 0;
        if (rows.length) {
          const up = await sb.from("covase_vehicle_readings").upsert(rows.map((r) => ({ ...r, vehicle_id: id, provider: "orbis", fetched_at: now, fetched_by: me })), { onConflict: "vehicle_id,data_point,taken_at,source", ignoreDuplicates: true }).select("id");
          if (up.error) { results.push({ id, ok: false, code: "store", message: "The readings arrived but could not be saved." }); continue; }
          stored = (up.data || []).length;
          // location and driving: keep the newest of each only
          for (const r of rows) {
            if (!isPrivate(r.raw.signal, r.data_point)) continue;
            await sb.from("covase_vehicle_readings").delete().eq("vehicle_id", id).eq("data_point", r.data_point).lt("taken_at", r.taken_at);
          }
        }
        // the car's own odometer also goes in the mileage log, one row a day
        const odo = rows.find((r) => r.data_point === "odometer" && r.source === "car" && r.value_num != null && r.unit === "miles");
        if (odo) {
          const day = londonDate(odo.taken_at), miles = Math.round(odo.value_num!);
          const { data: ex } = await sb.from("covase_mileage_readings").select("id, odometer").eq("vehicle_id", id).eq("reading_date", day).eq("source", "orbis").limit(1);
          if (!ex || !ex.length) await sb.from("covase_mileage_readings").insert({ vehicle_id: id, reading_date: day, odometer: miles, source: "orbis", notes: "Reported by the car" });
          else if (ex[0].odometer !== miles) await sb.from("covase_mileage_readings").update({ odometer: miles }).eq("id", ex[0].id);
        }
        const connected = veh.connected !== false;
        const info = { ...(car.connected_info || {}), how: "orbis", checked_at: now, last_heard_at: veh.last_heard_at || null, signals: [...new Set(rows.map((r) => r.raw.signal))], not_sent: res.data?.not_sent && typeof res.data.not_sent === "object" ? res.data.not_sent : {} };
        await sb.from("covase_vehicles").update({ connected_car: connected, connected_info: info, updated_at: now }).eq("id", id);
        results.push({ id, ok: true, connected, readings: rows.length, new_readings: stored, last_heard_at: veh.last_heard_at || null, connected_info: info });
      }
      return json({ ok: results.some((r) => r.ok), results });
    }
    return json({ ok: false, code: "invalid", message: "Unknown request." }, 400);
  } catch (_e) {
    return json({ ok: false, code: "error", message: "Something went wrong reading connected-car data." }, 500);
  }
});
