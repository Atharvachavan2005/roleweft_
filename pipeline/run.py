"""Daily pipeline: fetch -> classify -> discover companies -> enrich -> write web/public/data/*.json

    python pipeline/run.py               # full run
    python pipeline/run.py --no-llm      # skip summaries (fast check)
"""
import collections
import concurrent.futures as cf
import datetime as dt
import hashlib
import json
import re
import sys
import os
import time
from pathlib import Path

# load ../.env before llm.py reads its settings (real environment variables win)
_env = Path(__file__).resolve().parent.parent / ".env"
if _env.exists():
    for line in _env.read_text("utf-8").splitlines():
        k, sep, v = line.partition("=")
        if sep and not k.strip().startswith("#") and v.strip():
            os.environ.setdefault(k.strip(), v.strip())

if "--no-llm" in sys.argv:
    os.environ["LLM_PROVIDER"] = "off"

import classify as C  # noqa: E402
import sources as S
from llm import LLM
from news import fetch_news, fetch_radar

ROOT = Path(__file__).resolve().parent
STATE = ROOT / "state"
OUT = ROOT.parent / "web" / "public" / "data"
CFG = json.loads((ROOT / "config.json").read_text("utf-8"))
NOW = dt.datetime.now(S.UTC)


def load(name: str, default):
    p = STATE / name
    return json.loads(p.read_text("utf-8")) if p.exists() else default


def save(path: Path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")  # write-then-rename so the site never reads a half-written file
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), "utf-8")
    tmp.replace(path)


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (s or "").lower())


def ckey(c: dict) -> str:
    return f"{c['ats']}:{c['slug'].lower()}"


# ---------- 1. fetch ----------

def fetch_companies(companies: list[dict], misses: dict) -> tuple[list[dict], list]:
    weekly_retry = NOW.weekday() == 6
    active = [c for c in companies if misses.get(ckey(c), 0) < 5 or weekly_retry]
    raw, fast = [], [c for c in active if c["ats"] != "workday"]

    def one(c):
        try:
            return c, S.ATS[c["ats"]](c), None
        except Exception as e:
            return c, [], e

    with cf.ThreadPoolExecutor(12) as ex:
        results = list(ex.map(one, fast))
    print(f"  Fetched {len(results)} company feeds. Starting Workday.", flush=True)
    for c in (c for c in active if c["ats"] == "workday"):  # Workday blocks parallel calls
        print(f"  Checking {c['name']}", flush=True)
        results.append(one(c))
        time.sleep(2)
    for c, jobs, err in results:
        if err:
            print(f"  ! {c['name']} ({c['ats']}): {str(err)[:80]}")
        for j in jobs:
            j["domain"], j["tier"] = c.get("domain"), c.get("tier")
        raw += jobs
    return raw, results


def fetch_boards() -> list[dict]:
    raw = []
    for name, fn in (("Himalayas", lambda: S.himalayas(CFG["himalayas_pages"])), ("Remotive", S.remotive), ("Jobicy", S.jobicy),
                     ("LinkedIn", lambda: S.linkedin(CFG["linkedin"]["searches"], CFG["linkedin"]["per_search"]))):
        try:
            got = fn()
            print(f"  {name}: {len(got)} raw")
            raw += got
        except Exception as e:
            print(f"  ! {name}: {str(e)[:100]}")
    return raw


# ---------- 2. classify + filter + dedupe ----------

