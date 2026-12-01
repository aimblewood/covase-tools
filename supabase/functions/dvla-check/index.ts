// dvla-check — run a DVLA licence check from inside Covase Tools (signed-in members only).
// POST {action:"check", case_id, person:"driver"|"nominee", first_names?, last_name?, email?,
//       date_of_birth, licence_number, consent_method:"in_person"|"phone"|"paper", consent_confirmed:true}
// POST {action:"reconcile"} — re-reads any check left pending (spec §5).
import { createClient } from "npm:@supabase/supabase-js@2";
import { CORS, json, svc, runCheck, getPolicy, orbisCall, store } from "./orbis.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const auth = req.headers.get("Authorization") || "";
    const user = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const { data: isMember } = await user.rpc("covase_is_member");
    if (isMember !== true) return json({ ok: false, message: "Only signed-in Covase Tools users can run checks." }, 403);
    const { data: who } = await user.auth.getUser();
    const p = await req.json().catch(() => ({}));
    const sb = svc();

    if (p.action === "reconcile") {
      const { data: rows } = await sb.from("covase_licence_checks").select("id, request_uid, case_id").eq("status", "pending").lt("created_at", new Date(Date.now() - 60000).toISOString()).limit(20);
      const out: any[] = [];
      for (const r of rows || []) {
        const { data: c } = await sb.from("covase_onboarding_cases").select("*").eq("id", r.case_id).maybeSingle();
        const pol = c ? await getPolicy(sb, c) : null;
        const res = await orbisCall("GET", "/api/partner/dvla/licence-checks/" + r.request_uid);
        if (res.status === 404) { await sb.from("covase_licence_checks").update({ status: "error", error: "not_found", updated_at: new Date().toISOString() }).eq("id", r.id); out.push({ id: r.id, status: "not_found" }); continue; }
        out.push({ id: r.id, ...(await store(sb, r.id, res, null, pol)) });
      }
      return json({ ok: true, reconciled: out.length, results: out.map((o) => ({ id: o.id, outcome: o.outcome, code: o.code, pending: o.pending })) });
    }

    if (p.consent_confirmed !== true) return json({ ok: false, message: "Confirm the driver has agreed to the check first." }, 400);
    if (!["in_person", "phone", "paper"].includes(p.consent_method)) return json({ ok: false, message: "Choose how the driver agreed." }, 400);
    const { data: c } = await sb.from("covase_onboarding_cases").select("*").eq("id", String(p.case_id || "")).maybeSingle();
    if (!c) return json({ ok: false, message: "Case not found." }, 404);
    const pol = await getPolicy(sb, c);
    const person = p.person === "nominee" ? "nominee" : "driver";
    const first = String(p.first_names || (person === "driver" ? c.first_name : "") || "").trim();
    const last = String(p.last_name || (person === "driver" ? c.last_name : "") || "").trim();
    if (!first || !last) return json({ ok: false, message: "First name and surname are needed." }, 400);
    const r = await runCheck(sb, {
      caseRow: c, person, firstNames: first, lastName: last, email: p.email || (person === "driver" ? c.email : null),
      dob: p.date_of_birth || null, licence: p.licence_number, consentGiven: true, method: p.consent_method,
      wordingVersion: String(pol?.consent_wording_version || "covase-verbal"), consentRef: "STAFF-" + (who?.user?.email || "unknown"),
      requestedBy: who?.user?.email || "staff",
    });
    if (r.ok && person === "nominee") {
      await sb.from("covase_onboarding_nominees").upsert({ case_id: c.id, name: first + " " + last, check_status: r.outcome === "passed" ? "DVLA check passed" : "Needs attention", checked_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "case_id,name" });
    }
    return json(r);
  } catch (e) {
    return json({ ok: false, message: "Something went wrong running the check." }, 500);
  }
});
