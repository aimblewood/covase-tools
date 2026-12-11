// How-to help for Ask: who may read which guide topic, and what the how_to tool returns.
// The guide's text lives in the table covase_help_topics (service-role only — nobody reads it
// from the browser), loaded from guide.md beside this file by tools/build-ask-guide.py.
// Nothing in this file touches the database; index.ts does the reading.

export type GuideTopic = { id: string; title: string; needs: string[]; views: string[]; about: string; body?: string };
export type Profile = { role?: string | null; modules?: string[] | null; can_customise?: boolean | null } | null;

// Mirrors covaseCanSee() in js/00-auth.js, plus two words the guide uses: "everyone" and "admin".
export function canSee(p: Profile, key: string): boolean {
  if (key === "everyone") return true;
  if (!p) return false;
  const admin = p.role === "admin";
  if (key === "admin" || key === "users") return admin;
  if (key === "customise") return admin || !!p.can_customise;
  if (admin) return true;
  return !Array.isArray(p.modules) || p.modules.includes(key);
}
export const topicAllowed = (p: Profile, t: { needs: string[] }) => (t.needs || []).some((k) => canSee(p, k));

// The list of topics that goes in the system prompt — the same for every login, so it caches.
export function guideIndex(guide: GuideTopic[]): string {
  return guide.map((t) => `- ${t.id} — ${t.title}: ${t.about}`).join("\n");
}

// Topics that describe a screen (by its view id).
export function topicsForView(guide: GuideTopic[], view: string): string[] {
  return guide.filter((t) => (t.views || []).includes(view)).map((t) => t.id);
}

// Guide titles this login cannot open (so the assistant can say so instead of describing them).
export function hiddenTitles(guide: GuideTopic[], p: Profile): string[] {
  return guide.filter((t) => !topicAllowed(p, t)).map((t) => t.title);
}

// Which of the asked-for topics exist, and which of those this login may read (max four).
export function pickTopics(guide: GuideTopic[], p: Profile, ids: unknown): { want: string[]; allowed: string[] } {
  const want = (Array.isArray(ids) ? ids : [ids]).map((x) => String(x || "").trim()).filter(Boolean).slice(0, 4);
  const allowed = want.filter((id) => { const t = guide.find((x) => x.id === id); return !!t && topicAllowed(p, t); });
  return { want, allowed };
}

// What the how_to tool returns. `bodies` holds the text of the ALLOWED topics only (id → text);
// `names` = sidebar names changed in the organiser (view id → name).
export function howToText(guide: GuideTopic[], p: Profile, want: string[], bodies: Record<string, string>, names: Record<string, string> = {}, links = false): string {
  if (!want.length) return "Error: name at least one topic id from the list.";
  const out: string[] = [];
  for (const id of want) {
    const t = guide.find((x) => x.id === id);
    if (!t) { out.push(`# ${id}\nError: no such topic. Use an id from the list in your instructions.`); continue; }
    if (!topicAllowed(p, t)) {
      out.push(`# ${t.title}\nNOT AVAILABLE TO THIS PERSON: their login does not include this part of Covase Tools, so it is not in their sidebar. Do not describe how it works. Tell them their login doesn't have it and that an admin can switch it on for them on the Users screen.`);
      continue;
    }
    const body = bodies[id];
    if (!body) { out.push(`# ${t.title}\nError: this part of the guide could not be read just now. Say you can't check the steps at the moment rather than guessing.`); continue; }
    const head: string[] = [`# ${t.title}`];
    const views = t.views || [];
    const renamed = views.filter((v) => names[v]).map((v) => `'${names[v]}'`);
    if (renamed.length) head.push(`On this person's sidebar this is shown as ${renamed.join(" / ")} — use that name.`);
    if (links && views.length) head.push(`Screen link: [${names[views[0]] || t.title.split(":")[0]}](go:${views[0]})`);
    out.push(head.join("\n") + "\n\n" + body);
  }
  return out.join("\n\n---\n\n");
}