def build(raw: list[dict], seen: dict, first_run: bool) -> list[dict]:
    cutoff = NOW - dt.timedelta(days=CFG["keep_days"])
    jobs, dropped = {}, collections.Counter()
    for r in sorted(raw, key=lambda r: r["trust"] != "verified"):  # verified copies win duplicates
        if not (r.get("url") or "").startswith(("https://", "http://")):
            continue
        cat = C.role(r["title"])
        if not cat:
            dropped["not tech"] += 1
            continue
        loc = C.location(r["loc_text"], r["remote"], r["restrictions"])
        if not C.keep_location(loc):
            dropped["location"] += 1
            continue
        if r["trust"] == "board" and C.suspicious(r["company"], f"{r['title']} {r['desc'][:4000]}"):
            dropped["suspicious"] += 1
            continue
        jid = hashlib.sha1(r["native_id"].encode()).hexdigest()[:12]
        # "" = was already open when we started tracking, so its age is unknown (never shown as new)
        first_seen = seen.setdefault(jid, "" if first_run else NOW.isoformat())
        est = r["posted"] is None
        posted = r["posted"] or S.iso(first_seen) or cutoff + dt.timedelta(days=1)
        if posted > NOW:
            posted = NOW
        if posted < cutoff:
            dropped["stale"] += 1
            continue
        dkey = f"{norm(r['company'])}|{norm(r['title'])}|{loc['city'] or loc['mode']}"
        if dkey in jobs:
            dropped["duplicate"] += 1
            continue
        logo = r["logo"] or S.favicon(r.get("domain"))
        jobs[dkey] = {
            "id": jid, "title": r["title"], "company": r["company"].strip(), "logo": logo, "url": r["url"],
            "source": r["source"], "trust": r["trust"], "city": loc["city"], "mode": loc["mode"],
            "remote_india": loc["remote_india"], "category": cat, "level": C.level(r["title"]),
            "skills": C.skills(r["title"], r["desc"]), "years": C.years(r["desc"]), "posted": posted.isoformat(), "est": est, "day": r["day_only"], "tier": r.get("tier"),
            "salary": r["salary"], "easy_apply": r["easy_apply"], "summary": C.first_sentences(r["desc"]) if r["desc"] else None,
            "highlights": [], "desc": r["desc"][:1200], "loc_text": r["loc_text"][:200],
            "_apply": r["apply_url"], "_full": r["desc"],
        }
    print(f"  kept {len(jobs)} | dropped {dict(dropped)}")
    return list(jobs.values())


# ---------- 3. discovery: new companies from apply links + company names ----------

ATS_URL = [
    ("greenhouse", re.compile(r"(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io/(?:embed/job_app\?for=)?([\w-]+)", re.I)),
    ("lever", re.compile(r"jobs\.lever\.co/([\w.-]+)", re.I)),
    ("ashby", re.compile(r"jobs\.ashbyhq\.com/([\w.%-]+)", re.I)),
    ("workday", re.compile(r"([\w-]+)\.wd(\d+)\.myworkdayjobs\.com/(?:[a-z]{2}-[A-Z]{2}/)?([\w-]+)", re.I)),
]
NOT_SLUGS = {"embed", "v1", "api", "jobs", "careers", "job_app", "wday", "en-us"}


def discover(raw: list[dict], companies: list[dict], probed: list[str]) -> list[dict]:
    known = {ckey(c) for c in companies}
    known_names = {norm(c["name"]) for c in companies}
    new: dict[str, dict] = {}
    for r in raw:
        if r["trust"] == "verified":
            continue
        text = " ".join(filter(None, [r["url"], r.get("apply_url"), r["desc"][:20000]]))
        for ats, rx in ATS_URL:
            for m in rx.finditer(text):
                slug = m.group(1).rstrip(".-")
                if not slug or slug.lower() in NOT_SLUGS:
                    continue
                c = {"name": r["company"].strip(), "ats": ats, "slug": slug, "via": r["source"], "found": NOW.date().isoformat(), "tier": "Mid-size & startups"}
                if ats == "workday":
                    c.update(wd=int(m.group(2)), site=m.group(3))
                if ckey(c) not in known:
                    new[ckey(c)] = c
    # probe company names we keep seeing on boards (capped, each name tried once ever)
    names = [r["company"] for r in raw if r["trust"] == "board" and r["company"]]
    tried, budget = set(probed), 40
    for name in dict.fromkeys(names):
        n = norm(name)
        if budget <= 0 or len(n) < 4 or n in tried or n in known_names:
            continue
        tried.add(n)
        probed.append(n)
        budget -= 1
        board = S.greenhouse_board_name(n)
        if board and norm(board) == n:
            new.setdefault(f"greenhouse:{n}", {"name": name, "ats": "greenhouse", "slug": n, "via": "name", "found": NOW.date().isoformat(), "tier": "Mid-size & startups"})
            continue
        for ats in ("ashby", "lever"):
            if len(n) >= 5 and S.has_jobs(ats, n):  # shortcut: short slugs collide with other companies, so need >= 5 chars
                new.setdefault(f"{ats}:{n}", {"name": name, "ats": ats, "slug": n, "via": "name", "found": NOW.date().isoformat(), "tier": "Mid-size & startups"})
                break
    found = [c for k, c in new.items() if k not in known]
    for c in found:
        print(f"  + discovered {c['name']} on {c['ats']} ({c['slug']})")
    return found


