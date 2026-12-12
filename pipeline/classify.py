"""Rule-based classification: location, role, level, skills, scam/agency checks.

Rules run first on every job (free, instant). The LLM only polishes summaries later.
"""
import html
import re

# ---------- text helpers ----------

TAG = re.compile(r"<[^>]+>")
WS = re.compile(r"\s+")


def plain(text: str | None) -> str:
    """HTML (possibly double-escaped, as Greenhouse sends it) -> clean text."""
    if not text:
        return ""
    t = html.unescape(html.unescape(text))
    t = re.sub(r"<(br|/p|/li|/h\d|/div)\s*/?>", "\n", t, flags=re.I)
    t = TAG.sub(" ", t)
    return WS.sub(" ", t).strip()


def first_sentences(text: str, limit: int = 220) -> str:
    """Fallback one-liner when no LLM is available: skip boilerplate intro lines."""
    for s in re.split(r"(?<=[.!?])\s+", text):
        s = s.strip()
        if 40 <= len(s) and not re.search(r"^(about us|who we are|at \w+,? we|we are an? equal|our mission)", s, re.I):
            return s[:limit].rstrip() + ("…" if len(s) > limit else "")
    return text[:limit]


# ---------- location ----------

CITIES = [  # order matters: longer names first
    ("navi mumbai", "Mumbai"), ("new delhi", "Delhi"), ("bengaluru", "Bengaluru"), ("bangalore", "Bengaluru"),
    ("hyderabad", "Hyderabad"), ("pune", "Pune"), ("mumbai", "Mumbai"), ("gurugram", "Gurugram"), ("gurgaon", "Gurugram"),
    ("noida", "Noida"), ("delhi", "Delhi"), ("chennai", "Chennai"), ("kolkata", "Kolkata"), ("ahmedabad", "Ahmedabad"),
    ("jaipur", "Jaipur"), ("kochi", "Kochi"), ("thiruvananthapuram", "Thiruvananthapuram"), ("trivandrum", "Thiruvananthapuram"),
    ("coimbatore", "Coimbatore"), ("indore", "Indore"), ("chandigarh", "Chandigarh"), ("mohali", "Chandigarh"),
    ("bhubaneswar", "Bhubaneswar"), ("nagpur", "Nagpur"), ("vadodara", "Vadodara"), ("mysuru", "Mysuru"), ("mysore", "Mysuru"),
    ("goa", "Goa"), ("lucknow", "Lucknow"),
]
CITY_RE = [(re.compile(rf"\b{c}\b", re.I), name) for c, name in CITIES]
INDIA_RE = re.compile(r"\bindia\b|\bIND\b", re.I)
REMOTE_RE = re.compile(r"\bremote\b|\banywhere\b|work from home|\bwfh\b|distributed", re.I)
HYBRID_RE = re.compile(r"\bhybrid\b", re.I)
OPEN_TO_INDIA_RE = re.compile(r"worldwide|anywhere|global|\bapac\b|\basia\b|asia[- ]pacific|\bist\b|international|all countries", re.I)
NOT_INDIA_RE = re.compile(
    r"\b(us|usa|u\.s\.|united states|canada|uk|united kingdom|england|ireland|europe|eu|emea|germany|france|spain|"
    r"portugal|netherlands|poland|italy|sweden|switzerland|latam|latin america|brazil|mexico|argentina|colombia|americas|"
    r"north america|australia|new zealand|japan|korea|singapore|israel|south africa|nigeria|philippines|"
    r"new york|san francisco|seattle|london|berlin|toronto|est|pst|cet|d\.?c\.?|alabama|alaska|arizona|arkansas|"
    r"california|colorado|connecticut|delaware|florida|georgia|hawaii|idaho|illinois|indiana|iowa|kansas|kentucky|"
    r"louisiana|maine|maryland|massachusetts|michigan|minnesota|mississippi|missouri|montana|nebraska|nevada|"
    r"new hampshire|new jersey|new mexico|north carolina|north dakota|ohio|oklahoma|oregon|pennsylvania|rhode island|"
    r"south carolina|south dakota|tennessee|texas|utah|vermont|virginia|washington|wisconsin|wyoming)\b", re.I)
# US state codes are case-sensitive; IN is left out because it also means India
US_STATE_CODE = re.compile(r"\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|"
                           r"NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\b")


