#!/usr/bin/env python3
"""Check the Ask assistant's how-to guide and get it ready to load.

Source:  supabase/functions/ask-orbis/guide.md   (edit this — one topic per screen)
Live:    table covase_help_topics                 (what Ask reads; see phase-ask-guide.sql)

    python3 tools/build-ask-guide.py                  check the guide (exit 1 on any problem)
    python3 tools/build-ask-guide.py --labels         list every bold label and where it was found
    python3 tools/build-ask-guide.py --sql [id ...]   print the SQL that loads all topics (or just
                                                      those named) into covase_help_topics
    python3 tools/build-ask-guide.py --hashes         print "id md5" for every topic, to compare with
                                                      select id, md5(body) from covase_help_topics
    python3 tools/build-ask-guide.py --json           print the topics as JSON (used by the tests)

The check that matters: every **bold** phrase in the guide is an on-screen label, and it
must appear in the app's own code (page, scripts, portal pages). A label that is not there
fails the check, so the assistant can never be handed a button that does not exist.
After changing a topic: run the check, run the --sql for that topic through the Supabase
tools, and confirm with --hashes. No redeploy of the function is needed for a guide change
(it re-reads the list every few minutes).
"""
import glob
import hashlib
import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "supabase/functions/ask-orbis/guide.md")
SPECIAL = {"everyone", "admin", "settings", "customise"}
# Views that are not sidebar items.
EXTRA_VIEWS = {"hires-active", "hires-all", "settings"}


def sidebar_keys():
    txt = open(os.path.join(ROOT, "js/08-chrome.js"), encoding="utf-8").read()
    block = txt[txt.index("const SB_ITEMS={"):txt.index("const DEFAULT_SB_LAYOUT")]
    return set(re.findall(r"^\s*'([a-z0-9-]+)':\{", block, re.M))


def norm(s):
    s = html.unescape(s)
    s = s.replace("\\'", "'").replace('\\"', '"').replace("’", "'").replace("‘", "'")
    s = s.replace(" ", " ")
    return re.sub(r"\s+", " ", s)


def app_text():
    files = [os.path.join(ROOT, f) for f in ("covase-platform.html", "client-portal.html", "welcome.html", "licence-check.html", "connect.html")]
    files += [f for f in sorted(glob.glob(os.path.join(ROOT, "js/*.js"))) if not f.endswith("orbis-orbits.js")]
    out = {}
    for f in files:
        out[os.path.relpath(f, ROOT)] = norm(open(f, encoding="utf-8").read())
    return out


def parse(md):
    topics, problems = [], []
    parts = re.split(r"^## ", md, flags=re.M)[1:]
    for part in parts:
        head, _, rest = part.partition("\n")
        if "|" not in head:
            problems.append(f"heading without '|': ## {head.strip()}")
            continue
        tid, title = [x.strip() for x in head.split("|", 1)]
        meta, body_lines, in_meta = {}, [], True
        for line in rest.split("\n"):
            m = re.match(r"^(needs|views|about):\s*(.*)$", line) if in_meta else None
            if m:
                meta[m.group(1)] = m.group(2).strip()
            elif in_meta and not line.strip() and len(meta) < 3:
                continue
            else:
                in_meta = False
                body_lines.append(line)
        body = "\n".join(body_lines).strip()
        split = lambda v: [x.strip() for x in (v or "").split(",") if x.strip() and not x.strip().startswith("(")]
        topics.append({"id": tid, "title": title, "needs": split(meta.get("needs")), "views": split(meta.get("views")),
                       "about": meta.get("about", ""), "body": body})
        for k in ("needs", "about"):
            if not meta.get(k):
                problems.append(f"{tid}: missing '{k}:' line")
    return topics, problems


