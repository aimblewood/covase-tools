// ask-orbis — "Ask ORBIS" assistant: stage 1 (chat) + stage 2 (Siri). Questions only, read-only.
// It answers from live data AND explains how to use Covase Tools from the guide beside this
// file: guide.md is the source, tools/build-ask-guide.py loads it into the table
// covase_help_topics (service-role only), Claude reads it through the how_to tool, and
// help.ts decides who may read what — a login is only told about screens it can open.
// Web: POST {messages:[{role,content}], context?:{view?, view_name?, windows?, tab?, record?,
//      names?, links?}} with the user's sign-in token → {ok, answer, tools, usage, log_id}
// Siri: POST {question} with header X-Siri-Key (personal key from the Ask panel,
//      SHA-256 in covase_siri_keys) → plain-text answer written to be spoken.
//      Follow-ups: the last few Siri questions in 10 minutes are sent as history.
// verify_jwt is OFF: this function does its own auth (member RPC with the caller's
// token, or the Siri key → active admin/user profile).
// Web: Claude reads through the caller's own token, so RLS applies. Siri: through the
// service key after the key/profile checks (members see all staff data anyway); the
// table list below and the no-embedding rule keep it to the same tables. Every tool
// is a GET — nothing here can change data. Needs Edge Function secret ANTHROPIC_API_KEY.
// Test data (the made-up fleet): on the web the database hides it unless the login has
// switched it on. The service key is not subject to those rules, so on the Siri path
// hideTest() below filters it out of the tables that carry the mark or hang off a vehicle.
import Anthropic from "npm:@anthropic-ai/sdk";
import { guideIndex, hiddenTitles, howToText, pickTopics, topicsForView, type GuideTopic, type Profile } from "./help.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-siri-key",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

const MODEL = "claude-opus-5-5";
const SB_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const SIRI_PER_HOUR = 60;
const svcH = { apikey: SERVICE, Authorization: "Bearer " + SERVICE };
const text = (t: string, s = 200) => new Response(t, { status: s, headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8" } });
async function sha256(t: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t));
  return Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
}
const VEHICLE_HOOK = "https://covase.app.n8n.cloud/webhook/covase-vehicle-lookup";
const MAX_ROUNDS = 8;

// The how-to guide: its list (id, title, who may read it, one line each) is kept in memory
// for a few minutes; a topic's text is fetched only when Claude asks for it. Read with the
// service key — the table is closed to the browser. If it can't be read, Ask still answers
// data questions and says it can't check the steps.
const GUIDE_TTL = 300e3;
let guideCache: { at: number; rows: GuideTopic[] } | null = null;
async function loadGuide(): Promise<GuideTopic[]> {
  if (guideCache && Date.now() - guideCache.at < GUIDE_TTL) return guideCache.rows;
  try {
    const r = await fetch(`${SB_URL}/rest/v1/covase_help_topics?select=id,title,needs,views,about&order=sort`, { headers: svcH });
    if (r.ok) {
      const rows = (await r.json()).filter((t: any) => t && t.id && Array.isArray(t.needs));
      if (rows.length) { guideCache = { at: Date.now(), rows }; return rows; }
    }
  } catch (_) { /* fall through */ }
  return guideCache?.rows || [];
}
async function guideBodies(ids: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const safe = ids.filter((id) => /^[a-z0-9-]{1,40}$/.test(id));
  if (!safe.length) return out;
  const r = await fetch(`${SB_URL}/rest/v1/covase_help_topics?id=in.(${safe.join(",")})&select=id,body`, { headers: svcH });
  if (r.ok) for (const t of await r.json()) out[t.id] = String(t.body || "");
  return out;
}

