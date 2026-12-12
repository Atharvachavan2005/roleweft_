"""Fetchers. Each returns a list of raw jobs in one shape:

{source, trust, company, title, url, apply_url, loc_text, remote, restrictions, posted, desc, logo, easy_apply, salary, native_id}
Public endpoints. The scheduled pipeline never uses personal account sessions.
"""
import datetime as dt
import json
import os
import re
import time
import threading
import urllib.error
import urllib.parse
import urllib.request

from classify import plain

UTC = dt.timezone.utc
UA = "Roleweft/1.0 (+https://roleweft.pages.dev/)"
_HOST_LOCKS = {}
_PAUSED = set()
_LAST = {}
_LOCK = threading.Lock()


def http(url: str, data=None, headers: dict | None = None, timeout: int = 30, tries: int = 3) -> bytes:
    host = urllib.parse.urlsplit(url).hostname
    if not host or not url.startswith("https://"):
        raise ValueError("HTTPS required")
    with _LOCK:
        gate = _HOST_LOCKS.setdefault(host, threading.Lock())
    with gate:
        if host in _PAUSED:
            raise RuntimeError(f"{host} paused after a rate limit or access denial")
        wait = _LAST.get(host, 0) + 1 - time.monotonic()
        if wait > 0:
            time.sleep(wait)
        try:
            return _request(url, data, headers, timeout, tries)
        except urllib.error.HTTPError as e:
            if e.code in (401, 403, 429):
                _PAUSED.add(host)
            raise
        finally:
            _LAST[host] = time.monotonic()


def _request(url, data, headers, timeout, tries):
    body = json.dumps(data).encode() if data is not None else None
    h = {"User-Agent": UA, "Accept": "application/json, */*"}
    if body:
        h["Content-Type"] = "application/json"
    h.update(headers or {})
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=h), timeout=timeout) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            if e.code in (500, 502, 503, 504) and i < tries - 1:
                time.sleep(4 * (i + 1) ** 2)
                continue
            raise
        except (urllib.error.URLError, TimeoutError, ConnectionError):
            if i < tries - 1:
                time.sleep(3)
                continue
            raise


def get_json(url: str, **kw):
    return json.loads(http(url, **kw))


def iso(v) -> dt.datetime | None:
    """Parse the many date shapes sources use -> aware UTC datetime."""
    if v in (None, ""):
        return None
    try:
        if isinstance(v, (int, float)):
            return dt.datetime.fromtimestamp(v / 1000 if v > 1e11 else v, UTC)
        s = str(v).strip().replace("Z", "+00:00")
        d = dt.datetime.fromisoformat(s if "T" in s or "+" in s else s.replace(" ", "T"))
        return d if d.tzinfo else d.replace(tzinfo=UTC)
    except ValueError:
        return None


def job(**kw) -> dict:
    base = dict(trust="verified", apply_url=None, remote=False, restrictions=None, posted=None, desc="", logo=None,
                easy_apply=False, salary=None, day_only=False)
    base.update(kw)
    return base


# ---------- company ATS (verified: straight from the company's own hiring system) ----------

def greenhouse(c: dict) -> list[dict]:
    d = get_json(f"https://boards-api.greenhouse.io/v1/boards/{c['slug']}/jobs?content=true")
    out = []
    for j in d.get("jobs", []):
        loc = (j.get("location") or {}).get("name") or ""
        offices = ", ".join(o.get("name", "") for o in j.get("offices") or [])
        out.append(job(source="Greenhouse", company=c["name"], title=j["title"].strip(), url=j["absolute_url"],
                       loc_text=f"{loc} | {offices}", posted=iso(j.get("first_published")),
                       desc=plain(j.get("content")), native_id=f"gh:{c['slug']}:{j['id']}"))
    return out


def lever(c: dict) -> list[dict]:
    d = get_json(f"https://api.lever.co/v0/postings/{c['slug']}?mode=json")
    out = []
    for j in d:
        cat = j.get("categories") or {}
        locs = cat.get("allLocations") or [cat.get("location") or ""]
        loc = " / ".join(locs) + (" India" if j.get("country") == "IN" else "")
        lists = " ".join(f"{x.get('text', '')}: {plain(x.get('content'))}" for x in j.get("lists") or [])
        out.append(job(source="Lever", company=c["name"], title=j["text"].strip(), url=j["hostedUrl"],
                       loc_text=loc, remote=j.get("workplaceType") == "remote", posted=iso(j.get("createdAt")),
                       desc=f"{j.get('descriptionPlain') or ''} {lists}".strip(), native_id=f"lv:{c['slug']}:{j['id']}"))
    return out


