"""Tech news (RSS), story clustering, og:image backfill, and the launch radar (HF + GitHub)."""
import calendar
import concurrent.futures as cf
import datetime as dt
import hashlib
import html
import os
import re

import feedparser

from classify import plain
from sources import UTC, get_json, http

IMG_RE = re.compile(r"<img[^>]+src=[\"']([^\"']+)", re.I)
OG_RE = re.compile(r"<meta[^>]+(?:property|name)=[\"'](?:og:image|twitter:image)[\"'][^>]+content=[\"']([^\"']+)"
                   r"|<meta[^>]+content=[\"']([^\"']+)[\"'][^>]+(?:property|name)=[\"'](?:og:image|twitter:image)[\"']", re.I)
STOP = set("this that with from have will your their about into after over what when which while more than just been were "
           "they them these those says said could would should first launches launch new news update".split())


def _image(e) -> str | None:
    for m in (e.get("media_content") or []) + (e.get("media_thumbnail") or []):
        if m.get("url"):
            return m["url"]
    for l in e.get("links") or []:
        if l.get("rel") == "enclosure" and str(l.get("type", "")).startswith("image"):
            return l.get("href")
    body = (e.get("content") or [{}])[0].get("value") or e.get("summary") or ""
    m = IMG_RE.search(body)
    return html.unescape(m.group(1)) if m else None


def _og_image(url: str) -> str | None:
    try:
        page = http(url, headers={"Accept": "text/html"}, timeout=10, tries=1)[:300_000].decode("utf-8", "ignore")
        m = OG_RE.search(page)
        return html.unescape(m.group(1) or m.group(2)) if m else None
    except Exception:
        return None


def fetch_news(feeds: list[dict], days: int = 4, per_feed: int = 15) -> list[dict]:
    cutoff = dt.datetime.now(UTC) - dt.timedelta(days=days)
    items = []
    for f in feeds:
        try:
            parsed = feedparser.parse(http(f["url"], headers={"Accept": "application/rss+xml, application/xml, */*"}, tries=2))
        except Exception as e:
            print(f"  ! feed {f['name']}: {e}")
            continue
        n = 0
        for e in parsed.entries:
            t = e.get("published_parsed") or e.get("updated_parsed")
            when = dt.datetime.fromtimestamp(calendar.timegm(t), UTC) if t else None
            if not when or when < cutoff or not (e.get("link") or "").startswith(("https://", "http://")):
                continue
            items.append({
                "id": hashlib.sha1(e["link"].encode()).hexdigest()[:12], "title": plain(e.get("title")), "url": e["link"],
                "source": f["name"], "section": f["section"], "image": _image(e), "published": when.isoformat(),
                "excerpt": plain(e.get("summary"))[:400], "also": []})
            n += 1
            if n >= per_feed:
                break
    items.sort(key=lambda x: x["published"], reverse=True)
    items = cluster(items)
    missing = [i for i in items if not i["image"]][:80]
    with cf.ThreadPoolExecutor(12) as ex:
        for i, img in zip(missing, ex.map(lambda i: _og_image(i["url"]), missing)):
            i["image"] = img
    return items


def _tokens(title: str) -> set[str]:
    return {w for w in re.findall(r"[a-z0-9]{4,}", title.lower()) if w not in STOP}


def cluster(items: list[dict]) -> list[dict]:
    """Same story from several outlets -> one card listing every source (newest item leads)."""
    leaders: list[tuple[dict, set[str]]] = []
    for it in items:
        tk = _tokens(it["title"])
        for lead, ltk in leaders:
            shared = tk & ltk
            if len(shared) >= 3 and len(shared) / max(1, len(tk | ltk)) >= 0.34:
                if it["source"] != lead["source"] and it["source"] not in lead["also"]:
                    lead["also"].append(it["source"])
                if not lead["image"]:
                    lead["image"] = it["image"]
                break
        else:
            leaders.append((it, tk))
    return [l for l, _ in leaders]


def fetch_radar() -> dict:
    radar = {"models": [], "repos": []}
    try:
        for m in get_json("https://huggingface.co/api/models?sort=trendingScore&direction=-1&limit=12"):
            radar["models"].append({"id": m["id"], "likes": m.get("likes", 0), "downloads": m.get("downloads", 0),
                                    "task": m.get("pipeline_tag"), "url": f"https://huggingface.co/{m['id']}"})
    except Exception as e:
        print(f"  ! huggingface: {e}")
    try:
        since = (dt.date.today() - dt.timedelta(days=7)).isoformat()
        tok = os.getenv("GITHUB_TOKEN")  # set automatically inside GitHub Actions; raises the rate limit
        d = get_json(f"https://api.github.com/search/repositories?q=created:%3E{since}&sort=stars&order=desc&per_page=12",
                     headers={"Accept": "application/vnd.github+json", **({"Authorization": f"Bearer {tok}"} if tok else {})})
        for r in d.get("items", []):
            radar["repos"].append({"name": r["full_name"], "desc": (r.get("description") or "")[:160], "stars": r["stargazers_count"],
                                   "lang": r.get("language"), "url": r["html_url"]})
    except Exception as e:
        print(f"  ! github: {e}")
    return radar