// Tables Claude may read (RLS still applies on top). Auth tokens, profiles, app settings
// (shared keys) and the assistant's own log are deliberately absent.
const TABLES: Record<string, string> = {
  covase_hires: "Short-hire bookings. job_ref CVB-nnnn; customer (client company name), client_account_id, driver, driver_mobile, vehicle_reg, make_model, category, fuel_type, ev_range (miles), supplier, supplier_ref, reference (supplier reservation no), start_date, end_date, preferred_start_time, hire_status (pending→requested→booked→active→offhired, or cancelled), billing_status (pending→invoiced-in→recharged→paid, or 'direct' = not billed by Covase), invoiced_to (date already invoiced up to by hand, before the system took over), cost_per_day (what the supplier charges us), upsell_per_day (our margin per day), rft_per_day, supplementaries, delivery_address_line1/2, delivery_town/county/postcode, collection_* + collection_date/time (off-hire), offhire_requested_at, replaces_hire_id, notes, created_at, updated_at.",
  covase_movements: "Vehicle movements (logistics). job_ref CVM-nnnn; customer, client_account_id, customer_reference, vehicle_reg, vehicle_makemodel, driver_name, movement_date, movement_status (quoted→booked→completed_pending_fuel ('Awaiting invoice')→invoiced→paid, or cancelled; in_progress is retired), pickup_* and dropoff_* (address_line1, town, county, postcode, contact_name, contact_phone), mileage, supplier, quote_total, invoice_total, vat_total, price_override, notes, internal_notes.",
  covase_fines: "Fines & penalties (PCNs, speeding, bus lane etc). id fp-…; vehicle_reg, driver_name, client_account_id, issuer, issuer_ref, offence_type, notice_class, offence_datetime, location, fine_amount, admin_fee, full_amount, status (new→driver_notified→address_requested→nominated→on_coin→to_be_charged→charged, or query/appeal_upheld/refunded/cancelled), driver_notified_at, nominated_at, charge_month, pin, notes, created_at (= received).",
  covase_claims: "Accident claims (FMG is the system of record; imported). claim_reference, company_name, driver_name, vehicle_reg, vehicle_make, vehicle_model, incident_date, reported_date, incident_type, incident_category, fault_type, repair_status, repairs_supplier, booking_in_date, estimated_completion_date, actual_completion_date, vehicle_off_road_days, total_net_costs, client_net_total, ulr_status.",
  covase_accounts: "Client and supplier companies (CRM). company_name, type, status, contact_name, contact_email, contact_phone, account_manager, address (free text), payment_terms, booking_email, dynamics_id, notes.",
  covase_contacts: "People — mostly drivers (CRM). first_name, last_name, preferred_name, account_id → covase_accounts.id, employee_number, email, mobile, address (free text), contact_type, employee_status, job_description, driver_grade, notes.",
  covase_vehicles: "Every vehicle: leased cars and short-hire cars. origin (supplied = leased, the usual; adopted = a leased car taken on from another funder; hired = a short-hire car whose row only echoes its booking — leave those out when asked about the lease fleet), registration (NULL or TBC… = not registered yet), manufacturer, model, derivative, fuel_type, status (active, ordered, returned…), lease_stage, account_id → covase_accounts.id, driver_id → covase_contacts.id (TODAY's driver only — for a past date read covase_driver_history), delivery_date, renewal_date, de_hire_date, finance figures.",
  covase_driver_history: "Who had which car, from and to: one row per stretch, leased cars' driver history and short-hire bookings together. kind (allocation = a leased car's driver-history entry, hire = a short-hire booking), reg, driver_name (NULL with no_driver_reason = nobody had it, e.g. a pool car), contact_id, client_name, account_id, from_date, to_date (NULL = still has it), job_ref and supplier (short hires), start_reason, end_reason, start_mileage, end_mileage.",
  covase_agreements: "A lease car's agreement (its terms), one row per agreement. vehicle_id → covase_vehicles.id, account_id (client) and funder_id → covase_accounts.id, kind (new, adopted, extension, amend), follows_id (the agreement before it), funder_ref, funding_method, contract_type, term_months, annual_mileage, contract_mileage, payment_profile, finance_rental, service_rental, excess_mileage_ppm, management_fee, start_date, end_date (the due end = the renewal date), ended_on and end_reason (set when it was extended, amended or the car went back). Always filter removed_at is null. In force today = started, and ended_on NULL or not yet reached.",
  covase_audit: "The change log: who changed what, and when. Kept since 18/12/2026 for lease vehicles, accounts, contacts and orders, and for driver-history entries and agreements since they began. table_name (covase_vehicles, covase_accounts, covase_contacts, covase_orders, covase_assignments = driver-history entries, covase_agreements), record_id, job_ref (what the record was called: registration, company, person or order number), action (insert, update, delete), changed_at, actor (the person; 'Orbis' = a change dated ahead taking effect), how (direct = that person changed this record; follow_on = Covase Tools changed it because of another change; on_the_day), diff ({column: {old, new}}). Select those columns, never snapshot; order changed_at.desc.",
  covase_supplier_replies: "Emails from suppliers read by the reply agents (Action Inbox). hire_id or movement_id, from_address, subject, outcome (confirmed/declined/needs_info/offhire_confirmed/acknowledgement…), status (needs_review/applied/dismissed/unmatched/resourced…), vehicle_reg, reservation_number, price, received_at, summary.",
  covase_onboarding_cases: "Driver onboarding cases. case_ref CVN-nnnn; client_name, account_id, first_name, last_name, preferred_name, email, mobile, case_type, basis, start_date, vehicle_route (short hire / existing fleet vehicle / new lease / undecided), vehicle_type, status ('done' when finished), source ('client_portal' if the client requested it), hire_id, notes.",
  covase_onboarding_steps: "Steps of an onboarding case. case_id → covase_onboarding_cases.id, key, label, kind (auto/browser/manual/driver), status (todo/ready/in_progress/done/skipped…), sort order, done_at, done_by.",
  covase_licence_checks: "DVLA licence checks. case_id, person (driver/nominee), first_names, last_name, status (pending/complete/error), outcome (passed/attention/refused), points, recheck_due, cost_pence, created_at.",
  covase_orders: "Lease orders (Dynamics 'Opportunity'). ref CVO-nnnn; account, stage (enquiry/quoting/proposal_sent/won/lost), lost_reason, dates.",
  covase_quotes: "Lease quotes under an order. order_id → covase_orders.id, quote number (QT 2000+), make, model, derivative, term, mileage, rentals, P11D, status.",
  covase_purchase_orders: "Dealer purchase orders (PO 14000+) for lease vehicles.",
  covase_mileage_readings: "Odometer readings logged against lease vehicles.",
  covase_invoices: "Supplier (purchase) invoices — what suppliers charge Covase. vendor, invoice_number, invoice_date, due_date, subtotal, vat_amount, total, status (pending = to check, approved, flagged = a query, rejected), sub_category ('no_rebill' = not for rebilling), line_items (each line may carry match = the booking or movement it belongs to), received_at.",
  covase_sales_invoices: "Client invoices and credit notes raised in Covase Tools. invoice_number (given when issued; none on a draft), kind (invoice/credit), status (draft→issued→sent→paid, or void), account_id, bill_to_name, customer, title, invoice_date, due_date, payment_terms, payment_method (bacs/direct_debit), po_number, net, vat, total, issued_at, sent_at, paid_at, void_at, void_reason, credit_of.",
  covase_sales_invoice_lines: "Lines of client invoices. invoice_id → covase_sales_invoices.id, description, amount (net), vat_code, line_type (manual/hire/hire_supp/movement/movement_supp/movement_fuel/rebill/licence_check), hire_id, movement_id, period_from, period_to (inclusive), days, day_rate. A booking or movement counts as billed when it has a line on an invoice that is not void and not a credit note; a draft counts as 'on a draft'.",
  covase_dynamics_changes: "Log of guarded edits proposed/applied to Dynamics 365.",
  covase_patch_notes: "Updates (the Updates screen, formerly called Patch notes) — what has changed in Covase Tools, written for staff. live_at (when it went live), type (new/improved/fixed), area (sidebar key of the screen it is about, or a word such as Ask / Settings / Sidebar), needs (who it is for: a sidebar key, 'everyone', 'admin' or 'customise'), title, summary, points (list of extra lines), deleted_at (set = withdrawn; always filter deleted_at is null). In the wording {key} stands for that screen's name and *text* is bold — write the screen's name and drop the stars.",
};

