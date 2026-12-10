// gocardless — sets up Direct Debit collections in GoCardless for issued invoices,
// and keeps each invoice in step with what happened to its collection.
// Called from the Invoices screen (js/31-gocardless.js).
//
//   POST {action:'status'}                         → is GoCardless connected, live or sandbox, which creditor
//   POST {action:'mandates'}                       → every mandate with its customer's name (for linking a client)
//   POST {action:'link', account_id, mandate_id}   → remember which mandate a client pays by (mandate_id null = unlink)
//   POST {action:'preview', invoice_id}            → what a collection for this invoice would be; changes nothing
//   POST {action:'collect', invoice_id, charge_date?} → create the payment in GoCardless and note it on the invoice
//   POST {action:'cancel', invoice_id}             → cancel a collection that has not gone to the bank yet
//   POST {action:'sync', invoice_ids?}             → re-read open collections; collected → invoice paid, failed → unpaid again
//
// Rules this function keeps, whatever the browser sends:
//   • Members only (covase_is_member with the caller's token). Every read and write of
//     Covase data is made with the caller's own token, so the database's rules apply.
//   • The amount is ALWAYS the issued invoice's stored total, the mandate is ALWAYS the one
//     linked to the invoice's account — neither is taken from the request.
//   • Only an issued, numbered, Direct Debit invoice that is not void, not paid and has no
//     collection already running can be collected.
//   • The same invoice cannot be collected twice: GoCardless is given an Idempotency-Key
//     built from the invoice, so a repeat request returns the payment already made.
//   • The GoCardless access token never leaves this function.
//
// Needs Edge Function secret GOCARDLESS_ACCESS_TOKEN (GoCardless dashboard → Developers →
// Create → Access token, read-write). A token starting `sandbox_` talks to GoCardless's
// sandbox; anything else is live. Optional secret GOCARDLESS_ENV=sandbox|live overrides that.
//
// API facts (endpoints, headers, version, error shape, idempotency conflict, status values)
// were taken from GoCardless's own Node library, gocardless-nodejs 11.10.1.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const fail = (error: string, s = 400, extra: Record<string, unknown> = {}) => json({ ok: false, error, ...extra }, s);

const GC_VERSION = "2015-07-06";
// A collection that exists and has not fallen over.
const LIVE = ["pending_customer_approval", "pending_submission", "submitted", "confirmed", "paid_out"];
// The money has been taken from the customer.
const COLLECTED = ["confirmed", "paid_out"];
// Can still change, so worth asking GoCardless about again.
const OPEN = ["pending_customer_approval", "pending_submission", "submitted", "confirmed"];
// Mandates a payment can be created against.
const MANDATE_OK = ["pending_submission", "submitted", "active"];
const PAID_NOTE = "GoCardless Direct Debit ";
const ID = /^[A-Za-z0-9_-]{3,60}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export type Env = { SB_URL: string; ANON: string; GC_TOKEN?: string; GC_ENV?: string };
type F = (input: string, init?: RequestInit) => Promise<Response>;
// deno-lint-ignore no-explicit-any
type J = any;

class Stop extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

const today = () => new Date().toISOString().slice(0, 10);
const uk = (d: string) => (DATE.test(String(d || "").slice(0, 10)) ? String(d).slice(8, 10) + "/" + String(d).slice(5, 7) + "/" + String(d).slice(0, 4) : String(d || ""));
const pence = (n: unknown) => Math.round((Number(n) || 0) * 100);
const money = (p: number) => "£" + (p / 100).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const custName = (c: J) => (c && (c.company_name || [c.given_name, c.family_name].filter(Boolean).join(" "))) || "";
function emailOf(auth: string): string {
  try {
    const p = auth.replace(/^Bearer\s+/i, "").split(".")[1];
    const s = atob(p.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((p.length + 3) % 4));
    return String(JSON.parse(s).email || "");
  } catch (_) { return ""; }
}
const MANDATE_WORDS: Record<string, string> = {
  pending_customer_approval: "is waiting for the customer to approve it",
  failed: "failed to set up", cancelled: "has been cancelled", expired: "has expired",
  consumed: "was for one payment only and has been used", blocked: "is blocked", suspended_by_payer: "has been suspended by the customer",
};

