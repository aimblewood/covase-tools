// orbis-ping — zero-cost connection test for the Orbis partner API (1 Dec 2026).
//  (a) GET a random request_uid → 404 not_found means the signature is accepted;
//  (b) POST with a deliberately malformed licence number → rejected by validation before any DVLA call
//      (tells us whether organisation 18 is enabled for us).
// Only works while covase_config 'orbis_ping_until' is in the future (set by Claude via SQL for a few minutes).
import { CORS, json, svc, orbisCall } from "./orbis.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  const sb = svc();
  const { data } = await sb.from("covase_config").select("value").eq("key", "orbis_ping_until").maybeSingle();
  if (!data || !(Date.parse(String(data.value)) > Date.now())) return json({ ok: false, message: "off" }, 403);
  const get = await orbisCall("GET", "/api/partner/dvla/licence-checks/" + crypto.randomUUID());
  const post = await orbisCall("POST", "/api/partner/dvla/licence-checks", {
    request_uid: crypto.randomUUID(), organisation_id: 18,
    driver: { first_names: "Connection", last_name: "Test", reference: "COVASE-CONNECTION-TEST" },
    consent: { given: true, given_at: new Date().toISOString(), method: "in_person", wording_version: "connection-test" },
    licence_number: "INVALID",
  });
  const pick = (r: any) => ({ status: r.status, error: r.data?.error ?? null, message: String(r.data?.message ?? "").slice(0, 200), status_field: r.data?.status ?? null });
  return json({ ok: true, get: pick(get), post: pick(post) });
});