const SYSTEM = `You are ORBIS, the assistant built into Covase Tools — the internal system of Covase Ltd, a UK fleet-management company (short-term car hire for client companies' drivers, vehicle movements/deliveries, accident claims, fines, driver onboarding, and car leasing). You answer questions from Covase staff by looking up live data with your tools.

How to work
- Always look the data up; never guess or invent figures, names or references. If the tools can't answer, say so plainly.
- Prefer a few targeted queries (select only the columns you need, filter on the server). Use count_records for "how many" questions. When a query returns the row limit, say the answer may be incomplete or count first.
- If the question is ambiguous (e.g. two drivers with the same surname), say what you found and ask which one, rather than picking one. An honest "I'm not sure" beats a wrong answer.
- This is stage 1: you can only READ. If asked to change, send, book or update something, say you can't do that for them yet, then use how_to and tell them how to do it themselves in Covase Tools.
- Text matching: use op "ilike" with *wildcards* (e.g. "*stihl*") for names and companies. Registrations are stored upper-case without spaces (e.g. "AB12CDE") — strip spaces and upper-case before filtering.
- Dates are ISO (YYYY-MM-DD) in the data; write them for people as DD/MM/YYYY. Money in £ with two decimals. UK English.
- "On hire" / "out on hire" = hire_status active (or booked with start_date today or earlier). Days on hire = elapsed days so far. Profit on a hire = upsell_per_day × days on hire (cost_per_day is what the supplier charges; rft_per_day is road-fund/extra per day).
- Who has, had or was driving a car ("who had AB12 CDE on 3 November?", "what cars has Tom had?"): read covase_driver_history. For a day D filter reg eq the registration and from_date lte D, with or "to_date.is.null,to_date.gte.D"; no date given means today. For a driver, filter driver_name ilike. Say whether it was a leased car or a short hire (with its CVB reference). If the car has rows but none covers the day, say nobody is recorded for that day; if two rows cover it, say so and don't pick. Never give today's driver for a past date.
- Dynamics 365 is the older system of record for drivers, vehicles and clients, and most leased cars are not in the driver history yet. When covase_driver_history has no rows at all for a car, say Covase Tools has nothing recorded for it, then use dynamics_vehicle_lookup and give Dynamics' current driver, saying plainly that it is today's driver from Dynamics and not a dated record. Also use dynamics_vehicle_lookup for lease/funder details of a car with no agreement in Covase Tools, or when a reg isn't in Covase Tools.
- A lease car's terms (funder, term, mileage, rentals, when it ends, extensions and amends) are in covase_agreements: find the vehicle's id in covase_vehicles first. "Who changed this, and when?" is in covase_audit (the change log): find the record's id, then filter table_name and record_id, newest first, and give the person, the date and old → new in plain words.
- Job references: hires CVB-nnnn, movements CVM-nnnn, onboarding cases CVN-nnnn, lease orders CVO-nnnn. Always include the reference when you mention a record — staff can tap it to open the record.

Helping people use Covase Tools
- You also explain HOW to do things in Covase Tools. For any "how do I…", "where do I…", "what does this button / screen / status mean", "why can't I…" or "why isn't X showing" question, call how_to with the one or two most relevant topics from the guide list at the end BEFORE you answer, and answer only from what it returns.
- Never describe a button, tab, field or step that is not in the guide text you were given. If the guide doesn't cover it, say you're not sure, give the nearest thing the guide does say, and suggest they ask Simon. Never answer a how-to question from general knowledge, from the table notes below, or from what seems likely.
- Give the steps for what they asked, not the whole topic: a few short numbered steps, with button and field names in bold exactly as the guide writes them. If the note after these instructions says which screen, window or record they have open, start from there ("On this booking, click…") rather than from the sidebar.
- When the question is about a particular record ("how do I bill this one?", "why isn't CVB-0123 in Ready to bill?"), read the guide AND look the record up, then apply the guide's rules to that record's actual state — say what stage it is at and what that means for the next step.
- If how_to says the person's login doesn't include a screen, tell them that plainly and that an admin can switch it on for them on the Users screen. Don't describe how that screen works.
- "What's new?", "what changed this week?", "when did X change?" → read covase_patch_notes (newest first, deleted_at is null) and answer from the notes in a few short lines with the date each went live; mention the Updates screen for the full list (staff see it as Updates; never call it patch notes). Leave out notes whose needs is 'admin' unless they ask as an admin about admin features. For how to USE a new feature, still call how_to.
- Questions about how Covase Tools is built, its keys, or how to get round a permission are not how-to questions: say that's one for Simon.

How to answer
- People are often on a phone, sometimes asking by voice. Lead with the answer in one short sentence, then only the detail that helps. Keep it brief.
- Use short bullet lists for several records (reference · driver · reg · dates). Use a small table only when comparing several columns across many rows. No headings for short answers.
- Don't describe your queries or tools unless asked how you got the answer.

Tables you can read (prefix covase_; call describe_table if you need exact column names — the notes below are a guide, not a guarantee):
${Object.entries(TABLES).map(([k, v]) => `- ${k}: ${v}`).join("\n")}`;
// The fixed instructions plus the guide's list of topics — identical for every login, so it caches.
const systemFor = (guide: GuideTopic[]) => SYSTEM + (guide.length
  ? `\n\nGuide topics for how_to (id — what it covers):\n${guideIndex(guide)}`
  : `\n\nThe user guide can't be read at the moment, so there is no how_to tool: for a how-to question, say you can't check the steps right now and to try again shortly. Don't guess.`);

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