def location(text: str, remote_flag: bool = False, restrictions: list[str] | None = None) -> dict:
    """-> {city, india, mode, remote_india}. remote_india: 'yes' | 'check' | 'no' | None (not remote)."""
    t = text or ""
    city = next((name for rx, name in CITY_RE if rx.search(t)), None)
    india = bool(city or INDIA_RE.search(t))
    remote = remote_flag or bool(REMOTE_RE.search(t))
    mode = "Remote" if remote and not city else "Hybrid" if HYBRID_RE.search(t) else "Remote" if remote else "Onsite"
    ri = None
    if remote:
        if restrictions is not None:  # board told us exactly who may apply
            ri = "yes" if not restrictions or any(re.search(r"india", r, re.I) for r in restrictions) else "no"
        elif india or OPEN_TO_INDIA_RE.search(t):
            ri = "yes"
        elif NOT_INDIA_RE.search(t) or US_STATE_CODE.search(t):
            ri = "no"
        else:
            ri = "check"  # plain "Remote": eligibility not stated
    return {"city": city, "india": india, "mode": mode, "remote_india": ri}


def keep_location(loc: dict) -> bool:
    return loc["india"] or loc["remote_india"] in ("yes", "check")


# ---------- role ----------

NON_TECH = re.compile(
    r"sales|\baccount\b|marketing|creative operations|recruit|talent|\bhr\b|human resources|people (partner|ops)|finance|"
    r"accountant|accounting|legal|counsel|paralegal|customer (success|support|service|care)|support (specialist|agent|associate)|"
    r"business development|\bbdr\b|\bsdr\b|partnerships|office manager|executive assistant|facilities|payroll|procurement|"
    r"\btax\b|audit|copywriter|content writer|communications|public relations|chef|driver|warehouse|teacher|nurse|"
    r"chat support|call center|telecaller|receptionist|bookkeep|underwrit|claims|collections|data entry|guard", re.I)
TECH_WORD = re.compile(
    r"engineer|engineering|developer|scientist|architect|\bsde\b|\bswe\b|programmer|devops|\bsre\b|"
    r"data (engineer|scientist|analyst|platform)|security engineer|designer|product manager|tech lead|"
    r"\bcto\b|\bqa\b|tester|member of technical staff|\bmts\b", re.I)

ROLES = [  # first match wins, so specific before generic
    ("AI / ML", r"\bai\b|\bml\b|machine learning|deep learning|\bllms?\b|gen ?ai|generative|\bnlp\b|computer vision|"
                r"applied scientist|research scientist|research engineer|data scientist|mlops|\brag\b|inference|"
                r"reinforcement|perception|robotics"),
    ("Data", r"data engineer|analytics engineer|data analyst|\bbi\b|business intelligence|\betl\b|big data|data platform|"
             r"analytics|data warehouse|\bdata\b"),
    ("Security", r"security|appsec|penetration|\bsoc\b|cyber|threat|\biam\b|detection"),
    ("DevOps / Cloud", r"devops|\bsre\b|site reliability|cloud|platform engineer|infrastructure|\binfra\b|kubernetes|"
                       r"devsecops|release engineer|production engineer|systems engineer|network engineer|storage"),
    ("Mobile", r"android|\bios\b|mobile|flutter|react native|swift|kotlin"),
    ("QA / Test", r"\bqa\b|quality assurance|\bsdet\b|test engineer|testing|automation test|\btest\b"),
    ("Embedded / Hardware", r"embedded|firmware|\basic\b|fpga|vlsi|hardware|silicon|\brtl\b|verification engineer|"
                            r"chip|\bgpu\b|physical design|analog|kernel"),
    ("Full Stack", r"full[- ]?stack"),
    ("Backend", r"back[- ]?end|\bapi\b|\bjava\b|golang|\bgo\b|python|node|distributed systems|\bserver\b|"
                r"\brust\b|\bc\+\+|scala|ruby|\.net"),
    ("Frontend", r"front[- ]?end|\bui engineer|\breact\b|angular|\bvue\b|web developer|javascript|typescript|\bweb\b"),
    ("Product & Design", r"product manager|product owner|designer|\bux\b|\bui\b|design|program manager|tpm"),
    ("Software Engineering", r"software|engineer|developer|\bsde\b|\bswe\b|programmer|architect|tech lead|"
                             r"engineering manager|\bcto\b|scientist|member of technical staff|\bmts\b"),
]
ROLE_RE = [(name, re.compile(rx, re.I)) for name, rx in ROLES]


def role(title: str) -> str | None:
    """Tech category for a job title, or None when it is not a tech role."""
    if NON_TECH.search(title) and not TECH_WORD.search(title):
        return None
    for name, rx in ROLE_RE:
        if rx.search(title):
            return name
    return None


LEVELS = [
    ("Intern", r"\bintern(ship)?\b|trainee|apprentice"),
    ("Lead+", r"\bstaff\b|principal|\blead\b|\bhead\b|director|(?<!product )(?<!program )(?<!project )\bmanager\b|"
              r"distinguished|\bvp\b|chief|fellow"),
    ("Senior", r"senior|\bsr\.?\b|\biii\b|\bsde[- ]?3\b|\bl5\b|\bl6\b"),
    ("Entry", r"new grad|graduate|entry|junior|\bjr\.?\b|associate|\bsde[- ]?(1|i)\b|engineer i\b|early career|fresher|\bl3\b"),
]
LEVEL_RE = [(n, re.compile(rx, re.I)) for n, rx in LEVELS]