def ashby(c: dict) -> list[dict]:
    d = get_json(f"https://api.ashbyhq.com/posting-api/job-board/{c['slug']}?includeCompensation=true")
    out = []
    for j in d.get("jobs", []):
        if j.get("isListed") is False:
            continue
        locs = [j.get("location") or ""] + [s.get("location", "") for s in j.get("secondaryLocations") or []]
        country = ((j.get("address") or {}).get("postalAddress") or {}).get("addressCountry") or ""
        comp = (j.get("compensation") or {}).get("compensationTierSummary")
        out.append(job(source="Ashby", company=c["name"], title=j["title"].strip(), url=j["jobUrl"],
                       apply_url=j.get("applyUrl"), loc_text=" / ".join(locs) + f" {country}",
                       remote=bool(j.get("isRemote")) or j.get("workplaceType") == "Remote",
                       posted=iso(j.get("publishedAt")), desc=j.get("descriptionPlain") or plain(j.get("descriptionHtml")),
                       salary=comp, native_id=f"ab:{c['slug']}:{j['id']}"))
    return out


POSTED_ON = re.compile(r"(\d+)\+?\s+days?", re.I)
DETAILS: dict = {}          # job key -> {desc, posted, loc}; run.py loads/saves it so each job page is fetched once
LIVE_DETAILS: set = set()   # keys still listed this run (the rest are pruned from the cache)
DETAIL_BUDGET = [400]       # max detail requests per run (first run is slow, later runs only fetch new jobs)
THROTTLED: set = set()      # sources that answered 429 this run


def _detail(source: str, key: str, fetch) -> dict | None:
    LIVE_DETAILS.add(key)
    if key not in DETAILS and DETAIL_BUDGET[0] > 0 and source not in THROTTLED:
        DETAIL_BUDGET[0] -= 1
        try:
            DETAILS[key] = fetch()
        except urllib.error.HTTPError as e:
            if e.code == 429:  # circuit breaker: stop asking this source, finish tomorrow
                print(f"  ~ {source} throttling; remaining details next run")
                THROTTLED.add(source)
            return None
        except Exception:
            return None
        time.sleep(1.5 if source == "Workday" else 0.3)
    return DETAILS.get(key)


def workday(c: dict) -> list[dict]:
    """Big MNCs. Workday rate-limits hard, so this is called sequentially with pauses."""
    base = f"https://{c['slug']}.wd{c['wd']}.myworkdayjobs.com"
    out, now = [], dt.datetime.now(UTC)

    def fetch_detail(path):
        info = get_json(f"{base}/wday/cxs/{c['slug']}/{c['site']}{path}", tries=1, timeout=20).get("jobPostingInfo") or {}
        return {"desc": plain(info.get("jobDescription"))[:4000], "posted": info.get("startDate"), "loc": info.get("location") or ""}

    for offset in range(0, 100, 20):  # shortcut: first 100 India matches per company; raise if a company has more
        d = get_json(f"{base}/wday/cxs/{c['slug']}/{c['site']}/jobs",
                     data={"appliedFacets": {}, "limit": 20, "offset": offset, "searchText": "India"})
        posts = d.get("jobPostings", [])
        for j in posts:
            p = (j.get("postedOn") or "").lower()
            days = 0 if "today" in p else 1 if "yesterday" in p else int(m.group(1)) if (m := POSTED_ON.search(p)) else None
            loc = j.get("locationsText") or ""
            path = j["externalPath"]
            detail = _detail("Workday", f"wd:{c['slug']}{path}", lambda: fetch_detail(path)) or {}
            if re.match(r"\d+ locations", loc, re.I):
                loc = detail.get("loc") or "India (multiple locations)"  # searched for India, so one location is in India
            posted = iso(detail.get("posted")) or (now - dt.timedelta(days=days) if days is not None else None)
            out.append(job(source="Workday", company=c["name"], title=j["title"].strip(),
                           url=f"{base}/en-US/{c['site']}{path}", loc_text=f"{loc} {j.get('remoteType') or ''}",
                           posted=posted, desc=detail.get("desc", ""), day_only=True,  # Workday only gives dates
                           native_id=f"wd:{c['slug']}:{path}"))
        if len(posts) < 20:
            break
        time.sleep(2)
    return out