# ---------- 3b. logos for every company ----------

def fill_logos(jobs: list[dict], companies: list[dict], domains: dict, budget: int = 120):
    """Jobs without a logo get one from the company's website (name -> domain via Clearbit, cached forever)."""
    tracked = {c["name"]: c for c in companies}
    for j in jobs:
        if j["logo"]:
            continue
        name = j["company"]
        if tracked.get(name, {}).get("domain"):  # a pinned/known domain wins (also for board copies of tracked companies)
            j["logo"] = S.favicon(tracked[name]["domain"])
            continue
        if name not in domains and budget > 0:
            budget -= 1
            domains[name] = S.company_domain(name) or ""
        dom = domains.get(name) or None
        if dom:
            j["logo"] = S.favicon(dom)
            if name in tracked and not tracked[name].get("domain"):
                tracked[name]["domain"] = dom  # remembered in companies.json too


# ---------- 4. enrich ----------

def enrich(jobs: list[dict], news: list[dict], llm: LLM):
    budget = CFG["llm"]["max_jobs"]
    # unclear-remote jobs first (the answer decides whether they stay), then newest
    order = sorted(jobs, key=lambda j: (j["remote_india"] == "check", j["posted"]), reverse=True)
    for j in order:
        if f"job:{j['id']}" not in llm.cache:
            if budget <= 0 or not llm.providers:
                continue
            budget -= 1
        out = llm.job({**j, "desc": j["_full"]}) if j["_full"] else None
        if out:
            j["summary"], j["highlights"] = out["summary"], out["highlights"]
            if j["remote_india"] == "check" and out["remote_india"] != "unclear":
                j["remote_india"] = out["remote_india"]
    nb = CFG["llm"]["max_news"]
    for n in news:
        if f"news:{n['id']}" not in llm.cache:
            if nb <= 0 or not llm.providers:
                continue
            nb -= 1
        out = llm.news(n)
        n["summary"], n["why"], n["tag"] = (out or {}).get("summary"), (out or {}).get("why"), (out or {}).get("tag")


# ---------- 5. insights ----------

def insights(jobs: list[dict], history: list[dict], companies_total: int) -> tuple[list, dict]:
    day = NOW.date().isoformat()
    cats = collections.Counter(j["category"] for j in jobs)
    week_ago = next((h for h in reversed(history) if h["date"] <= (NOW.date() - dt.timedelta(days=7)).isoformat()), None)
    history = [h for h in history if h["date"] != day] + [{"date": day, "total": len(jobs), "cats": dict(cats)}]
    history = history[-60:]

    def delta(name, n):
        if not week_ago or not week_ago["cats"].get(name):
            return None
        return round(100 * (n - week_ago["cats"][name]) / week_ago["cats"][name])

    comp = collections.Counter(j["company"] for j in jobs)
    logos = {j["company"]: j["logo"] for j in jobs if j["logo"]}
    day_ago = (NOW - dt.timedelta(hours=24)).isoformat()
    return history, {
        "generated_at": NOW.isoformat(),
        "totals": {"jobs": len(jobs), "companies": len(comp), "tracked_companies": companies_total,
                   "new_24h": sum(j["posted"] >= day_ago for j in jobs),
                   "remote_india": sum(j["remote_india"] == "yes" for j in jobs),
                   "verified": sum(j["trust"] == "verified" for j in jobs)},
        "by_category": [{"name": k, "count": v, "delta": delta(k, v)} for k, v in cats.most_common()],
        "by_city": [{"name": k, "count": v} for k, v in collections.Counter(j["city"] or ("Remote" if j["mode"] == "Remote" else "India")
                                                                          for j in jobs).most_common(10)],
        "top_companies": [{"name": k, "count": v, "logo": logos.get(k)} for k, v in comp.most_common(12)],
        "top_skills": [{"name": k, "count": v} for k, v in collections.Counter(s for j in jobs for s in j["skills"]).most_common(15)],
        "sources": dict(collections.Counter(j["source"] for j in jobs)),
        "by_tier": [{"name": k, "count": v} for k, v in collections.Counter(j["tier"] for j in jobs if j["tier"]).most_common()],
        "history": [{"date": h["date"], "total": h["total"]} for h in history],
    }