def level(title: str) -> str:
    return next((n for n, rx in LEVEL_RE if rx.search(title)), "Mid")


YEARS_RE = re.compile(r"\b(\d{1,2})\b\s*\+?\s*(?:(?:-|–|to)\s*(\d{1,2})\b\s*\+?\s*)?years?", re.I)


def years(text: str) -> str | None:
    m = YEARS_RE.search(text or "")
    if not m or int(m.group(1)) > 20:
        return None
    a, b = m.group(1), m.group(2)
    return f"{a}–{b} yrs" if b and int(b) > int(a) else f"{a}+ yrs"


# ---------- skills ----------

SKILLS = {
    "Python": r"\bpython\b", "Java": r"\bjava\b(?!script)", "JavaScript": r"\bjavascript\b", "TypeScript": r"\btypescript\b",
    "Go": r"\bgolang\b|(?<![\w-])Go(?![\w-])", "Rust": r"\brust\b", "C++": r"c\+\+", "C#": r"c#", ".NET": r"\.net\b",
    "Kotlin": r"\bkotlin\b", "Swift": r"\bswift\b", "Scala": r"\bscala\b", "Ruby": r"\bruby\b", "PHP": r"\bphp\b",
    "React": r"\breact(\.js|js)?\b(?! native)", "Next.js": r"next\.?js", "Angular": r"\bangular\b", "Vue": r"\bvue",
    "Node.js": r"\bnode(\.js|js)?\b", "Django": r"\bdjango\b", "FastAPI": r"\bfastapi\b", "Spring": r"\bspring\b",
    "GraphQL": r"\bgraphql\b", "gRPC": r"\bgrpc\b", "Kafka": r"\bkafka\b", "Spark": r"\bspark\b", "Airflow": r"\bairflow\b",
    "dbt": r"\bdbt\b", "Snowflake": r"\bsnowflake\b", "BigQuery": r"\bbigquery\b", "PostgreSQL": r"\bpostgres",
    "MySQL": r"\bmysql\b", "MongoDB": r"\bmongo", "Redis": r"\bredis\b", "Elasticsearch": r"elasticsearch",
    "AWS": r"\baws\b|amazon web services", "GCP": r"\bgcp\b|google cloud", "Azure": r"\bazure\b", "Docker": r"\bdocker\b",
    "Kubernetes": r"kubernetes|\bk8s\b", "Terraform": r"terraform", "Linux": r"\blinux\b", "CI/CD": r"ci/cd|\bci\b",
    "PyTorch": r"pytorch", "TensorFlow": r"tensorflow", "JAX": r"\bjax\b", "CUDA": r"\bcuda\b", "LLMs": r"\bllms?\b",
    "RAG": r"\brag\b|retrieval", "LangChain": r"langchain|langgraph", "Transformers": r"transformers",
    "NLP": r"\bnlp\b", "Computer Vision": r"computer vision", "MLOps": r"mlops", "SQL": r"\bsql\b",
    "Tableau": r"tableau", "Power BI": r"power ?bi", "Figma": r"\bfigma\b", "Android": r"\bandroid\b", "iOS": r"\bios\b",
    "Flutter": r"\bflutter\b", "React Native": r"react native", "Selenium": r"selenium", "Playwright": r"playwright",
    "Cypress": r"cypress", "Microservices": r"microservices", "Distributed Systems": r"distributed systems",
}
SKILL_RE = {k: re.compile(v, 0 if k == "Go" else re.I) for k, v in SKILLS.items()}


def skills(title: str, desc: str, limit: int = 8) -> list[str]:
    text = f"{title} {title} {desc}"  # title counted twice so its skills rank first
    found = [(len(rx.findall(text)), k) for k, rx in SKILL_RE.items()]
    return [k for n, k in sorted(found, reverse=True) if n][:limit]


# ---------- trust ----------

AGENCY = re.compile(r"staffing|recruit|manpower|placement|consultanc|consultants|talent (solutions|acquisition)|hr (solutions|services)|outsourc", re.I)
SCAM = re.compile(
    r"commission[- ]only|crypto trading|forex|telegram|whatsapp|no experience (needed|required)|registration fee|"
    r"pay (a|the)? ?fee|\bmlm\b|earn \$?\d+ (daily|per day)|typing job|data entry from home", re.I)


def suspicious(company: str, text: str) -> bool:
    return bool(AGENCY.search(company or "") or SCAM.search(text or ""))