export async function handle(req: Request, env: Env, f: F): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return fail("POST only", 405);
  try {
    const auth = req.headers.get("Authorization") || "";
    if (!auth) return fail("Sign in first.", 401);
    const rm = await f(`${env.SB_URL}/rest/v1/rpc/covase_is_member`, { method: "POST", headers: { apikey: env.ANON, Authorization: auth, "Content-Type": "application/json" }, body: "{}" });
    if (!rm.ok || (await rm.json()) !== true) return fail("Only signed-in Covase Tools staff can use this.", 403);

    const body: J = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const token = (env.GC_TOKEN || "").trim();
    const sandbox = env.GC_ENV ? /^sandbox$/i.test(env.GC_ENV.trim()) : token.startsWith("sandbox_");
    const base = sandbox ? "https://api-sandbox.gocardless.com" : "https://api.gocardless.com";
    const mode = sandbox ? "sandbox" : "live";
    if (!token) {
      if (action === "status") return json({ ok: true, connected: false, problem: "No GoCardless access token has been added yet." });
      return fail("GoCardless isn't connected yet — its access token hasn't been added.", 503, { connected: false });
    }

    // ── GoCardless ──
    const gc = async (method: string, path: string, payload?: J, idem?: string) => {
      const headers: Record<string, string> = { Authorization: `Bearer ${token}`, "GoCardless-Version": GC_VERSION, Accept: "application/json" };
      if (payload !== undefined) headers["Content-Type"] = "application/json";
      if (idem) headers["Idempotency-Key"] = idem;
      let r: Response;
      try { r = await f(base + path, { method, headers, body: payload !== undefined ? JSON.stringify(payload) : undefined }); }
      catch (_) { throw new Stop("Could not reach GoCardless — try again in a moment.", 502); }
      let j: J = null;
      try { j = await r.json(); } catch (_) { /* no body */ }
      return { ok: r.ok, status: r.status, j };
    };
    const gcWhy = (r: { status: number; j: J }) => {
      if (r.status === 401) return "GoCardless did not accept the access token. Check it was copied in full and has not been disabled.";
      if (r.status === 403) return "The GoCardless access token is not allowed to do this. It needs to be a read-write token.";
      if (r.status === 429) return "GoCardless is busy — try again in a minute.";
      const e = r.j && r.j.error;
      if (!e) return "GoCardless returned an error (" + r.status + ").";
      if (typeof e === "string") return e;
      const bits = (e.errors || []).map((x: J) => [x.field, x.message].filter(Boolean).join(" ")).filter(Boolean);
      return bits.length ? bits.join("; ") : (e.message || "GoCardless returned an error (" + r.status + ").");
    };
    const gcGet = async (path: string) => { const r = await gc("GET", path); if (!r.ok) throw new Stop(gcWhy(r), r.status === 404 ? 404 : 502); return r.j; };
    const gcAll = async (path: string, key: string) => {
      const out: J[] = []; let after = "";
      for (let page = 0; page < 20; page++) {
        const j = await gcGet(`${path}?limit=500${after ? "&after=" + encodeURIComponent(after) : ""}`);
        out.push(...((j && j[key]) || []));
        after = (j && j.meta && j.meta.cursors && j.meta.cursors.after) || "";
        if (!after) break;
      }
      return out;
    };

    // ── Covase data, as the caller ──
    const db = async (path: string, init: { method?: string; body?: J } = {}) => {
      const r = await f(`${env.SB_URL}/rest/v1/${path}`, { method: init.method || "GET", headers: { apikey: env.ANON, Authorization: auth, "Content-Type": "application/json", Prefer: "return=representation" }, body: init.body !== undefined ? JSON.stringify(init.body) : undefined });
      if (!r.ok) throw new Stop("Could not " + (init.method ? "save to" : "read") + " Covase Tools (" + r.status + ").", 502);
      return r.status === 204 ? null : await r.json();
    };
    const getInvoice = async (id: unknown) => {
      if (!ID.test(String(id || ""))) throw new Stop("Say which invoice.");
      const rows = await db(`covase_sales_invoices?id=eq.${id}&select=*`);
      if (!rows || !rows[0]) throw new Stop("That invoice could not be found.", 404);
      return rows[0];
    };
    const getAccount = async (id: unknown) => {
      if (!ID.test(String(id || ""))) return null;
      const rows = await db(`covase_accounts?id=eq.${id}&select=id,company_name,billing`);
      return (rows && rows[0]) || null;
    };
    const saveRef = async (inv: J, ref: J, more: J = {}) => {
      const external_refs = { ...(inv.external_refs || {}), gocardless: ref };
      const rows = await db(`covase_sales_invoices?id=eq.${inv.id}`, { method: "PATCH", body: { external_refs, ...more } });
      return (rows && rows[0]) || { ...inv, external_refs, ...more };
    };
    const refOf = (inv: J) => (inv && inv.external_refs && inv.external_refs.gocardless) || null;
    const numberOf = (inv: J) => String(inv.invoice_number || "");

    // Everything needed to decide whether, and how, an invoice can be collected.
    const prepare = async (invoiceId: unknown) => {
      const inv = await getInvoice(invoiceId);
      const ref = refOf(inv);
      if (inv.kind === "credit") throw new Stop("A credit note is not collected by Direct Debit.");
      if (inv.status === "draft" || !inv.invoice_number) throw new Stop("Issue the invoice first — a draft has no number and can still change.");
      if (inv.status === "void") throw new Stop("This invoice is void.");
      if (inv.status === "paid") throw new Stop("This invoice is already marked as paid.");
      if (inv.payment_method !== "direct_debit") throw new Stop("This invoice says it is paid by BACS, not Direct Debit. Reopen it and change how it is paid if that is wrong.");
      const amount = pence(inv.total);
      if (!(amount > 0)) throw new Stop("This invoice has nothing to collect.");
      if (ref && ref.payment_id && LIVE.includes(ref.status)) throw new Stop(`A collection for this invoice is already set up in GoCardless (${ref.payment_id}${ref.charge_date ? ", " + uk(ref.charge_date) : ""}).`, 409);
      const acc = await getAccount(inv.account_id);
      const link = acc && acc.billing && acc.billing.gocardless;
      if (!acc || !link || !ID.test(String(link.mandate_id || ""))) throw new Stop(`No Direct Debit mandate is linked to ${acc ? acc.company_name : "this invoice's client"} yet. Link one first.`, 409);
      const mandate = (await gcGet(`/mandates/${link.mandate_id}`)).mandates;
      if (!mandate) throw new Stop("GoCardless could not find that client's mandate.", 404);
      if (!MANDATE_OK.includes(mandate.status)) throw new Stop(`${acc.company_name}'s Direct Debit mandate ${MANDATE_WORDS[mandate.status] || "cannot be used (" + mandate.status + ")"}. Nothing can be collected on it.`, 409);
      let customer_name = link.customer_name || "";
      const cid = mandate.links && mandate.links.customer;
      if (cid && ID.test(cid)) { try { customer_name = custName((await gcGet(`/customers/${cid}`)).customers) || customer_name; } catch (_) { /* keep the saved name */ } }
      const earliest = DATE.test(mandate.next_possible_charge_date || "") ? mandate.next_possible_charge_date : today();
      const due = DATE.test(inv.due_date || "") ? inv.due_date : "";
      const suggested = due && due > earliest ? due : earliest;
      return { inv, ref, acc, link, mandate, customer_name, amount, earliest, due, suggested };
    };

    // ── actions ──
    if (action === "status") {
      const r = await gc("GET", "/creditors?limit=5");
      if (!r.ok) return json({ ok: true, connected: false, mode, problem: gcWhy(r) });
      const c = (r.j && r.j.creditors) || [];
      return json({ ok: true, connected: true, mode, creditor: c[0] ? c[0].name : "", creditors: c.length });
    }

    if (action === "mandates") {
      const [customers, mandates] = [await gcAll("/customers", "customers"), await gcAll("/mandates", "mandates")];
      const byId: Record<string, J> = {};
      customers.forEach((c: J) => { byId[c.id] = c; });
      const out = mandates.map((m: J) => {
        const c = byId[m.links && m.links.customer] || {};
        return { mandate_id: m.id, status: m.status, usable: MANDATE_OK.includes(m.status), scheme: m.scheme || "", reference: m.reference || "", next_possible_charge_date: m.next_possible_charge_date || null, created_at: m.created_at || null, customer_id: c.id || (m.links && m.links.customer) || "", name: custName(c), email: c.email || "" };
      });
      return json({ ok: true, mode, mandates: out });
    }

    if (action === "link") {
      if (!ID.test(String(body.account_id || ""))) return fail("Say which client.");
      const acc = await getAccount(body.account_id);
      if (!acc) return fail("That client could not be found.", 404);
      const billing = { ...(acc.billing || {}) };
      if (!body.mandate_id) delete billing.gocardless;
      else {
        if (!ID.test(String(body.mandate_id))) return fail("That is not a GoCardless mandate.");
        const m = (await gcGet(`/mandates/${body.mandate_id}`)).mandates;
        if (!m) return fail("GoCardless could not find that mandate.", 404);
        const cid = (m.links && m.links.customer) || "";
        const c = cid && ID.test(cid) ? (await gcGet(`/customers/${cid}`)).customers : null;
        billing.gocardless = { mandate_id: m.id, customer_id: cid, customer_name: custName(c), scheme: m.scheme || "", reference: m.reference || "", status: m.status, mode, linked_at: new Date().toISOString(), linked_by: emailOf(auth) };
      }
      await db(`covase_accounts?id=eq.${acc.id}`, { method: "PATCH", body: { billing } });
      return json({ ok: true, account_id: acc.id, billing });
    }

    if (action === "preview") {
      const p = await prepare(body.invoice_id);
      return json({ ok: true, mode, invoice_id: p.inv.id, number: numberOf(p.inv), bill_to_name: p.inv.bill_to_name || "", amount: p.amount, due_date: p.due || null, earliest: p.earliest, suggested: p.suggested, customer_name: p.customer_name, mandate: { id: p.mandate.id, status: p.mandate.status, scheme: p.mandate.scheme || "", reference: p.mandate.reference || "" } });
    }

    if (action === "collect") {
      const p = await prepare(body.invoice_id);
      const charge = body.charge_date ? String(body.charge_date) : p.suggested;
      if (!DATE.test(charge)) return fail("Give the collection date as a date.");
      if (charge < p.earliest) return fail(`GoCardless cannot collect from ${p.acc.company_name} before ${uk(p.earliest)}.`);
      const history = [...((p.ref && p.ref.history) || [])];
      if (p.ref && p.ref.payment_id) { const { history: _h, ...old } = p.ref; history.push(old); }
      const number = numberOf(p.inv);
      const description = ("Invoice " + number + (p.inv.title ? " – " + String(p.inv.title) : "")).slice(0, 100);
      const idem = `covase-${p.inv.id}-${number}-${history.length}`;
      let r = await gc("POST", "/payments", { payments: { amount: p.amount, currency: "GBP", charge_date: charge, description, metadata: { invoice: number, invoice_id: String(p.inv.id) }, links: { mandate: p.mandate.id } } }, idem);
      let repeat = false;
      if (!r.ok) {
        // Asked before with the same key: GoCardless names the payment it already made.
        const dup = ((r.j && r.j.error && r.j.error.errors) || []).find((e: J) => e.reason === "idempotent_creation_conflict");
        const pid = dup && dup.links && dup.links.conflicting_resource_id;
        if (!pid || !ID.test(pid)) return fail(gcWhy(r), 502);
        r = await gc("GET", `/payments/${pid}`);
        if (!r.ok) return fail(gcWhy(r), 502);
        repeat = true;
      }
      const pay = r.j && r.j.payments;
      if (!pay || !pay.id) return fail("GoCardless's answer could not be understood. Check GoCardless before trying again.", 502);
      if (repeat && Number(pay.amount) !== p.amount) return fail(`GoCardless already holds a collection for this invoice for ${money(Number(pay.amount))} (${pay.id}), which is not the invoice total. Cancel that one in GoCardless first.`, 409);
      const ref = { payment_id: pay.id, status: pay.status, charge_date: pay.charge_date || charge, amount: Number(pay.amount), currency: pay.currency || "GBP", mandate_id: p.mandate.id, customer_name: p.customer_name, mode, created_at: pay.created_at || new Date().toISOString(), created_by: emailOf(auth), checked_at: new Date().toISOString(), history };
      let saved = true, invoice = p.inv;
      try { invoice = await saveRef(p.inv, ref); }
      catch (_) { try { invoice = await saveRef(p.inv, ref); } catch (_e) { saved = false; } }
      return json({ ok: true, mode, payment: ref, invoice: saved ? invoice : null, saved, repeat, warning: saved ? null : `The collection was created in GoCardless (${pay.id}) but could not be noted on the invoice. Press Add to GoCardless again — it will pick up the same collection, not make a second one.` });
    }

    if (action === "cancel") {
      const inv = await getInvoice(body.invoice_id);
      const ref = refOf(inv);
      if (!ref || !ref.payment_id || !ID.test(ref.payment_id)) return fail("This invoice has no GoCardless collection.");
      if (!LIVE.includes(ref.status)) return fail("That collection is no longer running.");
      const r = await gc("POST", `/payments/${ref.payment_id}/actions/cancel`, { data: {} }, `covase-cancel-${ref.payment_id}`);
      let pay = r.ok ? r.j && r.j.payments : null;
      if (!pay) {
        // It may have moved on since we last looked — show what it is now.
        const now = await gc("GET", `/payments/${ref.payment_id}`);
        const cur = now.ok ? now.j && now.j.payments : null;
        if (cur && cur.status === "cancelled") pay = cur;
        else {
          if (cur && cur.status !== ref.status) await saveRef(inv, { ...ref, status: cur.status, charge_date: cur.charge_date || ref.charge_date, checked_at: new Date().toISOString() }).catch(() => null);
          return fail(cur && cur.status !== "pending_submission" ? "It is too late to cancel — GoCardless has already sent this collection to the bank." : gcWhy(r), 409);
        }
      }
      const invoice = await saveRef(inv, { ...ref, status: pay.status, checked_at: new Date().toISOString(), cancelled_at: new Date().toISOString(), cancelled_by: emailOf(auth) });
      return json({ ok: true, payment: refOf(invoice), invoice });
    }

    if (action === "sync") {
      let q = `covase_sales_invoices?select=*&status=in.(issued,sent,paid)&external_refs->gocardless->>status=in.(${OPEN.join(",")})&limit=60`;
      const ids = Array.isArray(body.invoice_ids) ? body.invoice_ids.map(String).filter((x: string) => ID.test(x)).slice(0, 60) : [];
      if (ids.length) q = `covase_sales_invoices?select=*&id=in.(${ids.join(",")})&limit=60`;
      const rows: J[] = (await db(q)) || [];
      const changes: J[] = [];
      let checked = 0;
      for (const inv of rows) {
        const ref = refOf(inv);
        if (!ref || !ref.payment_id || !ID.test(ref.payment_id)) continue;
        const r = await gc("GET", `/payments/${ref.payment_id}`);
        if (!r.ok) { if (r.status === 401 || r.status === 403) return fail(gcWhy(r), 502); continue; }
        const pay = r.j && r.j.payments;
        if (!pay) continue;
        checked++;
        const next: J = { ...ref, status: pay.status, charge_date: pay.charge_date || ref.charge_date, amount: Number(pay.amount), checked_at: new Date().toISOString() };
        const more: J = {};
        let paid: boolean | null = null;
        if (COLLECTED.includes(pay.status) && (inv.status === "issued" || inv.status === "sent")) {
          if (Number(pay.amount) === pence(inv.total)) { more.status = "paid"; more.paid_at = pay.charge_date || today(); more.paid_note = PAID_NOTE + pay.id; paid = true; }
          else next.mismatch = true; // collected a different amount from the invoice total — a person decides
        } else if (!LIVE.includes(pay.status)) {
          if (pay.status !== ref.status) {
            try {
              const ev = await gc("GET", `/events?payment=${pay.id}&limit=10`);
              const e = ((ev.j && ev.j.events) || []).find((x: J) => x.action === pay.status) || ((ev.j && ev.j.events) || [])[0];
              if (e && e.details) { next.cause = e.details.cause || ""; next.reason = e.details.description || ""; }
            } catch (_) { /* the status alone will do */ }
          }
          if (inv.status === "paid" && String(inv.paid_note || "").startsWith(PAID_NOTE)) { more.status = inv.sent_at ? "sent" : "issued"; more.paid_at = null; more.paid_note = null; paid = false; }
        }
        if (pay.status === ref.status && next.charge_date === ref.charge_date && paid === null && (!next.mismatch || ref.mismatch)) continue;
        try {
          await saveRef(inv, next, more);
          changes.push({ invoice_id: inv.id, number: numberOf(inv), bill_to_name: inv.bill_to_name || "", from: ref.status, to: pay.status, charge_date: next.charge_date, amount: next.amount, paid, reason: next.reason || "", mismatch: !!next.mismatch });
        } catch (_) { /* try again next time */ }
      }
      return json({ ok: true, checked, changes });
    }

    return fail("Unknown action.");
  } catch (e) {
    if (e instanceof Stop) return fail(e.message, e.status);
    return fail("Something went wrong talking to GoCardless.", 500);
  }
}

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D && typeof D.serve === "function") {
  D.serve((req: Request) => handle(req, { SB_URL: D.env.get("SUPABASE_URL")!, ANON: D.env.get("SUPABASE_ANON_KEY")!, GC_TOKEN: D.env.get("GOCARDLESS_ACCESS_TOKEN") || "", GC_ENV: D.env.get("GOCARDLESS_ENV") || "" }, fetch));
}
