// ask-orbis — "Ask ORBIS" assistant, stage 1 (questions only, read-only).
// POST {messages:[{role:"user"|"assistant", content:string}], context?:{view?, record?}}
// → {ok, answer, tools:[names], usage}
// Claude reads live data through the CALLER's own sign-in token, so row-level
// security decides what it can see (members only; clients refused). Every tool is
// a GET — nothing here can change data. Needs Edge Function secret ANTHROPIC_API_KEY.
import Anthropic from "npm:@anthropic-ai/sdk";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const MODEL = "claude-opus-5-5";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const VEHICLE_HOOK = "https://covase.app.n8n.cloud/webhook/covase-vehicle-lookup";
const MAX_ROUNDS = 8;

// Tables Claude may read (RLS still applies on top). Auth tokens, profiles, app settings
// (shared keys) and the assistant's own log are deliberately absent.
const TABLES: Record<string, string> = {
  covase_hires: "Short-hire bookings. job_ref CVB-nnnn; customer (client company name), client_account_id, driver, driver_mobile, vehicle_reg, make_model, category, fuel_type, ev_range (miles), supplier, supplier_ref, reference (supplier reservation no), start_date, end_date, preferred_start_time, hire_status (pending→requested→booked→active→offhired, or cancelled), billing_status (pending→invoiced-in→recharged→paid), cost_per_day (what the supplier charges us), upsell_per_day (our margin per day), rft_per_day, supplementaries, delivery_address_line1/2, delivery_town/county/postcode, collection_* + collection_date/time (off-hire), offhire_requested_at, replaces_hire_id, notes, created_at, updated_at.",
  covase_movements: "Vehicle movements (logistics). job_ref CVM-nnnn; customer, client_account_id, customer_reference, vehicle_reg, vehicle_makemodel, driver_name, movement_date, movement_status (quoted→booked→completed_pending_fuel ('Awaiting invoice')→invoiced→paid, or cancelled; in_progress is retired), pickup_* and dropoff_* (address_line1, town, county, postcode, contact_name, contact_phone), mileage, supplier, quote_total, invoice_total, vat_total, price_override, notes, internal_notes.",
  covase_fines: "Fines & penalties (PCNs, speeding, bus lane etc). id fp-…; vehicle_reg, driver_name, client_account_id, issuer, issuer_ref, offence_type, notice_class, offence_datetime, location, fine_amount, admin_fee, full_amount, status (new→driver_notified→address_requested→nominated→on_coin→to_be_charged→charged, or query/appeal_upheld/refunded/cancelled), driver_notified_at, nominated_at, charge_month, pin, notes, created_at (= received).",
  covase_claims: "Accident claims (FMG is the system of record; imported). claim_reference, company_name, driver_name, vehicle_reg, vehicle_make, vehicle_model, incident_date, reported_date, incident_type, incident_category, fault_type, repair_status, repairs_supplier, booking_in_date, estimated_completion_date, actual_completion_date, vehicle_off_road_days, total_net_costs, client_net_total, ulr_status.",
  covase_accounts: "Client and supplier companies (CRM). company_name, type, status, contact_name, contact_email, contact_phone, account_manager, address (free text), payment_terms, booking_email, dynamics_id, notes.",
  covase_contacts: "People — mostly drivers (CRM). first_name, last_name, preferred_name, account_id → covase_accounts.id, employee_number, email, mobile, address (free text), contact_type, employee_status, job_description, driver_grade, notes.",
  covase_vehicles: "Lease/fleet vehicles. registration (NULL or TBC… = not registered yet), make, model, derivative, fuel, lease_stage, account/driver links, milestone dates, finance figures.",
  covase_supplier_replies: "Emails from suppliers read by the reply agents (Action Inbox). hire_id or movement_id, from_address, subject, outcome (confirmed/declined/needs_info/offhire_confirmed/acknowledgement…), status (needs_review/applied/dismissed/unmatched/resourced…), vehicle_reg, reservation_number, price, received_at, summary.",
  covase_onboarding_cases: "Driver onboarding cases. case_ref CVN-nnnn; client_name, account_id, first_name, last_name, preferred_name, email, mobile, case_type, basis, start_date, vehicle_route (short hire / existing fleet vehicle / new lease / undecided), vehicle_type, status ('done' when finished), source ('client_portal' if the client requested it), hire_id, notes.",
  covase_onboarding_steps: "Steps of an onboarding case. case_id → covase_onboarding_cases.id, key, label, kind (auto/browser/manual/driver), status (todo/ready/in_progress/done/skipped…), sort order, done_at, done_by.",
  covase_licence_checks: "DVLA licence checks. case_id, person (driver/nominee), first_names, last_name, status (pending/complete/error), outcome (passed/attention/refused), points, recheck_due, cost_pence, created_at.",
  covase_orders: "Lease orders (Dynamics 'Opportunity'). ref CVO-nnnn; account, stage (enquiry/quoting/proposal_sent/won/lost), lost_reason, dates.",
  covase_quotes: "Lease quotes under an order. order_id → covase_orders.id, quote number (QT 2000+), make, model, derivative, term, mileage, rentals, P11D, status.",
  covase_purchase_orders: "Dealer purchase orders (PO 14000+) for lease vehicles.",
  covase_mileage_readings: "Odometer readings logged against lease vehicles.",
  covase_invoices: "Supplier invoices read from email (incoming). supplier, invoice number, dates, net/vat/gross totals, status.",
  covase_dynamics_changes: "Log of guarded edits proposed/applied to Dynamics 365.",
};