def smartrecruiters(c: dict) -> list[dict]:
    """Mid-size companies (Swiggy, Freshworks, Wise...). India postings only, details fetched once per job."""
    out = []
    for offset in range(0, 300, 100):
        d = get_json(f"https://api.smartrecruiters.com/v1/companies/{c['slug']}/postings?limit=100&offset={offset}&country=in")
        for j in d.get("content", []):
            loc = j.get("location") or {}
            ref = j.get("ref")

            def fetch_detail(ref=ref):
                sec = (get_json(ref, tries=1).get("jobAd") or {}).get("sections") or {}
                text = " ".join(plain((sec.get(k) or {}).get("text")) for k in ("jobDescription", "qualifications", "additionalInformation"))
                return {"desc": text[:4000]}

            detail = (_detail("SmartRecruiters", f"sr:{j['id']}", fetch_detail) if ref else None) or {}
            out.append(job(source="SmartRecruiters", company=c["name"], title=j["name"].strip(),
                           url=f"https://jobs.smartrecruiters.com/{c['slug']}/{j['id']}",
                           loc_text=f"{loc.get('city') or ''}, {loc.get('region') or ''}, India{' Remote' if loc.get('remote') else ''}",
                           remote=bool(loc.get("remote")), posted=iso(j.get("releasedDate")), desc=detail.get("desc", ""),
                           native_id=f"sr:{c['slug']}:{j['id']}"))
        if len(d.get("content", [])) < 100:
            break
    return out


AMAZON_CATS = "".join(f"&category%5B%5D={c}" for c in (
    "software-development", "machine-learning-science", "data-science", "solutions-architect", "systems-quality-security-engineering"))


def amazon(c: dict) -> list[dict]:
    """Amazon's own public job search, India only, tech categories, newest first."""
    out = []
    for offset in range(0, 300, 100):
        d = get_json(f"https://www.amazon.jobs/en/search.json?normalized_country_code%5B%5D=IND&result_limit=100"
                     f"&offset={offset}&sort=recent{AMAZON_CATS}")
        for j in d.get("jobs", []):
            try:
                posted = dt.datetime.strptime(j["posted_date"], "%B %d, %Y").replace(tzinfo=UTC)
            except (KeyError, ValueError):
                posted = None
            desc = plain(f"{j.get('description', '')} Basic qualifications: {j.get('basic_qualifications', '')} "
                         f"Preferred: {j.get('preferred_qualifications', '')}")
            out.append(job(source="Amazon Jobs", company="Amazon", title=j["title"].strip(),
                           url=f"https://www.amazon.jobs{j['job_path']}", loc_text=j.get("normalized_location") or "India",
                           posted=posted, day_only=True, desc=desc, native_id=f"amzn:{j.get('id_icims') or j['job_path']}"))
        if len(d.get("jobs", [])) < 100:
            break
        time.sleep(1)
    return out


ATS = {"greenhouse": greenhouse, "lever": lever, "ashby": ashby, "workday": workday,
       "smartrecruiters": smartrecruiters, "amazon": amazon}


# ---------- remote job boards (board: an aggregator, scam-checked) ----------

def himalayas(pages: int = 10) -> list[dict]:
    out, seen = [], set()
    for page in range(1, pages + 1):
        d = get_json(f"https://himalayas.app/jobs/api/search?country=IN&sort=recent&page={page}")
        jobs = d.get("jobs") or []
        for j in jobs:
            if j["guid"] in seen:
                continue
            seen.add(j["guid"])
            sal = None
            if j.get("minSalary") and j.get("currency"):
                sal = f"{j['currency']} {j['minSalary']:,}–{j.get('maxSalary') or j['minSalary']:,} / {j.get('salaryPeriod', 'year')}"
            out.append(job(source="Himalayas", trust="board", company=j["companyName"], title=j["title"].strip(),
                           url=j["applicationLink"], loc_text="Remote " + ", ".join(j.get("locationRestrictions") or ["Worldwide"]),
                           remote=True, restrictions=j.get("locationRestrictions") or [], posted=iso(j.get("pubDate")),
                           desc=plain(j.get("description")), logo=j.get("companyLogo") or None, salary=sal,
                           native_id=f"hm:{j['guid']}"))
        if not jobs:
            break
        time.sleep(1)
    return out


def remotive() -> list[dict]:
    d = get_json("https://remotive.com/api/remote-jobs?limit=400")  # Remotive asks for max ~4 calls/day: we make 1
    return [job(source="Remotive", trust="board", company=j["company_name"], title=j["title"].strip(), url=j["url"],
                loc_text="Remote " + (j.get("candidate_required_location") or ""), remote=True,
                posted=iso(j.get("publication_date")), desc=plain(j.get("description")),
                logo=j.get("company_logo") or None, salary=j.get("salary") or None, native_id=f"rm:{j['id']}")
            for j in d.get("jobs", [])]


