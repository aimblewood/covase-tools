// orbis-mcp — the Orbis connector for Claude (Simon, 15 Dec 2026). READ-ONLY.
// A remote MCP server (JSON-RPC over HTTPS POST) that Claude adds as a custom connector:
//   https://<project>.supabase.co/functions/v1/orbis-mcp
// Sign-in: Supabase Auth's OAuth 2.1 server. Claude sends the person to connect.html on
// orbis.covase.co.uk, they sign in with their own Orbis login and press Allow, and Claude
// then calls this function with that person's own access token.
// verify_jwt is OFF on purpose: an unsigned call must get a 401 that names the sign-in
// server (that is how Claude finds it), and the metadata route must be public. The function
// does its own check — covase_is_member() with the caller's token, exactly as ask-orbis.
// Every read goes through PostgREST with the caller's own token, so the database's rules
// apply; on top of that a table is only offered when the login has that screen ticked
// (canSee, a copy of covaseCanSee). Every tool is a GET. Nothing here can change data.
// Left out on purpose: profiles, sign-in tokens, shared keys, WhatsApp, connected-car
// readings (location), anything that writes.

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const FN_URL = `${SB_URL}/functions/v1/orbis-mcp`;
const META_URL = `${FN_URL}/.well-known/oauth-protected-resource`;
const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, accept, mcp-protocol-version, mcp-session-id",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "WWW-Authenticate",
};
// Scopes Claude is told to ask for. Deliberately NOT "openid": that makes Supabase mint an ID token,
// which it refuses while the project signs with the legacy HS256 secret (token call answers 500).
const SCOPE = "email offline_access";
const json = (b: unknown, s = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json", ...extra } });
const unauthorised = (why: string) =>
  json({ error: "unauthorized", error_description: why }, 401, { "WWW-Authenticate": `Bearer resource_metadata="${META_URL}", scope="${SCOPE}"` });

export type Profile = { role?: string | null; modules?: string[] | null; can_customise?: boolean | null } | null;
// Mirrors covaseCanSee() in js/00-auth.js (and canSee in ask-orbis/help.ts).
export function canSee(p: Profile, key: string): boolean {
  if (key === "everyone") return true;
  if (!p) return false;
  const admin = p.role === "admin";
  if (key === "admin" || key === "users") return admin;
  if (admin) return true;
  return !Array.isArray(p.modules) || p.modules.includes(key);
}

// Tables Claude may read: which screens open them (any one is enough) and what is in them.
export const TABLES: Record<string, { needs: string[]; about: string }> = {
  covase_hires: { needs: ["hires-pipeline"], about: "Short-hire bookings. job_ref CVB-nnnn; customer (client company), client_account_id, driver, driver_mobile, vehicle_reg, make_model, category, fuel_type, supplier, reference (supplier reservation no), start_date, end_date, preferred_start_time, hire_status (pending, requested, booked, active, offhired, cancelled), billing_status (pending, invoiced-in, recharged, paid, or 'direct' = not billed by Covase), invoiced_to, cost_per_day (what the supplier charges), upsell_per_day (margin per day), rft_per_day, supplementaries, delivery_* address, collection_* address, collection_date, collection_time, notes." },
  covase_movements: { needs: ["movements"], about: "Vehicle movements. job_ref CVM-nnnn; customer, client_account_id, customer_reference, vehicle_reg, vehicle_makemodel, driver_name, movement_date, movement_status (quoted, booked, completed_pending_fuel = 'Awaiting invoice', invoiced, paid, cancelled), pickup_* and dropoff_* (address_line1, town, county, postcode, contact_name), mileage, supplier, quote_total, invoice_total, notes." },
  covase_fines: { needs: ["fines"], about: "Fines and penalties. vehicle_reg, driver_name, client_account_id, issuer, issuer_ref, offence_type, offence_datetime, location, fine_amount, admin_fee, status (new, driver_notified, address_requested, nominated, on_coin, to_be_charged, charged, query, appeal_upheld, refunded, cancelled), created_at (= received)." },
  covase_claims: { needs: ["claims"], about: "Accident claims (imported from FMG). claim_reference, company_name, driver_name, vehicle_reg, incident_date, incident_type, fault_type, repair_status, estimated_completion_date, total_net_costs." },
  covase_accounts: { needs: ["accounts"], about: "Client and supplier companies. company_name, type, status, contact_name, contact_email, contact_phone, account_manager, payment_terms, payment_method, notes." },
  covase_contacts: { needs: ["contacts"], about: "People, mostly drivers. first_name, last_name, preferred_name, account_id → covase_accounts.id, email, mobile, contact_type, employee_status, job_description, driver_grade." },
  covase_vehicles: { needs: ["vehicles", "fleet"], about: "Every vehicle: leased cars and short-hire cars. origin (supplied = leased, the usual; adopted = a leased car taken on from another funder; hired = a short-hire car whose row only echoes its booking, so leave those out when asked about the lease fleet), registration (TBC… = not registered yet), manufacturer, model, derivative, fuel_type, status (active, ordered, returned…), lease_stage, account_id → covase_accounts.id, driver_id → covase_contacts.id (today's driver only: for a past date use orbis_who_had), delivery_date, renewal_date, de_hire_date." },
  covase_driver_history: { needs: ["vehicles", "fleet", "fines", "claims"], about: "Who had which car, from and to: one row per stretch, leased cars' driver history and short-hire bookings together. kind (allocation = a leased car's driver-history entry, hire = a short-hire booking), reg, driver_name (empty with no_driver_reason = nobody had it, e.g. a pool car), contact_id, client_name, account_id, from_date, to_date (empty = still has it), job_ref and supplier (short hires), start_reason, end_reason, start_mileage, end_mileage. For 'who had X on a date' use orbis_who_had instead." },
  covase_agreements: { needs: ["vehicles", "fleet"], about: "A lease car's agreement (its terms), one row per agreement. vehicle_id → covase_vehicles.id, account_id (client) and funder_id → covase_accounts.id, kind (new, adopted, extension, amend), follows_id (the agreement before it), funder_ref, funding_method, contract_type, term_months, annual_mileage, contract_mileage, payment_profile, finance_rental, service_rental, excess_mileage_ppm, management_fee, start_date, end_date (the due end = the renewal date), ended_on and end_reason (set when it was extended, amended or the car went back). Always filter removed_at is null. In force today = started, and ended_on empty or not yet reached." },
  covase_audit: { needs: ["vehicles", "fleet", "accounts", "contacts", "orders"], about: "The change log: who changed what, and when. Kept since 18/12/2026 for lease vehicles, accounts, contacts and orders, and for driver-history entries and agreements since they began. table_name (covase_vehicles, covase_accounts, covase_contacts, covase_orders, covase_assignments = driver-history entries, covase_agreements), record_id, job_ref (what the record was called: registration, company, person or order number), action (insert, update, delete), changed_at, actor (the person; 'Orbis' = a change dated ahead taking effect), how (direct = that person changed this record; follow_on = Orbis changed it because of another change; on_the_day), diff ({column: {old, new}}). Select those columns, never snapshot; order changed_at.desc. Only lines about kinds of record this login can open are returned." },
  covase_supplier_replies: { needs: ["supplier-replies"], about: "Supplier emails read into the review queue. hire_id or movement_id, from_address, subject, outcome, status (needs_review, applied, dismissed, unmatched…), vehicle_reg, received_at, summary." },
  covase_onboarding_cases: { needs: ["onboarding"], about: "Driver onboarding cases. case_ref CVN-nnnn; client_name, first_name, last_name, start_date, vehicle_route, status ('done' when finished), source." },
  covase_onboarding_steps: { needs: ["onboarding"], about: "Steps of an onboarding case. case_id, key, label, kind, status, done_at." },
  covase_licence_checks: { needs: ["licence-checks"], about: "DVLA licence checks. case_id, person, first_names, last_name, status, outcome (passed, attention, refused), points, recheck_due, created_at." },
  covase_orders: { needs: ["orders"], about: "Lease orders, ref CVO-nnnn; account, stage (enquiry, quoting, proposal_sent, won, lost), lost_reason." },
  covase_quotes: { needs: ["orders"], about: "Lease quotes under an order. order_id, quote number, make, model, term, mileage, rentals, status." },
  covase_mileage_readings: { needs: ["fleet", "mileage"], about: "Odometer readings logged against lease vehicles." },
  covase_invoices: { needs: ["received"], about: "Supplier (purchase) invoices. vendor, invoice_number, invoice_date, due_date, subtotal, vat_amount, total, status (pending = to check, approved, flagged = a query, rejected), sub_category ('no_rebill' = our own cost), line_items, received_at." },
  covase_sales_invoices: { needs: ["outgoing", "hires-recharge"], about: "Client invoices and credit notes. invoice_number (none on a draft), kind (invoice, credit), status (draft, issued, sent, paid, void), account_id, bill_to_name, customer, title, invoice_date, due_date, payment_method, po_number, net, vat, total, sent_at, paid_at." },
  covase_sales_invoice_lines: { needs: ["outgoing", "hires-recharge"], about: "Lines of client invoices. invoice_id, description, amount (net), line_type, hire_id, movement_id, period_from, period_to, days, day_rate. A job counts as billed when it has a line on an invoice that is not void and not a credit note." },
  covase_patch_notes: { needs: ["everyone"], about: "Updates: what has changed in Orbis, for staff. live_at, type, area, title, summary, points. Always filter deleted_at is null." },
};
// The change log holds lines about several kinds of record. A login reads only the lines about
// records whose screen it has: the filter below is added to every read of covase_audit.
export const AUDIT_OF: Record<string, string[]> = {
  covase_vehicles: ["vehicles", "fleet"], covase_assignments: ["vehicles", "fleet"], covase_agreements: ["vehicles", "fleet"],
  covase_accounts: ["accounts"], covase_contacts: ["contacts"], covase_orders: ["orders"],
};
export const auditTables = (p: Profile) => Object.keys(AUDIT_OF).filter((t) => AUDIT_OF[t].some((k) => canSee(p, k)));
export const tablesFor = (p: Profile) => Object.keys(TABLES).filter((t) => TABLES[t].needs.some((k) => canSee(p, k)));

const INSTRUCTIONS = `Orbis by Covase is the internal system of Covase Ltd, a UK fleet-management company: short-term hire cars for client companies' drivers, vehicle movements, accident claims, fines, driver onboarding, leasing and invoicing. This connector is READ-ONLY and reads as the signed-in member of staff.
- Start with orbis_today for "what's happening / what needs doing", and orbis_find for a job number (CVB-0123 booking, CVM-0045 movement), a registration or a name. Use query_records / count_records for anything else; describe_table shows a table's real columns.
- "Who had this car on a date", "who was driving", "what cars has this driver had": orbis_who_had. It reads the leased cars' driver history and the short-hire bookings together. If it says nobody is recorded, say exactly that: never fall back to today's driver.
- A lease car's terms (funder, term, mileage, rentals, when it ends) are in covase_agreements. "Who changed this, and when" is in covase_audit, the change log.
- Never guess figures, names or references: look them up. If two records match, say so and ask which.
- Registrations are stored upper-case with no spaces. Dates are ISO in the data; write them DD/MM/YYYY for people. Money is in pounds.
- "On hire" = hire_status active. Always quote the job reference when you mention a booking or movement.
- Nothing can be changed through this connector. If asked to book, edit, send or bill, say it has to be done in Orbis (https://orbis.covase.co.uk).`;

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
const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function toolList(p: Profile) {
  const tables = tablesFor(p);
  const tableProp = { type: "string", enum: tables };
  const notes = tables.map((t) => `- ${t}: ${TABLES[t].about}`).join("\n");
  const whoHadTool = !tables.includes("covase_driver_history") ? [] : [{
    name: "orbis_who_had",
    title: "Who had a car",
    description: "Who had a vehicle on a given day, or which cars a driver has had. Reads the leased cars' driver history and the short-hire bookings together. Give a registration (and a date; today if left out) for who had it that day plus the car's whole history. Or give a driver's name for the cars they have had. When nothing is recorded it says so.",
    inputSchema: { type: "object", properties: { registration: { type: "string", description: "The vehicle's registration." }, date: { type: "string", description: "The day, as YYYY-MM-DD. Default today (UK)." }, driver: { type: "string", description: "A driver's name, instead of a registration." } }, additionalProperties: false },
    annotations: { title: "Who had a car", ...RO },
  }];
  return [
    {
      name: "orbis_today",
      title: "Today in Orbis",
      description: "The picture right now, in one call: cars on hire (and by client), deliveries, collections and movements due in the next 7 days, supplier replies waiting to be reviewed, new fines, and client invoices awaiting payment or overdue. Only the parts this login can open are returned. Best first call for 'what's on today', a morning brief or a phone widget.",
      inputSchema: { type: "object", properties: { days: { type: "integer", description: "How many days ahead to list, 1 to 14. Default 7." } }, additionalProperties: false },
      annotations: { title: "Today in Orbis", ...RO },
    },
    {
      name: "orbis_find",
      title: "Find a job in Orbis",
      description: "Find bookings (short hires) and movements by job number (CVB-0123, CVM-0045), vehicle registration, driver name or client name. Returns the newest matches of each with their status and dates.",
      inputSchema: { type: "object", properties: { query: { type: "string", description: "A job number, registration, driver or client name." } }, required: ["query"], additionalProperties: false },
      annotations: { title: "Find a job in Orbis", ...RO },
    },
    ...whoHadTool,
    {
      name: "query_records",
      title: "Read Orbis records",
      description: "Read rows from an Orbis table (read-only). Returns JSON rows. Tables this login can read:\n" + notes,
      inputSchema: {
        type: "object",
        properties: {
          table: tableProp,
          select: { type: "string", description: "Comma-separated columns, e.g. 'job_ref,driver,vehicle_reg,start_date,end_date'. Default '*'; avoid it on wide tables." },
          filters: filterSchema,
          or: { type: "string", description: "Optional PostgREST or-group, e.g. 'driver.ilike.*smith*,customer.ilike.*smith*'." },
          order: { type: "string", description: "e.g. 'start_date.desc'." },
          limit: { type: "integer", description: "Max rows, 1 to 200. Default 50." },
        },
        required: ["table"],
        additionalProperties: false,
      },
      annotations: { title: "Read Orbis records", ...RO },
    },
    {
      name: "count_records",
      title: "Count Orbis records",
      description: "Count rows in an Orbis table matching filters (exact count).",
      inputSchema: { type: "object", properties: { table: tableProp, filters: filterSchema, or: { type: "string" } }, required: ["table"], additionalProperties: false },
      annotations: { title: "Count Orbis records", ...RO },
    },
    {
      name: "describe_table",
      title: "Describe an Orbis table",
      description: "List a table's column names with one example row, to find the right column.",
      inputSchema: { type: "object", properties: { table: tableProp }, required: ["table"], additionalProperties: false },
      annotations: { title: "Describe an Orbis table", ...RO },
    },
  ];
}

export function buildQuery(inp: any, forCount = false): string {
  const p = new URLSearchParams();
  p.set("select", forCount ? "id" : String(inp.select || "*").replace(/\s+/g, ""));
  for (const f of inp.filters || []) {
    const col = String(f.column || "").replace(/[^a-z0-9_]/gi, "");
    if (!col) continue;
    const op = String(f.op || "");
    if (!["eq", "neq", "gt", "gte", "lt", "lte", "ilike", "is", "in"].includes(op)) continue;
    let v = String(f.value ?? "");
    if (op === "in") v = "(" + v.split(",").map((s) => '"' + s.trim().replace(/"/g, "") + '"').join(",") + ")";
    p.append(col, `${op}.${v}`);
  }
  if (inp.or) p.set("or", "(" + String(inp.or).replace(/^\(|\)$/g, "") + ")");
  if (!forCount) {
    if (inp.order) p.set("order", String(inp.order).replace(/\s+/g, ""));
    p.set("limit", String(Math.max(1, Math.min(200, Number(inp.limit) || 50))));
  } else p.set("limit", "1");
  return p.toString();
}

type Ctx = { h: Record<string, string>; profile: Profile; fetch: typeof fetch };
const rest = async (c: Ctx, path: string, extra: Record<string, string> = {}) => {
  const r = await c.fetch(`${SB_URL}/rest/v1/${path}`, { headers: { ...c.h, ...extra } });
  if (!r.ok) throw new Error((await r.text()).slice(0, 300));
  return r;
};
const count = async (c: Ctx, path: string) => {
  const r = await rest(c, path + (path.includes("?") ? "&" : "?") + "select=id&limit=1", { Prefer: "count=exact" });
  await r.text();
  return Number((r.headers.get("content-range") || "/0").split("/")[1]) || 0;
};
// Today's date in London, and a date n days on.
export const londonDay = (ms: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ms));
export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const openOk = (c: Ctx, table: string) => TABLES[table].needs.some((k) => canSee(c.profile, k));

export async function today(c: Ctx, inp: any, now = Date.now()) {
  const day = londonDay(now), days = Math.max(1, Math.min(14, Number(inp?.days) || 7)), to = addDays(day, days);
  const out: any = { date: day, looking_ahead_to: to, open_orbis: "https://orbis.covase.co.uk" };
  const jobs: Promise<void>[] = [];
  const part = (key: string, fn: () => Promise<void>) => jobs.push(fn().catch((e) => { out[key] = { error: String(e?.message || e).slice(0, 200) }; }));
  if (openOk(c, "covase_hires")) part("bookings", async () => {
    const rows: any[] = await (await rest(c, "covase_hires?select=job_ref,customer,driver,vehicle_reg,make_model,supplier,start_date,end_date,collection_date,collection_time,preferred_start_time,delivery_town,hire_status&hire_status=in.(pending,requested,booked,active)&order=start_date.asc&limit=500")).json();
    const active = rows.filter((r) => r.hire_status === "active");
    const by: Record<string, number> = {};
    for (const r of active) by[r.customer || "No client"] = (by[r.customer || "No client"] || 0) + 1;
    const slim = (r: any, date: string, time: string | null) => ({ job_ref: r.job_ref, date, time: time || null, client: r.customer, driver: r.driver, reg: r.vehicle_reg, car: r.make_model, town: r.delivery_town, status: r.hire_status });
    const inWin = (d: string | null) => !!d && d >= day && d <= to;
    out.bookings = {
      on_hire_now: active.length,
      on_hire_by_client: Object.entries(by).sort((a, b) => b[1] - a[1]).map(([client, cars]) => ({ client, cars })),
      deliveries: rows.filter((r) => r.hire_status !== "active" && inWin(r.start_date)).map((r) => slim(r, r.start_date, r.preferred_start_time)),
      collections: active.filter((r) => inWin(r.collection_date || r.end_date)).map((r) => slim(r, r.collection_date || r.end_date, r.collection_time)).sort((a, b) => a.date.localeCompare(b.date)),
      not_confirmed_starting_within_3_days: rows.filter((r) => ["pending", "requested"].includes(r.hire_status) && r.start_date && r.start_date >= day && r.start_date <= addDays(day, 3)).map((r) => r.job_ref),
    };
  });
  if (openOk(c, "covase_movements")) part("movements", async () => {
    const rows: any[] = await (await rest(c, `covase_movements?select=job_ref,customer,vehicle_reg,vehicle_makemodel,movement_date,movement_status,pickup_town,dropoff_town,supplier&movement_status=in.(quoted,booked)&movement_date=gte.${day}&movement_date=lte.${to}&order=movement_date.asc&limit=200`)).json();
    out.movements = { due: rows.map((r) => ({ job_ref: r.job_ref, date: r.movement_date, client: r.customer, reg: r.vehicle_reg, car: r.vehicle_makemodel, from: r.pickup_town, to: r.dropoff_town, supplier: r.supplier, status: r.movement_status })) };
  });
  if (openOk(c, "covase_supplier_replies")) part("review_queue", async () => { out.review_queue = { replies_waiting: await count(c, "covase_supplier_replies?status=in.(needs_review,unmatched)") }; });
  if (openOk(c, "covase_fines")) part("fines", async () => { out.fines = { new: await count(c, "covase_fines?status=eq.new") }; });
  if (openOk(c, "covase_sales_invoices")) part("client_invoices", async () => {
    const rows: any[] = await (await rest(c, "covase_sales_invoices?select=invoice_number,bill_to_name,total,due_date,status&kind=eq.invoice&status=in.(issued,sent)&order=due_date.asc&limit=500")).json();
    const sum = (a: any[]) => Math.round(a.reduce((s, r) => s + (Number(r.total) || 0), 0) * 100) / 100;
    const late = rows.filter((r) => r.due_date && r.due_date < day);
    out.client_invoices = { awaiting_payment: rows.length, awaiting_payment_total: sum(rows), overdue: late.length, overdue_total: sum(late), overdue_list: late.slice(0, 20).map((r) => ({ invoice: r.invoice_number, client: r.bill_to_name, total: r.total, due: r.due_date })), drafts: await count(c, "covase_sales_invoices?status=eq.draft") };
  });
  if (openOk(c, "covase_invoices")) part("supplier_invoices", async () => { out.supplier_invoices = { to_check: await count(c, "covase_invoices?status=eq.pending") }; });
  await Promise.all(jobs);
  return JSON.stringify(out);
}

export async function find(c: Ctx, inp: any) {
  const raw = String(inp?.query || "").trim().slice(0, 80);
  // Letters, digits, spaces, hyphens and apostrophes only: the term goes inside a quoted PostgREST value.
  const q = raw.replace(/[^\p{L}\p{N} '\-]/gu, " ").replace(/\s+/g, " ").trim();
  if (q.length < 2) return "Error: give a job number, registration or name (at least two characters).";
  const ref = q.toUpperCase().replace(/\s+/g, "").match(/^(CVB|CVM)-?(\d{1,6})$/);
  const reg = q.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const like = (s: string) => `"*${s.replace(/"/g, "")}*"`;
  const out: any = { query: raw };
  const jobs: Promise<void>[] = [];
  if (openOk(c, "covase_hires") && (!ref || ref[1] === "CVB")) jobs.push((async () => {
    const where = ref ? `job_ref=eq.CVB-${ref[2].padStart(4, "0")}` : "or=" + encodeURIComponent(`(vehicle_reg.ilike.${like(reg || q)},driver.ilike.${like(q)},customer.ilike.${like(q)},job_ref.ilike.${like(q)})`);
    out.bookings = await (await rest(c, `covase_hires?select=id,job_ref,customer,driver,vehicle_reg,make_model,supplier,reference,start_date,end_date,collection_date,hire_status,billing_status,invoiced_to&${where}&order=start_date.desc.nullslast&limit=15`)).json();
  })().catch((e) => { out.bookings = { error: String(e?.message || e).slice(0, 200) }; }));
  if (openOk(c, "covase_movements") && (!ref || ref[1] === "CVM")) jobs.push((async () => {
    const where = ref ? `job_ref=eq.CVM-${ref[2].padStart(4, "0")}` : "or=" + encodeURIComponent(`(vehicle_reg.ilike.${like(reg || q)},driver_name.ilike.${like(q)},customer.ilike.${like(q)},job_ref.ilike.${like(q)})`);
    out.movements = await (await rest(c, `covase_movements?select=id,job_ref,customer,customer_reference,vehicle_reg,vehicle_makemodel,driver_name,movement_date,movement_status,pickup_town,dropoff_town,supplier,quote_total&${where}&order=movement_date.desc.nullslast&limit=15`)).json();
  })().catch((e) => { out.movements = { error: String(e?.message || e).slice(0, 200) }; }));
  if (!jobs.length) return "This login cannot open bookings or movements in Orbis.";
  await Promise.all(jobs);
  return JSON.stringify(out);
}

// Who had a car on a day (default today), or the cars a driver has had. One read of the who-had-it list.
export async function whoHad(c: Ctx, inp: any, now = Date.now()) {
  if (!openOk(c, "covase_driver_history")) return "Error: this login doesn't include that part of Orbis. An admin can switch it on in Users.";
  const cols = "kind,reg,driver_name,no_driver_reason,client_name,from_date,to_date,job_ref,supplier,start_reason,end_reason";
  const reg = String(inp?.registration || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const dateIn = String(inp?.date || "").trim();
  // A real calendar day only (31 February would otherwise roll over into March).
  const realDay = (d: string) => { const t = Date.parse(d + "T12:00:00Z"); return !isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; };
  if (dateIn && (!/^\d{4}-\d{2}-\d{2}$/.test(dateIn) || !realDay(dateIn))) return "Error: give the date as YYYY-MM-DD.";
  const day = dateIn || londonDay(now);
  const who = (r: any) => r.driver_name || "nobody (" + String(r.no_driver_reason || "no reason given").toLowerCase() + ")";
  const what = (r: any) => (r.client_name ? ", " + r.client_name : "") + (r.kind === "hire" ? ", short hire" + (r.job_ref ? " " + r.job_ref : "") + (r.supplier ? " from " + r.supplier : "") : ", leased car") + ", from " + r.from_date + " to " + (r.to_date || "now");
  if (reg) {
    const rows: any[] = await (await rest(c, `covase_driver_history?select=${cols}&reg=eq.${reg}&order=from_date.desc&limit=100`)).json();
    const on = rows.filter((r) => r.from_date && r.from_date <= day && (!r.to_date || r.to_date >= day));
    const answer = !rows.length ? `Nothing is recorded in Orbis for ${reg}. A short-hire car is recorded from its booking, a leased car once its driver history has been started. Do not assume a driver.`
      : !on.length ? `Nobody is recorded with ${reg} on ${day}. Do not assume a driver.`
      : on.length === 1 ? `On ${day}, ${reg} was with ${who(on[0])}${what(on[0])}.`
      : `${on.length} entries cover ${day} for ${reg} (${on.map(who).join(" and ")}). Say so and do not pick one.`;
    return JSON.stringify({ registration: reg, date: day, answer, on_that_day: on, history: rows });
  }
  // Letters, digits, spaces, hyphens and apostrophes only, as in orbis_find.
  const name = String(inp?.driver || "").slice(0, 80).replace(/[^\p{L}\p{N} '\-]/gu, " ").replace(/\s+/g, " ").trim();
  if (name.length < 2) return "Error: give a registration, or a driver's name of at least two characters.";
  const rows: any[] = await (await rest(c, `covase_driver_history?select=${cols}&driver_name=ilike.${encodeURIComponent("*" + name + "*")}&order=from_date.desc&limit=100`)).json();
  // One person = one name at one client. The same name at two clients is treated as two people: ask, never merge.
  const people = new Map<string, string>();
  for (const r of rows) people.set((String(r.driver_name) + "|" + String(r.client_name || "")).toLowerCase(), r.driver_name + (r.client_name ? " (" + r.client_name + ")" : ""));
  const answer = !rows.length ? `No car is recorded in Orbis for a driver called ${name}.`
    : people.size > 1 ? `${people.size} drivers match ${name}: ${[...people.values()].join(", ")}. Say so and ask which one is meant.`
    : `${rows[0].driver_name} has had ${rows.length} car${rows.length === 1 ? "" : "s or spells with a car"}${rows.some((r) => !r.to_date) ? ", one of them still with them" : ""}.`;
  return JSON.stringify({ driver: name, answer, cars: rows });
}

// Extra filters a table always carries, whatever Claude asked for (PostgREST ANDs them with the rest).
const forced = (c: Ctx, table: string) => table === "covase_audit" ? `&table_name=in.(${auditTables(c.profile).join(",")})` : "";

export async function runTool(name: string, inp: any, c: Ctx): Promise<string> {
  if (name === "orbis_today") return await today(c, inp);
  if (name === "orbis_find") return await find(c, inp);
  if (name === "orbis_who_had") return await whoHad(c, inp);
  const table = String(inp?.table || "");
  if (!TABLES[table]) return "Error: that table isn't available.";
  if (!openOk(c, table)) return "Error: this login doesn't include that part of Orbis. An admin can switch it on in Users.";
  const must = forced(c, table);
  if (name === "describe_table") {
    const rows = await (await rest(c, `${table}?select=*&limit=1${must}`)).json();
    return rows.length ? JSON.stringify({ columns: Object.keys(rows[0]), example: rows[0] }).slice(0, 12000) : "Table is empty (or you can't see any rows).";
  }
  if (name === "count_records") {
    const r = await rest(c, `${table}?${buildQuery(inp, true)}${must}`, { Prefer: "count=exact" });
    await r.text();
    return "count: " + ((r.headers.get("content-range") || "").split("/")[1] || "unknown");
  }
  if (name === "query_records") {
    // No embedded resources: they could reach tables outside the list above.
    if (/[()]/.test(String(inp.select || ""))) return "Error: select plain columns only (no embedded tables); query the other table separately.";
    const rows = await (await rest(c, `${table}?${buildQuery(inp)}${must}`)).json();
    const lim = Math.max(1, Math.min(200, Number(inp.limit) || 50));
    let out = JSON.stringify(rows);
    if (out.length > 60000) out = out.slice(0, 60000) + "…(cut: select fewer columns or filter more)";
    return (rows.length >= lim ? `(${rows.length} rows: hit the limit, there may be more)\n` : `(${rows.length} rows)\n`) + out;
  }
  return "Error: unknown tool.";
}

// One JSON-RPC message → its reply (null for a notification).
export async function rpc(msg: any, c: Ctx): Promise<any> {
  const id = msg?.id, note = id === undefined || id === null;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: note ? null : id, error: { code, message } });
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(-32600, "Invalid request");
  if (note) return null;
  switch (msg.method) {
    case "initialize": {
      const want = String(msg.params?.protocolVersion || "");
      return ok({
        protocolVersion: VERSIONS.includes(want) ? want : VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "orbis-by-covase", title: "Orbis by Covase", version: "1.1.0" },
        instructions: INSTRUCTIONS,
      });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: toolList(c.profile) });
    case "tools/call": {
      const name = String(msg.params?.name || "");
      if (!toolList(c.profile).some((t) => t.name === name)) return err(-32602, "Unknown tool: " + name);
      let text: string;
      try { text = await runTool(name, msg.params?.arguments || {}, c); } catch (e) { text = "Error: " + String((e as Error)?.message || e).slice(0, 300); }
      return ok({ content: [{ type: "text", text }], isError: text.startsWith("Error") });
    }
    default: return err(-32601, "Method not found: " + msg.method);
  }
}

const sub = (jwt: string) => { try { return JSON.parse(atob(jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).sub || null; } catch (_) { return null; } };

export async function handle(req: Request, f: typeof fetch = fetch): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const path = new URL(req.url).pathname;
  if (req.method === "GET" && path.includes("/.well-known/oauth-protected-resource")) {
    return json({ resource: FN_URL, authorization_servers: [`${SB_URL}/auth/v1`], bearer_methods_supported: ["header"], scopes_supported: SCOPE.split(" "), resource_name: "Orbis by Covase" }, 200, { "Cache-Control": "public, max-age=3600" });
  }
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST, OPTIONS" });
  const auth = req.headers.get("Authorization") || "";
  const token = /^Bearer\s+\S+/i.test(auth) ? auth.replace(/^Bearer\s+/i, "").trim() : "";
  if (!token || token === ANON) return unauthorised("Sign in to Orbis to use this connector.");
  const h = { apikey: ANON, Authorization: "Bearer " + token };
  // Members only: an active admin or user login (the database function also applies the two-step rule).
  const rm = await f(`${SB_URL}/rest/v1/rpc/covase_is_member`, { method: "POST", headers: { ...h, "Content-Type": "application/json" }, body: "{}" });
  if (rm.status === 401) { await rm.text(); return unauthorised("That sign-in has expired."); }
  if (!rm.ok || (await rm.json()) !== true) return json({ error: "forbidden", error_description: "Only Covase staff logins can use the Orbis connector." }, 403);
  // Their own profile row decides which screens' data they are offered. Unreadable → open-to-everyone tables only.
  let profile: Profile = null;
  const uid = sub(token);
  if (uid && /^[0-9a-f-]{36}$/i.test(uid)) {
    const pr = await f(`${SB_URL}/rest/v1/covase_profiles?user_id=eq.${uid}&select=role,modules,can_customise`, { headers: h });
    const row = pr.ok ? (await pr.json())[0] : null;
    if (row) profile = { role: row.role, modules: row.modules, can_customise: row.can_customise };
  }
  const c: Ctx = { h, profile, fetch: f };
  let body: any;
  try { body = await req.json(); } catch (_) { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
  if (Array.isArray(body)) {
    const replies = (await Promise.all(body.slice(0, 20).map((m) => rpc(m, c)))).filter(Boolean);
    return replies.length ? json(replies) : new Response(null, { status: 202, headers: CORS });
  }
  const reply = await rpc(body, c);
  return reply ? json(reply) : new Response(null, { status: 202, headers: CORS });
}

// ORBIS_MCP_NO_SERVE is only ever set by the test script, which calls handle() directly.
if (!Deno.env.get("ORBIS_MCP_NO_SERVE")) Deno.serve((req) => handle(req).catch((e) => json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Internal error: " + String(e?.message || e).slice(0, 200) } }, 500)));