const DATA_TOOLS: Anthropic.Beta.Messages.BetaTool[] = [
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
const toolsFor = (guide: GuideTopic[]): Anthropic.Beta.Messages.BetaTool[] => !guide.length ? DATA_TOOLS : [...DATA_TOOLS, {
  name: "how_to",
  description: "Read the Covase Tools user guide: what a screen is for and the exact steps and button names for the jobs done on it. Call this before answering any question about how to use Covase Tools. Returns the guide text for each topic, or a note that the person's login doesn't include that screen.",
  input_schema: {
    type: "object",
    properties: { topics: { type: "array", items: { type: "string", enum: guide.map((t) => t.id) }, description: "One to four topic ids from the guide list." } },
    required: ["topics"],
    additionalProperties: false,
  },
}];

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

// Siri reads with the service key, which the database's "hide test data" rules do not apply to.
// So for a spoken answer the made-up test fleet is filtered out here: by its mark where the table
// carries one, by its vehicles where the rows hang off a vehicle. Not covered: quotes, purchase
// orders and mileage readings of test cars.
const TEST_MARK = ["covase_accounts", "covase_contacts", "covase_vehicles", "covase_orders", "covase_audit"];
const TEST_BY_VEHICLE = ["covase_driver_history", "covase_agreements"];
async function hideTest(table: string, h: Record<string, string>): Promise<string> {
  if (TEST_MARK.includes(table)) return "&is_test=is.false";
  if (!TEST_BY_VEHICLE.includes(table)) return "";
  const r = await fetch(`${SB_URL}/rest/v1/covase_vehicles?is_test=is.true&select=id&limit=2000`, { headers: h });
  if (!r.ok) throw new Error("couldn't check for test data, so nothing was read");
  const ids: string[] = (await r.json()).map((v: any) => String(v.id));
  // Fail closed: an id that can't go in the filter as it stands, or more than fit in one address.
  if (ids.length > 400 || ids.some((id) => !/^[A-Za-z0-9_-]+$/.test(id))) throw new Error("couldn't filter out test data, so nothing was read");
  return ids.length ? `&and=(or(vehicle_id.is.null,vehicle_id.not.in.(${ids.join(",")})))` : "";
}

async function runTool(name: string, inp: any, h: Record<string, string>, svc = false): Promise<string> {
  if (name === "dynamics_vehicle_lookup") {
    const r = await fetch(VEHICLE_HOOK + "?q=" + encodeURIComponent(String(inp.query || "")));
    const t = await r.text();
    return t.length > 40000 ? t.slice(0, 40000) + "…(cut)" : t;
  }
  const table = String(inp.table || "");
  if (!TABLES[table]) return "Error: that table isn't available.";
  const must = svc ? await hideTest(table, h) : "";
  if (name === "describe_table") {
    const r = await fetch(`${SB_URL}/rest/v1/${table}?select=*&limit=1${must}`, { headers: h });
    if (!r.ok) return "Error: " + (await r.text()).slice(0, 300);
    const rows = await r.json();
    return rows.length ? JSON.stringify({ columns: Object.keys(rows[0]), example: rows[0] }).slice(0, 12000) : "Table is empty (or you can't see any rows).";
  }
  if (name === "count_records") {
    const r = await fetch(`${SB_URL}/rest/v1/${table}?${buildQuery(inp, true)}${must}`, { headers: { ...h, Prefer: "count=exact" } });
    if (!r.ok) return "Error: " + (await r.text()).slice(0, 300);
    const cr = r.headers.get("content-range") || "";
    return "count: " + (cr.split("/")[1] || "unknown");
  }
  if (name === "query_records") {
    // No embedded resources: they could reach tables outside the list above.
    if (/[()]/.test(String(inp.select || ""))) return "Error: select plain columns only (no embedded tables); query the other table separately.";
    const q = buildQuery(inp);
    const r = await fetch(`${SB_URL}/rest/v1/${table}?${q}${must}`, { headers: h });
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
  const siriKey = (req.headers.get("x-siri-key") || "").trim();
  const voice = !!siriKey;
  const fail = (m: string, st: number) => voice ? text(m, st) : json({ ok: false, message: m }, st);
  let auth = req.headers.get("Authorization") || "";
  let me: any = null;
  let profile: Profile = null; // role / screens ticked — decides which guide topics this login may read
  let userId: string | null = null;
  let dataH: Record<string, string>;
  try {
    if (voice) {
      // Siri: personal key → owner must still be an active admin/user.
      const kh = await sha256(siriKey);
      const kr = await fetch(`${SB_URL}/rest/v1/covase_siri_keys?key_hash=eq.${kh}&revoked_at=is.null&select=id,user_id`, { headers: svcH });
      const k = kr.ok ? (await kr.json())[0] : null;
      if (!k) return text("That Siri key isn't recognised. Make a new one in Covase Tools, in the Ask panel.", 403);
      const pr = await fetch(`${SB_URL}/rest/v1/covase_profiles?user_id=eq.${k.user_id}&select=email,full_name,role,active,modules,can_customise`, { headers: svcH });
      const prof = pr.ok ? (await pr.json())[0] : null;
      if (!prof || !prof.active || !["admin", "user"].includes(prof.role)) return text("Your Covase Tools login isn't active.", 403);
      const since = new Date(Date.now() - 3600e3).toISOString();
      const cr = await fetch(`${SB_URL}/rest/v1/covase_assistant_log?user_id=eq.${k.user_id}&channel=eq.siri&created_at=gte.${since}&select=id`, { headers: { ...svcH, Prefer: "count=exact" } });
      if (Number((cr.headers.get("content-range") || "/0").split("/")[1]) >= SIRI_PER_HOUR) return text("That's a lot of questions this hour. Try again a bit later.", 429);
      fetch(`${SB_URL}/rest/v1/covase_siri_keys?id=eq.${k.id}`, { method: "PATCH", headers: { ...svcH, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ last_used_at: new Date().toISOString() }) }).catch(() => {});
      me = { email: prof.email, name: prof.full_name };
      profile = { role: prof.role, modules: prof.modules, can_customise: prof.can_customise };
      userId = k.user_id;
      dataH = svcH; // members can read all staff data; the tools stay GET-only
      auth = "Bearer " + SERVICE;
    } else {
      // Web: members only (admin/user with an active profile; MFA rules enforced by the DB function).
      const rm = await fetch(`${SB_URL}/rest/v1/rpc/covase_is_member`, { method: "POST", headers: { apikey: ANON, Authorization: auth, "Content-Type": "application/json" }, body: "{}" });
      if (!rm.ok || (await rm.json()) !== true) return fail("Only signed-in Covase Tools staff can use the assistant.", 403);
      const ru = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } });
      me = ru.ok ? await ru.json() : null;
      userId = me?.id || null;
      dataH = { apikey: ANON, Authorization: auth };
      // Their own profile row (always readable to them). If it can't be read, profile stays
      // null and only the topics open to everyone are explained.
      if (userId) {
        const pr = await fetch(`${SB_URL}/rest/v1/covase_profiles?user_id=eq.${userId}&select=role,modules,can_customise`, { headers: dataH });
        const prof = pr.ok ? (await pr.json())[0] : null;
        if (prof) profile = { role: prof.role, modules: prof.modules, can_customise: prof.can_customise };
      }
    }

    const key = Deno.env.get("ANTHROPIC_API_KEY");
    if (!key) return fail("The assistant isn't switched on yet (its Claude key hasn't been added).", 503);

    const body = await req.json().catch(() => ({}));
    let hist: any[];
    if (voice) {
      const q = String(body.question || body.text || "").trim().slice(0, 2000);
      if (!q) return text("I didn't catch a question.", 400);
      // Follow-ups: the last few Siri exchanges from the past 10 minutes.
      hist = [];
      const since = new Date(Date.now() - 600e3).toISOString();
      const hr = await fetch(`${SB_URL}/rest/v1/covase_assistant_log?user_id=eq.${userId}&channel=eq.siri&created_at=gte.${since}&answer=not.is.null&select=question,answer&order=created_at.desc&limit=3`, { headers: svcH });
      if (hr.ok) for (const r of (await hr.json()).reverse()) hist.push({ role: "user", content: r.question }, { role: "assistant", content: r.answer });
      hist.push({ role: "user", content: q });
    } else {
      hist = (Array.isArray(body.messages) ? body.messages : [])
        .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim())
        .slice(-20)
        .map((m: any) => ({ role: m.role, content: m.content.slice(0, 8000) }));
      if (!hist.length || hist[hist.length - 1].role !== "user") return fail("Ask a question first.", 400);
      while (hist.length && hist[0].role !== "user") hist.shift();
    }
    const question = hist[hist.length - 1].content;

    const now = new Date();
    const today = now.toLocaleDateString("en-GB", { timeZone: "Europe/London", weekday: "long", day: "numeric", month: "long", year: "numeric" });
    const iso = now.toLocaleDateString("en-CA", { timeZone: "Europe/London" });
    const ctx = body.context || {};
    // What the panel says about where the person is. All of it is untrusted text from the
    // browser: it is only ever quoted to the model, cut to length, never used for access.
    const clip = (v: unknown, n: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, n);
    const names: Record<string, string> = {};
    if (ctx.names && typeof ctx.names === "object") for (const [k, v] of Object.entries(ctx.names).slice(0, 40)) if (/^[a-z0-9-]{1,40}$/.test(k)) names[k] = clip(v, 40).replace(/['\[\]()]/g, "");
    const links = !voice && ctx.links === true;
    const view = clip(ctx.view, 60);
    const guide = await loadGuide();
    const viewTopics = view ? topicsForView(guide, view) : [];
    const wins = Array.isArray(ctx.windows) ? ctx.windows.slice(0, 3).map((w: any) => clip(w?.title, 80) || clip(w?.id, 40)).filter(Boolean) : [];
    const hidden = hiddenTitles(guide, profile);
    const system = systemFor(guide), tools = toolsFor(guide);
    // how_to: only the text of topics this login may read is ever fetched.
    const howTo = async (ids: unknown) => {
      const { want, allowed } = pickTopics(guide, profile, ids);
      return howToText(guide, profile, want, allowed.length ? await guideBodies(allowed) : {}, names, links);
    };
    const ctxText = [
      `Today is ${today} (${iso}), UK time.`,
      me?.email ? `You are talking to ${me.email}.` : "",
      voice ? "This question came through Siri and your answer will be SPOKEN ALOUD. Answer in one to three short, natural sentences of plain text: no lists, bullets, tables, markdown, emoji or symbols. Say dates as words (e.g. 'Wednesday the 9th of December'), money as '32 pounds 50', and spell registrations with spaces between characters only if asked. Leave out job references unless they ask for them. If there are many results, give the count and the most important two or three. Earlier messages in this conversation are recent Siri questions from the same person — use them for follow-ups like 'what about next week?'." : "",
      voice ? "For a how-to question by voice, give the two or three key steps as plain sentences and say the Ask panel in Covase Tools has the full steps." : "",
      view ? `They are on the '${view}' screen${ctx.view_name ? ` (shown to them as '${clip(ctx.view_name, 40)}')` : ""}.${viewTopics.length ? ` Guide topic${viewTopics.length > 1 ? "s" : ""} for that screen: ${viewTopics.join(", ")} — "this screen" / "here" means that.` : ""}` : "",
      view === "hires-recharge" && ctx.tab ? `On it they have the '${clip(ctx.tab, 20)}' tab showing.` : "",
      wins.length ? `Window${wins.length > 1 ? "s" : ""} open on top of it: ${wins.map((w: string) => `'${w}'`).join(", ")}.` : "",
      ctx.record ? `They have this record open: ${JSON.stringify(ctx.record).slice(0, 600)} — "this one" / "this booking" / "this invoice" means that record.` : "",
      hidden.length ? `This login cannot open: ${hidden.join("; ")}.` : "",
      links ? "When you tell them to go to a screen, write its name once as the tappable link given on the 'Screen link:' line of the guide text, exactly as written there, e.g. [Ready to bill](go:hires-recharge). Links are for screens only — never for buttons — and only ones the guide text gave you." : "",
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
          { type: "text", text: system, cache_control: { type: "ephemeral" } },
          { type: "text", text: ctxText },
        ],
        tools,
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
        try { out = c.name === "how_to" ? await howTo(c.input?.topics) : await runTool(c.name, c.input || {}, dataH, voice); } catch (e) { out = "Error: " + String((e as Error)?.message || e).slice(0, 200); }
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
        headers: { ...dataH, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ user_id: userId, channel: voice ? "siri" : "web", user_email: me?.email || null, question: question.slice(0, 4000), answer: answer.slice(0, 8000), tools: used, view: ctx.view || null, input_tokens: usage.input, output_tokens: usage.output, cache_read_tokens: usage.cache_read, model: MODEL }),
      });
      if (lr.ok) logId = (await lr.json())?.[0]?.id ?? null;
    } catch (_) { /* logging never blocks an answer */ }

    if (voice) return text(answer);
    return json({ ok: true, answer, tools: used, usage, log_id: logId });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    fetch(`${SB_URL}/rest/v1/covase_assistant_log`, {
      method: "POST",
      headers: { apikey: voice ? SERVICE : ANON, Authorization: auth, "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify({ user_id: userId, channel: voice ? "siri" : "web", user_email: me?.email || null, question: null, error: msg.slice(0, 1000), model: MODEL }),
    }).catch(() => {});
    return fail("Something went wrong getting an answer. Try again in a moment.", 500);
  }
});