def jobicy() -> list[dict]:
    out = []
    for geo in ("apac", "anywhere"):
        try:
            d = get_json(f"https://jobicy.com/api/v2/remote-jobs?count=100&geo={geo}")
        except Exception:
            continue
        out += [job(source="Jobicy", trust="board", company=j["companyName"], title=plain(j["jobTitle"]), url=j["url"],
                    loc_text="Remote " + (j.get("jobGeo") or ""), remote=True, posted=iso(j.get("pubDate")),
                    desc=plain(j.get("jobDescription")), logo=j.get("companyLogo") or None, native_id=f"jc:{j['id']}")
                for j in d.get("jobs", [])]
    return out


# ---------- LinkedIn via Apify (runs on Apify's servers; nothing touches your account or IP) ----------

APIFY_ACTOR = os.getenv("APIFY_LINKEDIN_ACTOR", "curious_coder~linkedin-jobs-scraper")


def linkedin(searches: list[dict], per_search: int) -> list[dict]:
    token = os.getenv("APIFY_TOKEN")
    if not token:
        return []
    out = []
    for s in searches:
        url = (f"https://api.apify.com/v2/acts/{APIFY_ACTOR}/run-sync-get-dataset-items"
               f"?maxItems={per_search}&timeout=240")
        try:
            items = get_json(url, headers={"Authorization": f"Bearer {token}"}, timeout=300, tries=1, data={
                "keywords": s["keywords"], "location": s.get("location", "India"), "datePosted": "past24Hours",
                "limitPerSource": per_search, "scrapeCompany": False})
        except Exception as e:
            print(f"  ! linkedin '{s['keywords']}': {e}")
            continue
        for j in items:
            apply = j.get("applyUrl") or None
            out.append(job(source="LinkedIn", trust="board", company=j.get("companyName") or "", title=(j.get("title") or "").strip(),
                           url=j.get("link") or apply, apply_url=apply, loc_text=j.get("location") or "",
                           posted=iso(j.get("postedAt")), desc=j.get("descriptionText") or plain(j.get("descriptionHtml")),
                           logo=j.get("companyLogo") or None, salary=(j.get("salaryInfo") or [None])[0] if isinstance(j.get("salaryInfo"), list) else None,
                           # shortcut: no external applyUrl is how this actor marks LinkedIn-hosted (Easy Apply) jobs
                           easy_apply=not apply, native_id=f"li:{j.get('id') or j.get('link')}"))
    return out


# ---------- logos: company name -> website domain (so every company gets a logo) ----------

LEGAL = re.compile(r"\(.*?\)|\b(private|pvt|limited|ltd|inc|llc|gmbh|corp(oration)?|technologies|technology|india|global|careers?)\b\.?", re.I)


SUFFIXES = {"ai", "hq", "io", "app", "inc", "labs", "co", "tech", "group", "health", "software"}


def company_domain(name: str) -> str | None:
    """Look the company up in Clearbit's free name-suggest API; accept only a confident name match."""
    clean = re.sub(r"\s+", " ", LEGAL.sub(" ", name)).strip(" ,.-") or name
    want = re.sub(r"[^a-z0-9]", "", clean.lower())
    try:
        hits = get_json(f"https://autocomplete.clearbit.com/v1/companies/suggest?query={urllib.parse.quote(clean)}", tries=1, timeout=10)
    except Exception:
        return None
    for h in hits[:3]:
        got = re.sub(r"[^a-z0-9]", "", (h.get("name") or "").lower())
        # exact name, or differing only by a short suffix ("Featherless" vs "Featherless AI"); "Lifted Trucks" != "Lifted"
        short, long_ = sorted((got, want), key=len)
        if got and (got == want or (long_.startswith(short) and long_[len(short):] in SUFFIXES)):
            return h.get("domain")
    # shortcut: identical names can still collide (two companies called "Weekday"); add "domain" in companies.json to pin one
    return None


def favicon(domain: str | None) -> str | None:
    return f"https://www.google.com/s2/favicons?domain={domain}&sz=128" if domain else None


# ---------- discovery helpers ----------

def greenhouse_board_name(slug: str) -> str | None:
    try:
        return get_json(f"https://boards-api.greenhouse.io/v1/boards/{slug}", tries=1).get("name")
    except Exception:
        return None


def has_jobs(ats: str, slug: str) -> bool:
    url = {"lever": f"https://api.lever.co/v0/postings/{slug}?mode=json&limit=1",
           "ashby": f"https://api.ashbyhq.com/posting-api/job-board/{slug}"}[ats]
    try:
        d = get_json(url, tries=1)
        return bool(d if isinstance(d, list) else d.get("jobs"))
    except Exception:
        return False
