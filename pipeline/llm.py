"""LLM layer: Gemma via the free Gemini API -> local Ollama -> off.

Every answer is cached by item id, so an item is only ever sent to a model once.
Pages never call an LLM: all of this happens in the daily pipeline.
"""
import json
import os
import re
import time
import urllib.error
import urllib.request
from pathlib import Path

GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemma-4-26b-a4b-it")
OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.1")
MODE = os.getenv("LLM_PROVIDER", "off")  # auto | gemini | ollama | off

JOB_SCHEMA = {"type": "object", "required": ["summary", "highlights", "remote_india"], "properties": {
    "summary": {"type": "string"}, "highlights": {"type": "array", "items": {"type": "string"}},
    "remote_india": {"type": "string", "enum": ["yes", "no", "unclear"]}}}
NEWS_SCHEMA = {"type": "object", "required": ["summary", "why", "tag"], "properties": {
    "summary": {"type": "string"}, "why": {"type": "string"},
    "tag": {"type": "string", "enum": ["AI", "Launch", "Funding", "Layoffs", "Policy", "Dev", "Hardware", "Startups", "Big Tech", "Security"]}}}

JOB_PROMPT = """You write crisp job cards for software engineers in India. Reply with ONLY a JSON object:
{{"summary": "one line, max 22 words: what you will build and with what stack. No company boilerplate.",
 "highlights": ["exactly 3 bullets, max 10 words each: required experience, key must-have skill, and one concrete fact stated in the text (salary, team, product, perk). Never generic phrases like 'competitive salary'"],
 "remote_india": "yes | no | unclear  (can a person living in India take this job?)"}}

Title: {title}
Company: {company}
Location: {loc}
Description: {desc}"""

NEWS_PROMPT = """You brief Indian software engineers on tech news. Reply with ONLY a JSON object:
{{"summary": "one plain sentence, max 22 words, what happened",
 "why": "max 16 words: why it matters to a developer or job seeker",
 "tag": "one of AI, Launch, Funding, Layoffs, Policy, Dev, Hardware, Startups, Big Tech, Security"}}

Headline: {title}
Source: {source}
Text: {text}"""


def _post(url: str, payload: dict, headers: dict | None = None, timeout: int = 120) -> dict:
    req = urllib.request.Request(url, data=json.dumps(payload).encode(),
                                 headers={"Content-Type": "application/json", **(headers or {})})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.load(r)


def _json_from(text: str) -> dict:
    m = re.search(r"\{.*\}", text, re.S)
    if not m:
        raise ValueError("no JSON in reply")
    return json.loads(m.group(0))


class LLM:
    def __init__(self, cache_file: Path):
        self.cache_file = cache_file
        self.cache: dict = json.loads(cache_file.read_text("utf-8")) if cache_file.exists() else {}
        self.providers: list[str] = []
        key = os.getenv("GEMINI_API_KEY")
        if MODE in ("auto", "gemini") and key:
            self.providers.append("gemini")
        if MODE in ("auto", "ollama") and self._ollama_up():
            self.providers.append("ollama")
        self._key, self._last_call, self.used, self._errors = key, 0.0, {}, {}

    @staticmethod
    def _ollama_up() -> bool:
        try:
            urllib.request.urlopen(f"{OLLAMA_URL}/api/tags", timeout=3)
            return True
        except Exception:
            return False

    def _gemini(self, prompt: str, schema: dict) -> dict:
        wait = 2.1 - (time.time() - self._last_call)  # free tier: 30 requests/min
        if wait > 0:
            time.sleep(wait)
        self._last_call = time.time()
        r = _post(f"https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent",
                  {"contents": [{"parts": [{"text": prompt}]}], "generationConfig": {"temperature": 0.2}},
                  headers={"x-goog-api-key": self._key}, timeout=90)
        parts = r["candidates"][0]["content"]["parts"]
        return _json_from("".join(p.get("text", "") for p in parts if not p.get("thought")))

    def _ollama(self, prompt: str, schema: dict) -> dict:
        r = _post(f"{OLLAMA_URL}/api/chat", {"model": OLLAMA_MODEL, "stream": False, "format": schema,
                                              "messages": [{"role": "user", "content": prompt}],
                                              "options": {"temperature": 0.2, "num_ctx": 4096}}, timeout=180)
        return _json_from(r["message"]["content"])

    def ask(self, key: str, prompt: str, schema: dict, validate) -> dict | None:
        if key in self.cache:  # validators are idempotent, so rule changes also apply to cached answers
            self.cache[key] = validate(self.cache[key])
            return self.cache[key]
        for p in list(self.providers):
            try:
                out = validate(getattr(self, f"_{p}")(prompt, schema))
                self.cache[key] = out
                self.used[p] = self.used.get(p, 0) + 1
                self._errors[p] = 0
                return out
            except urllib.error.HTTPError as e:
                # 4xx (quota, bad key, unknown model) won't fix itself this run; 5xx is usually a blip
                self._errors[p] = self._errors.get(p, 0) + (3 if e.code < 500 else 1)
                if self._errors[p] >= 3:
                    print(f"  ! {p} HTTP {e.code}; switching provider for the rest of the run")
                    self.providers.remove(p)
            except Exception as e:
                print(f"  ! {p}: {str(e)[:120]}")
        return None

    def job(self, j: dict) -> dict | None:
        prompt = JOB_PROMPT.format(title=j["title"], company=j["company"], loc=j["loc_text"][:200], desc=j["desc"][:3500])
        return self.ask(f"job:{j['id']}", prompt, JOB_SCHEMA, _valid_job)

    def news(self, n: dict) -> dict | None:
        prompt = NEWS_PROMPT.format(title=n["title"], source=n["source"], text=n["excerpt"])
        return self.ask(f"news:{n['id']}", prompt, NEWS_SCHEMA, _valid_news)

    def save(self, keep: set[str]):
        """Persist the cache, dropping entries for items that no longer exist."""
        self.cache = {k: v for k, v in self.cache.items() if k in keep}
        self.cache_file.parent.mkdir(parents=True, exist_ok=True)
        self.cache_file.write_text(json.dumps(self.cache, ensure_ascii=False), "utf-8")


def _clip(s, n: int) -> str:
    s = re.sub(r"\s+", " ", str(s or "")).strip().strip('"')
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def _valid_job(d: dict) -> dict:
    generic = re.compile(r"competitive (salary|compensation|pay)|benefits package|growth opportunit|dynamic (team|environment)", re.I)
    hl = [_clip(h, 90) for h in d.get("highlights") or [] if str(h).strip() and not generic.search(str(h))][:3]
    ri = d.get("remote_india") if d.get("remote_india") in ("yes", "no", "unclear") else "unclear"
    if not d.get("summary"):
        raise ValueError("empty summary")
    return {"summary": _clip(d["summary"], 260), "highlights": hl, "remote_india": ri}


TAGS = {"AI", "Launch", "Funding", "Layoffs", "Policy", "Dev", "Hardware", "Startups", "Big Tech", "Security"}


def _valid_news(d: dict) -> dict:
    if not d.get("summary"):
        raise ValueError("empty summary")
    return {"summary": _clip(d["summary"], 180), "why": _clip(d.get("why"), 130),
            "tag": d.get("tag") if d.get("tag") in TAGS else "Dev"}