def check(topics, problems, show_labels=False):
    keys = sidebar_keys()
    src = app_text()
    seen = set()
    for t in topics:
        tid = t["id"]
        if not re.fullmatch(r"[a-z0-9-]{2,40}", tid):
            problems.append(f"{tid}: topic id must be lower-case letters, digits and hyphens")
        if tid in seen:
            problems.append(f"{tid}: topic id used twice")
        seen.add(tid)
        for k in t["needs"]:
            if k not in keys and k not in SPECIAL:
                problems.append(f"{tid}: needs '{k}' is not a sidebar item or one of {sorted(SPECIAL)}")
        for v in t["views"]:
            if v not in keys and v not in EXTRA_VIEWS:
                problems.append(f"{tid}: view '{v}' is not a screen")
        if len(t["about"]) > 180:
            problems.append(f"{tid}: 'about' is {len(t['about'])} characters (max 180)")
        if len(t["body"]) < 200:
            problems.append(f"{tid}: body is very short")
        if "`" in t["body"] or "${" in t["body"]:
            problems.append(f"{tid}: body contains a backtick or '${{'")
        for bad in re.findall(r"\b(?:localStorage|Supabase|n8n|Edge Function|webhook|covase_[a-z_]+|[a-z]+[A-Z][a-zA-Z]+\(\))", t["body"]):
            problems.append(f"{tid}: internal term in the guide: {bad}")
        for label in sorted(set(re.findall(r"\*\*(.+?)\*\*", t["body"]))):
            want = norm(label).strip()
            hit = [f for f, txt in src.items() if want in txt]
            if show_labels:
                print(f"{tid:32} {label!r:50} {', '.join(hit[:3]) or 'NOT FOUND'}")
            if not hit:
                problems.append(f"{tid}: bold label not found on any screen: **{label}**")
    return problems


def sql_text(v):
    tag = "$g$"
    assert tag not in v
    return tag + v + tag


def sql_array(xs):
    return "ARRAY[" + ",".join("'" + x.replace("'", "''") + "'" for x in xs) + "]::text[]"


def topic_sql(t, sort):
    return ("insert into covase_help_topics (id, title, needs, views, about, body, sort, updated_at) values ("
            f"'{t['id']}', {sql_text(t['title'])}, {sql_array(t['needs'])}, {sql_array(t['views'])}, {sql_text(t['about'])},\n"
            f"{sql_text(t['body'])},\n{sort}, now())\n"
            "on conflict (id) do update set title=excluded.title, needs=excluded.needs, views=excluded.views, "
            "about=excluded.about, body=excluded.body, sort=excluded.sort, updated_at=now();\n")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    flags = {a for a in sys.argv[1:] if a.startswith("--")}
    md = open(SRC, encoding="utf-8").read()
    topics, problems = parse(md)
    problems = check(topics, problems, "--labels" in flags)
    quiet = flags & {"--sql", "--hashes", "--json"}
    if problems:
        print(f"{len(problems)} problem(s) in the guide:", file=sys.stderr)
        for p in problems:
            print("  - " + p, file=sys.stderr)
        sys.exit(1)
    if "--json" in flags:
        print(json.dumps(topics, ensure_ascii=False))
        return
    if "--hashes" in flags:
        for t in topics:
            print(t["id"], hashlib.md5(t["body"].encode("utf-8")).hexdigest(), len(t["body"]))
        return
    if "--sql" in flags:
        unknown = [a for a in args if a not in {t["id"] for t in topics}]
        if unknown:
            sys.exit("No such topic: " + ", ".join(unknown))
        for i, t in enumerate(topics):
            if not args or t["id"] in args:
                print(topic_sql(t, (i + 1) * 10))
        if not args:
            ids = ",".join("'" + t["id"] + "'" for t in topics)
            print(f"delete from covase_help_topics where id not in ({ids});")
        return
    words = sum(len(t["body"].split()) for t in topics)
    print(f"{len(topics)} topics, {words} words, {sum(len(t['body']) for t in topics)} characters")
    if not quiet:
        print("Guide is clean.")


if __name__ == "__main__":
    main()