const SYSTEM = `You are ORBIS, the assistant built into Covase Tools — the internal system of Covase Ltd, a UK fleet-management company (short-term car hire for client companies' drivers, vehicle movements/deliveries, accident claims, fines, driver onboarding, and car leasing). You answer questions from Covase staff by looking up live data with your tools.

How to work
- Always look the data up; never guess or invent figures, names or references. If the tools can't answer, say so plainly.
- Prefer a few targeted queries (select only the columns you need, filter on the server). Use count_records for "how many" questions. When a query returns the row limit, say the answer may be incomplete or count first.
- If the question is ambiguous (e.g. two drivers with the same surname), say what you found and ask which one, rather than picking one. An honest "I'm not sure" beats a wrong answer.
- This is stage 1: you can only READ. If asked to change, send, book or update something, say you can't do that yet and tell them where in Covase Tools to do it.
- Text matching: use op "ilike" with *wildcards* (e.g. "*stihl*") for names and companies. Registrations are stored upper-case without spaces (e.g. "AB12CDE") — strip spaces and upper-case before filtering.
- Dates are ISO (YYYY-MM-DD) in the data; write them for people as DD/MM/YYYY. Money in £ with two decimals. UK English.
- "On hire" / "out on hire" = hire_status active (or booked with start_date today or earlier). Days on hire = elapsed days so far. Profit on a hire = upsell_per_day × days on hire (cost_per_day is what the supplier charges; rft_per_day is road-fund/extra per day).
- Dynamics 365 is the older system of record for drivers, vehicles and clients. Use dynamics_vehicle_lookup when asked who drives a vehicle, its lease/funder details, or when a reg isn't in Covase Tools.
- Job references: hires CVB-nnnn, movements CVM-nnnn, onboarding cases CVN-nnnn, lease orders CVO-nnnn. Always include the reference when you mention a record — staff can tap it to open the record.

How to answer
- People are often on a phone, sometimes asking by voice. Lead with the answer in one short sentence, then only the detail that helps. Keep it brief.
- Use short bullet lists for several records (reference · driver · reg · dates). Use a small table only when comparing several columns across many rows. No headings for short answers.
- Don't describe your queries or tools unless asked how you got the answer.

Tables you can read (prefix covase_; call describe_table if you need exact column names — the notes below are a guide, not a guarantee):
${Object.entries(TABLES).map(([k, v]) => `- ${k}: ${v}`).join("\n")}`;

