// dvla-consent — the driver's personal consent page (no login; the link token is the key).
// GET  ?t=TOKEN → who is asking, the consent wording.
// POST {t, agree:boolean, licence_number, date_of_birth, first_names?, last_name?, nominee?:{name,email}}
// Never returns DVLA detail to the driver. The token completes once (checked / refused).
import { CORS, json, svc, runCheck, getPolicy } from "./orbis.ts";

async function load(sb: any, token: string) {
  if (!/^[a-f0-9]{40,80}$/i.test(token)) return { err: "This link isn't valid." };
  const { data: inv } = await sb.from("covase_check_invites").select("*").eq("token", token).maybeSingle();
  if (!inv) return { err: "This link isn't valid." };
  if (inv.used_at) return { err: "This check has already been completed. Thank you." };
  if (new Date(inv.expires_at).getTime() < Date.now()) return { err: "This link has expired. Please ask Covase for a new one." };
  const { data: c } = await sb.from("covase_onboarding_cases").select("*").eq("id", inv.case_id).maybeSingle();
  if (!c || c.status === "cancelled") return { err: "This link is no longer in use." };
  const pol = await getPolicy(sb, c);
  return { inv, c, pol };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = svc();
  try {
    if (req.method === "GET") {
      const t = new URL(req.url).searchParams.get("t") || "";
      const L: any = await load(sb, t);
      if (L.err) return json({ ok: false, message: L.err });
      const isNom = L.inv.person === "nominee";
      return json({
        ok: true, person: L.inv.person,
        first_name: isNom ? String(L.inv.nominee_name || "").split(/\s+/)[0] : (L.c.preferred_name || L.c.first_name),
        full_name: isNom ? L.inv.nominee_name : [L.c.first_name, L.c.last_name].filter(Boolean).join(" "),
        driver_name: [L.c.first_name, L.c.last_name].filter(Boolean).join(" "),
        client: L.c.client_name, wording: L.pol?.consent_wording || "", wording_version: L.pol?.consent_wording_version || "",
        ready: !!L.pol?.orbis_organisation_id,
      });
    }
    const p = await req.json().catch(() => ({}));
    const L: any = await load(sb, String(p.t || ""));
    if (L.err) return json({ ok: false, message: L.err });
    if (typeof p.agree !== "boolean") return json({ ok: false, message: "Please say whether you agree to the check." });
    const isNom = L.inv.person === "nominee";
    let first = isNom ? String(p.first_names || "").trim() : L.c.first_name;
    let last = isNom ? String(p.last_name || "").trim() : L.c.last_name;
    if (!first || !last) return json({ ok: false, message: "Please enter your first name and surname as on your licence." });
    if (p.agree && !/^\d{4}-\d{2}-\d{2}$/.test(String(p.date_of_birth || ""))) return json({ ok: false, message: "Please enter your date of birth." });
    const ip = (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || null;
    const r: any = await runCheck(sb, {
      caseRow: L.c, person: L.inv.person, firstNames: first, lastName: last, email: isNom ? L.inv.nominee_email : L.c.email,
      dob: p.agree ? p.date_of_birth : null, licence: p.agree ? p.licence_number : null, consentGiven: p.agree === true,
      method: "web_form", wordingVersion: String(L.pol?.consent_wording_version || "unknown"),
      consentRef: "INV-" + String(p.t).slice(0, 10), ip, requestedBy: isNom ? "nominee via link" : "driver via link",
    });
    if (r.ok || r.pending) await sb.from("covase_check_invites").update({ used_at: new Date().toISOString(), check_row: r.row_id || null }).eq("token", p.t);
    if (isNom && (r.ok || r.pending)) {
      await sb.from("covase_onboarding_nominees").upsert({ case_id: L.c.id, name: first + " " + last, check_status: r.outcome === "passed" ? "DVLA check passed" : r.outcome === "refused" ? "Did not agree" : r.pending ? "Check in progress" : "Needs attention", checked_at: new Date().toISOString(), updated_at: new Date().toISOString() }, { onConflict: "case_id,name" });
    }
    let nomineeLink: string | null = null;
    if ((r.ok || r.pending) && !isNom && p.nominee && String(p.nominee.name || "").trim()) {
      const { data: ni } = await sb.from("covase_check_invites").insert({ case_id: L.c.id, person: "nominee", nominee_name: String(p.nominee.name).trim().slice(0, 100), nominee_email: String(p.nominee.email || "").trim().slice(0, 200) || null, created_by: "driver via link" }).select("token").single();
      if (ni) nomineeLink = "https://aimblewood.github.io/covase-tools/licence-check.html?t=" + ni.token;
    }
    return json({ ok: r.ok || !!r.pending, message: r.message, retry: !r.ok && !r.pending, nominee_link: nomineeLink });
  } catch (_e) {
    return json({ ok: false, message: "Something went wrong. Please try again in a few minutes." }, 500);
  }
});