# ---------- main ----------

def check_volume(jobs, previous):
    if not jobs or len(jobs) < previous * 0.5:
        raise RuntimeError(f"Only {len(jobs)} jobs vs {previous} previously. Keeping last snapshot.")


def main():
    t0 = time.time()
    use_llm = "--no-llm" not in sys.argv
    companies = json.loads((ROOT / "companies.json").read_text("utf-8"))
    seen, misses = load("seen.json", {}), load("misses.json", {})
    probed, history = load("probed.json", []), load("history.json", [])
    domains = load("domains.json", {})  # company name -> website domain ("" = looked up, none found)
    S.DETAILS.update(load("details_cache.json", {}))

    print(f"[1/5] fetching {len(companies)} companies + boards")
    raw, results = fetch_companies(companies, misses)
    raw += fetch_boards()
    print(f"  {len(raw)} raw jobs")

    print("[2/5] classifying")
    jobs = build(raw, seen, first_run=not seen)
    prior = OUT / "meta.json"
    previous = json.loads(prior.read_text("utf-8"))["totals"]["jobs"] if prior.exists() else 0
    check_volume(jobs, previous)
    kept_by_company = collections.Counter(j["company"] for j in jobs)
    for c, got, err in results:  # companies that keep failing or never have India/remote roles get rested
        misses[ckey(c)] = 0 if (not err and kept_by_company[c["name"]]) else misses.get(ckey(c), 0) + 1

    print("[3/5] discovering companies")
    found = discover(raw, companies, probed)
    if found:
        companies += found
        (ROOT / "companies.json").write_text(json.dumps(companies, ensure_ascii=False, indent=1), "utf-8")

    print("[4/5] news + radar")
    news = fetch_news(CFG["feeds"])
    radar = fetch_radar()
    print(f"  {len(news)} stories, {len(radar['models'])} models, {len(radar['repos'])} repos")

    llm = LLM(STATE / "llm_cache.json")
    if not use_llm:
        llm.providers = []
    print(f"[5/5] enriching with {llm.providers or 'rules only'}")
    enrich(jobs, news, llm)
    # keep answers for every live job, including the ones the LLM rules out below, so they're never re-asked
    llm.save({f"job:{j['id']}" for j in jobs} | {f"news:{n['id']}" for n in news})
    jobs = [j for j in jobs if j["remote_india"] != "no"]  # the LLM can rule out 'Remote' roles closed to India

    check_volume(jobs, previous)
    for j in jobs:
        j.pop("_apply"), j.pop("_full")
    fill_logos(jobs, companies, domains)
    jobs.sort(key=lambda j: j["posted"], reverse=True)
    history, meta = insights(jobs, history, len(companies))
    meta["llm"] = llm.used
    meta["unavailable_companies"] = sorted(c["name"] for c, _, error in results if error)
    live = {j["id"] for j in jobs}
    # keep first-sighting times for a while even if a feed hiccups, so a job never looks new twice
    keep_after = NOW - dt.timedelta(days=CFG["keep_days"] + 15)
    seen = {k: v for k, v in seen.items() if (S.iso(v) and S.iso(v) > keep_after) or (not v and k in live)}

    (ROOT / "companies.json").write_text(json.dumps(companies, ensure_ascii=False, indent=1), "utf-8")
    save(OUT / "jobs.json", jobs)
    if news or not (OUT / "news.json").exists():
        save(OUT / "news.json", {"stories": news, "radar": radar})
    save(OUT / "meta.json", meta)
    details = {k: v for k, v in S.DETAILS.items() if k in S.LIVE_DETAILS}
    for name, data in (("seen.json", seen), ("misses.json", misses), ("probed.json", probed), ("history.json", history),
                       ("details_cache.json", details), ("domains.json", domains)):
        save(STATE / name, data)
    print(f"done in {time.time() - t0:.0f}s: {len(jobs)} jobs, {len(news)} stories, "
          f"{meta['totals']['new_24h']} new in 24h, LLM calls {llm.used}")


if __name__ == "__main__":
    main()