const filterSchema = {
  type: "array",
  description: "Filters, all must match (AND).",
  items: {
    type: "object",
    properties: {
      column: { type: "string" },
      op: { type: "string", enum: ["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "is", "in"], description: "ilike uses * as wildcard. is takes null/true/false. in takes a comma-separated list." },
      value: { type: "string" },
    },
    required: ["column", "op", "value"],
    additionalProperties: false,
  },
};
const tableProp = { type: "string", enum: Object.keys(TABLES) };

const TOOLS: Anthropic.Beta.Messages.BetaTool[] = [
  {
    name: "query_records",
    description: "Read rows from a Covase Tools table (read-only). Returns JSON rows.",
    input_schema: {
      type: "object",
      properties: {
        table: tableProp,
        select: { type: "string", description: "Comma-separated columns, e.g. 'job_ref,driver,vehicle_reg,start_date,end_date'. Default '*' — avoid it on wide tables." },
        filters: filterSchema,
        or: { type: "string", description: "Optional PostgREST or-group, e.g. 'driver.ilike.*smith*,customer.ilike.*smith*'." },
        order: { type: "string", description: "e.g. 'start_date.desc' or 'end_date.asc.nullslast'." },
        limit: { type: "integer", description: "Max rows, 1–200. Default 50." },
      },
      required: ["table"],
      additionalProperties: false,
    },
  },
  {
    name: "count_records",
    description: "Count rows in a table matching filters (exact count).",
    input_schema: {
      type: "object",
      properties: { table: tableProp, filters: filterSchema, or: { type: "string" } },
      required: ["table"],
      additionalProperties: false,
    },
  },
  {
    name: "describe_table",
    description: "List a table's column names with one example row, to find the right column.",
    input_schema: { type: "object", properties: { table: tableProp }, required: ["table"], additionalProperties: false },
  },
  {
    name: "dynamics_vehicle_lookup",
    description: "Look up vehicles in Dynamics 365 by registration (or part of one; comma-separate several). Returns driver, client account, delivery date, term, annual mileage, funder, fleet status.",
    input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"], additionalProperties: false },
  },
];

function buildQuery(inp: any, forCount = false): string {
  const p = new URLSearchParams();
  p.set("select", forCount ? "id" : String(inp.select || "*").replace(/\s+/g, ""));
  for (const f of inp.filters || []) {
    const col = String(f.column || "").replace(/[^a-z0-9_]/gi, "");
    if (!col) continue;
    let v = String(f.value ?? "");
    if (f.op === "in") v = "(" + v.split(",").map((s) => '"' + s.trim().replace(/"/g, "") + '"').join(",") + ")";
    p.append(col, `${f.op}.${v}`);
  }
  if (inp.or) p.set("or", "(" + String(inp.or).replace(/^\(|\)$/g, "") + ")");
  if (!forCount) {
    if (inp.order) p.set("order", String(inp.order).replace(/\s+/g, ""));
    p.set("limit", String(Math.max(1, Math.min(200, Number(inp.limit) || 50))));
  } else p.set("limit", "1");
  return p.toString();
}

async function runTool(name: string, inp: any, auth: string): Promise<string> {
  const h = { apikey: ANON, Authorization: auth };
  if (name === "dynamics_vehicle_lookup") {
    const r = await fetch(VEHICLE_HOOK + "?q=" + encodeURIComponent(String(inp.query || "")));
    const t = await r.text();
    return t.length > 40000 ? t.slice(0, 40000) + "…(cut)" : t;
  }
  const table = String(inp.table || "");
  if (!TABLES[table]) return "Error: that table isn't available.";
  if (name === "describe_table") {
    const r = await fetch(`${SB_URL}/rest/v1/${table}?select=*&limit=1`, { headers: h });
    if (!r.ok) return "Error: " + (await r.text()).slice(0, 300);
    const rows = await r.json();
    return rows.length ? JSON.stringify({ columns: Object.keys(rows[0]), example: rows[0] }).slice(0, 12000) : "Table is empty (or you can't see any rows).";
  }
  if (name === "count_records") {
    const r = await fetch(`${SB_URL}/rest/v1/${table}?${buildQuery(inp, true)}`, { headers: { ...h, Prefer: "count=exact" } });
    if (!r.ok) return "Error: " + (await r.text()).slice(0, 300);
    const cr = r.headers.get("content-range") || "";
    return "count: " + (cr.split("/")[1] || "unknown");
  }
  if (name === "query_records") {
    const q = buildQuery(inp);
    const r = await fetch(`${SB_URL}/rest/v1/${table}?${q}`, { headers: h });
    if (!r.ok) return "Error: " + (await r.text()).slice(0, 300);
    const rows = await r.json();
    const lim = Math.max(1, Math.min(200, Number(inp.limit) || 50));
    let out = JSON.stringify(rows);
    if (out.length > 60000) out = out.slice(0, 60000) + "…(cut — select fewer columns or filter more)";
    return (rows.length >= lim ? `(${rows.length} rows — hit the limit, there may be more)\n` : `(${rows.length} rows)\n`) + out;
  }
  return "Error: unknown tool.";
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const auth = req.headers.get("Authorization") || "";
  let me: any = null;
  try {
    // Members only (admin/user with an active profile; MFA rules enforced by the DB function).
    const rm = await fetch(`${SB_URL}/rest/v1/rpc/covase_is_member`, { method: "POST", headers: { apikey: ANON, Authorization: auth, "Content-Type": "application/json" }, body: "{}" });
    if (!rm.ok || (await rm.json()) !== true) return json({ ok: false, message: "Only signed-in Covase Tools staff can use the assistant." }, 403);
    const ru = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } });
    me = ru.ok ? await ru.json() : null;

    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return json({ ok: false, message: "The assistant isn't switched on yet (its Claude key hasn't been added)." }, 503);

    const body = await req.json().catch(() => ({}));
    const hist = (Array.isArray(body.messages) ? body.messages : [])
      .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
      .slice(-20)
      .map((m: any) => ({ role: m.role, content: m.content.slice(0, 8000) }));
    if (!hist.length || hist[hist.length - 1].role !== "user") return json({ ok: false, message: "Ask a question first." }, 400);
    while (hist.length && hist[0].role !== "user") hist.shift();
    const question = hist[hist.length - 1].content;

    const now = new Date();
    const today = now.toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const iso = now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
    const ctx = body.context || {};
    const ctxText = [
      `Today is ${today} (${iso}), UK time.`,
      me?.email ? `You are talking to ${me.email}.` : "",
      ctx.view ? `They are on the '${String(ctx.view).slice(0, 60)}' screen.` : "",
      ctx.record ? `They have this record open: ${JSON.stringify(ctx.record).slice(0, 400)} — "this one" / "this booking" means that record.` : "",
    ].filter(Boolean).join(" ");

    const client = new Anthropic({ apiKey: key });
    const messages: any[] = hist;
    const used: string[] = [];
    const usage = { input: 0, output: 0, cache_read: 0 };
    let final: any = null;

    for (let round = 0; round < MAX_ROUNDS; round++) {
      const resp: any = await client.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium" },
        system: [
          { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
          { type: "text", text: ctxText },
        ],
        tools: TOOLS,
        messages,
      } as any);
      usage.input += resp.usage?.input_tokens || 0;
      usage.output += resp.usage?.output_tokens || 0;
      usage.cache_read += resp.usage?.cache_read_input_tokens || 0;
      if (resp.stop_reason === "refusal") { final = { text: "Sorry — I can't help with that one." }; break; }
      if (resp.stop_reason !== "tool_use") { final = resp; break; }
      messages.push({ role: "assistant", content: resp.content });
      const calls = resp.content.filter((b: any) => b.type === "tool_use");
      const results = await Promise.all(calls.map(async (c: any) => {
        used.push(c.name);
        let out: string;
        try { out = await runTool(c.name, c.input || {}, auth); } catch (e) { out = "Error: " + String((e as Error)?.message || e).slice(0, 200); }
        return { type: "tool_result", tool_use_id: c.id, content: out, ...(out.startsWith("Error") ? { is_error: true } : {}) };
      }));
      messages.push({ role: "user", content: results });
    }

    let answer = "";
    if (final?.text) answer = final.text;
    else if (final) answer = final.content.filter((b: any) => b.type === "text").map((b: any) => b.text).join("\n").trim();
    if (!answer) answer = "Sorry — I couldn't get to an answer on that one. Try asking it a different way.";
    if (final && final.stop_reason === "max_tokens") answer += "\n\n(Answer cut short.)";

    // Log (best effort, under the caller's own token so RLS applies); the id lets the panel record 👍/👎.
    let logId: number | null = null;
    try {
      const lr = await fetch(`${SB_URL}/rest/v1/covase_assistant_log?select=id`, {
        method: "POST",
        headers: { apikey: ANON, Authorization: auth, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ user_email: me?.email || null, question: question.slice(0, 4000), answer: answer.slice(0, 8000), tools: used, view: ctx.view || null, input_tokens: usage.input, output_tokens: usage.output, cache_read_tokens: usage.cache_read, model: MODEL }),
      });
      if (lr.ok) logId = (await lr.json())?.[0]?.id ?? null;
    } catch (_) { /* logging never blocks an answer */ }

    return json({ ok: true, answer, tools: used, usage, log_id: logId });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    fetch(`${SB_URL}/rest/v1/covase_assistant_log`, {
      method: "POST",
      headers: { apikey: ANON, Authorization: auth, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ user_email: me?.email || null, question: null, error: msg.slice(0, 1000), model: MODEL }),
    }).catch(() => {});
    return json({ ok: false, message: "Something went wrong getting an answer. Try again in a moment." }, 500);
  }
});
