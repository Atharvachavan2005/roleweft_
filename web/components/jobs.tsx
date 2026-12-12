"use client";

import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight, BadgeCheck, Bookmark, Building2, Check, Clock, Flame, Globe2, GraduationCap, Link2, MapPin, Rocket, Search,
  SlidersHorizontal, Sparkles, X, Zap,
} from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Job, Meta } from "@/lib/types";
import { cn, hoursSince, hue, matchScore, postedLabel, useStored, where } from "@/lib/utils";
import { downloadReport } from "@/lib/report";
import { skillGaps } from "@/lib/gaps";
import { Chip, Logo, Modal, Pill, spot } from "./ui";

const POSTED = [
  { id: "24h", label: "24h", h: 24 },
  { id: "3d", label: "3 days", h: 72 },
  { id: "7d", label: "Week", h: 168 },
  { id: "30d", label: "Month", h: 720 },
  { id: "all", label: "Any time", h: Infinity },
] as const;
type Posted = (typeof POSTED)[number]["id"];
const LEVELS = ["Intern", "Entry", "Mid", "Senior", "Lead+"];
const FRESHER = "Fresher (Intern + Entry)";
const TIERS = ["Big Tech & MNC", "AI Labs", "Indian unicorns", "Mid-size & startups"];
const BOARDS = "Remote job boards";
const PAGE = 24;
const NO_STRINGS: string[] = [];

type Props = { jobs?: Job[]; meta?: Meta; category: string | null; setCategory: (c: string | null) => void };

export default function Jobs({ jobs, meta, category, setCategory }: Props) {
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const [posted, setPosted] = useState<Posted>("all");
  const [place, setPlace] = useState("all");
  const [level, setLevel] = useState("all");
  const [tier, setTier] = useState("all");
  const [company, setCompany] = useState<string | null>(null);
  const [source, setSource] = useState("all");
  const [unseenOnly, setUnseenOnly] = useState(false);
  const [reviewed, setReviewed] = useStored<string[]>("roleweft:reviewed", NO_STRINGS);
  const reviewedIds = useMemo(() => new Set(reviewed), [reviewed]);
  const unseen = jobs?.filter(j => !reviewedIds.has(j.id)).length ?? 0;
  const [savedOnly, setSavedOnly] = useState(false);
  const [sort, setSort] = useState<"new" | "match">("new");
  const [more, setMore] = useState(false); // phones: extra filters fold away
  const [shown, setShown] = useState(PAGE);
  const [saved, setSaved] = useStored<string[]>("lumen:saved", NO_STRINGS);
  const [mine, setMine] = useStored<string[]>("lumen:skills", NO_STRINGS);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // the open job lives in the URL (?job=<id>), so every listing has a link you can share
  const openId = useSyncExternalStore(onUrl, () => new URLSearchParams(location.search).get("job"), () => null);
  const open = useMemo(() => (openId && jobs?.find((j) => j.id === openId)) || null, [openId, jobs]);
  const setOpen = (j: Job | null) => {
    const u = new URL(location.href);
    if (j) u.searchParams.set("job", j.id);
    else u.searchParams.delete("job");
    history.replaceState(null, "", u);
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  // "/" or Ctrl/Cmd+K jumps to search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest("input, textarea, select");
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const cities = useMemo(() => count((jobs ?? []).filter((j) => j.city).map((j) => j.city!)).map(([n]) => n), [jobs]);
  const hasEasyApply = useMemo(() => jobs?.some((j) => j.easy_apply), [jobs]);

  // every filter except category, so the category chips can show live counts
  const base = useMemo(() => {
    if (!jobs) return [];
    const maxH = POSTED.find((p) => p.id === posted)!.h;
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const savedSet = new Set(saved);
    return jobs.filter((j) => {
      if ((j.est && maxH !== Infinity) || hoursSince(j.posted) > maxH) return false; // undated jobs carry an old date, so they never sneak into short ranges
      if (place === "remote" ? !(j.mode === "Remote" && j.remote_india === "yes") : place !== "all" && j.city !== place) return false;
      if (level === FRESHER ? !(j.level === "Intern" || j.level === "Entry") : level !== "all" && j.level !== level) return false;
      if (tier !== "all" && (j.tier ?? BOARDS) !== tier) return false;
      if (company && j.company !== company) return false;
      if (source === "verified" && j.trust !== "verified") return false;
      if (source === "easy" && !j.easy_apply) return false;
      if (unseenOnly && reviewedIds.has(j.id)) return false;
      if (savedOnly && !savedSet.has(j.id)) return false;
      if (terms.length) {
        const hay = `${j.title} ${j.company} ${j.skills.join(" ")} ${j.category} ${j.city ?? ""}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return false;
      }
      return true;
    });
  }, [jobs, posted, place, level, tier, company, source, savedOnly, saved, query, unseenOnly, reviewedIds]);

  const catCounts = useMemo(() => count(base.map((j) => j.category)), [base]);

  const [focus, setFocus] = useState("");
  const scoped = useMemo(() => category ? base.filter(j => j.category === category) : base, [category, base]);
  const gaps = useMemo(() => skillGaps(scoped, mine), [scoped, mine]);
  const exportGaps = useMemo(() => skillGaps(scoped.filter(j => j.trust === "verified"), mine), [scoped, mine]);
  const suggestions = useMemo(() => count(scoped.flatMap(j => j.skills)).map(([s]) => s), [scoped]);
  const list = useMemo(() => {
    const l = focus === "*" ? gaps.complete : focus ? gaps.groups.get(focus) ?? [] : scoped;
    if (sort === "match" && mine.length) return [...l].sort((a, b) => (matchScore(b, mine) ?? -1) - (matchScore(a, mine) ?? -1));
    return l;
  }, [scoped, gaps, focus, sort, mine]);

  // new filter result -> start from the first page again (adjusted during render, not in an effect)
  const [shownFor, setShownFor] = useState(list);
  if (shownFor !== list) {
    setShownFor(list);
    setShown(PAGE);
  }

  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setShown((s) => s + PAGE), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [list.length]);

  const toggleSave = (id: string) => setSaved(saved.includes(id) ? saved.filter((s) => s !== id) : [...saved, id]);
  const reset = () => {
    setUnseenOnly(false); setFocus(""); setQ(""); setPosted("all"); setPlace("all"); setLevel("all"); setTier("all"); setCompany(null); setSource("all");
    setSavedOnly(false); setCategory(null);
  };
  const pickCompany = (c: string) => {
    setCompany(c);
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // active filters as removable pills
  const pills = ([
    focus && { label: focus === "*" ? "All tags matched" : "One gap · " + focus, clear: () => setFocus("") },
    q && { label: `“${q}”`, clear: () => setQ("") },
    company && { label: company, clear: () => setCompany(null) },
    category && { label: category, clear: () => setCategory(null) },
    posted !== "all" && { label: `Posted: ${POSTED.find((p) => p.id === posted)!.label}`, clear: () => setPosted("all") },
    place !== "all" && { label: place === "remote" ? "Remote · India OK" : place, clear: () => setPlace("all") },
    level !== "all" && { label: level, clear: () => setLevel("all") },
    tier !== "all" && { label: tier, clear: () => setTier("all") },
    source !== "all" && { label: source === "verified" ? "Company sites only" : "Easy Apply", clear: () => setSource("all") },
    unseenOnly && { label: "Since check-in", clear: () => setUnseenOnly(false) },
    savedOnly && { label: "Saved", clear: () => setSavedOnly(false) },
  ].filter(Boolean)) as { label: string; clear: () => void }[];

  const presets = [
    { label: "New today", icon: Flame, on: posted === "24h", act: () => setPosted(posted === "24h" ? "all" : "24h") },
    { label: "Remote · India", icon: Globe2, on: place === "remote", act: () => setPlace(place === "remote" ? "all" : "remote") },
    { label: "Freshers", icon: GraduationCap, on: level === FRESHER, act: () => setLevel(level === FRESHER ? "all" : FRESHER) },
    { label: "AI / ML", icon: Sparkles, on: category === "AI / ML", act: () => setCategory(category === "AI / ML" ? null : "AI / ML") },
    { label: "Big Tech", icon: Building2, on: tier === "Big Tech & MNC", act: () => setTier(tier === "Big Tech & MNC" ? "all" : "Big Tech & MNC") },
    { label: "Startups", icon: Rocket, on: tier === "Mid-size & startups", act: () => setTier(tier === "Mid-size & startups" ? "all" : "Mid-size & startups") },
  ];

  return (
    <>
      <section className="grid items-center gap-6 border-b border-line-strong py-7 md:grid-cols-[1.08fr_1fr] md:gap-12 md:py-10">
        <div>
          <p className="font-mono text-xs uppercase tracking-[.14em] text-lime">India / Tech jobs</p>
          <h1 className="mt-3 font-serif text-[clamp(2.6rem,5vw,4.5rem)] leading-[1.02] tracking-[-.055em]">What’s your <em className="text-violet whitespace-nowrap">next skill?</em></h1>
          <p className="mt-4 max-w-md leading-relaxed text-mute">Pick the skills you know. See which one comes up most often in roles where you match every other tag.</p>
          {meta && <p className="mt-4 text-sm font-semibold">{meta.totals.jobs.toLocaleString("en-IN")} roles · {meta.totals.companies} companies · {meta.totals.verified} direct listings</p>}
          {!!meta?.unavailable_companies?.length && <details className="mt-1 text-xs text-mute">
            <summary className="cursor-pointer underline underline-offset-2">{meta.unavailable_companies.length} employer feeds unavailable this edition</summary>
            <p className="mt-2 max-w-md">{meta.unavailable_companies.join(", ")}. Check their careers pages directly.</p>
          </details>}
          {meta && hoursSince(meta.generated_at) > 36 && <p role="status" className="mt-2 text-sm text-warn">Last refresh {new Date(meta.generated_at).toLocaleDateString("en-IN")}. Check availability on the employer’s site.</p>}
        </div>
        <div className="border-l-4 border-violet bg-panel-2 p-5">
          <div className="flex justify-between gap-2 text-sm"><strong>Your skills</strong><span className="text-xs text-faint">Saved on this device</span></div>
          <form className="mt-3 flex gap-2" onSubmit={e => {
            e.preventDefault();
            const form = e.currentTarget;
            const skills = new Map(mine.map(s => [s.toLowerCase(), s]));
            for (const item of String(new FormData(form).get("skills")).split(",")) {
              const v = item.trim();
              if (v) skills.set(v.toLowerCase(), v);
            }
            setMine([...skills.values()]); setFocus(""); form.reset();
          }}>
            <input name="skills" list="available-skills" aria-label="Your skills" placeholder="Python, React, SQL…" className="min-w-0 flex-1 rounded border border-line-strong bg-panel px-3 py-2 text-base" />
            <datalist id="available-skills">{suggestions.map(s => <option key={s} value={s}/>)}</datalist>
            <button className="rounded bg-fg px-4 text-sm font-semibold text-ink">Add</button>
          </form>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {mine.map(s => <button key={s} aria-label={"Remove "+s} className="max-w-full break-all rounded bg-fg px-2 py-1.5 text-ink" onClick={() => {setMine(mine.filter(m => m !== s)); setFocus("");}}>{s} ×</button>)}
            {suggestions.filter(s => !mine.some(m => s.toLowerCase() === m.toLowerCase())).slice(0,5).map(s =>
              <button key={s} className="rounded border border-line-strong px-2 py-1.5 hover:bg-panel" onClick={() => {setMine([...mine,s]); setFocus("");}}>+ {s}</button>)}
          </div>
        </div>
      </section>

      {jobs && <div className="flex flex-wrap items-center gap-3 border-b border-line py-3 text-sm">
        <span className="font-semibold">Morning check-in</span>
        {reviewed.length > 0
          ? <button className="text-violet underline underline-offset-4" aria-pressed={unseenOnly} onClick={() => setUnseenOnly(!unseenOnly)}>{unseenOnly ? "Show all" : unseen + " unseen since check-in"}</button>
          : <span className="text-mute">Check in to spot new listings on your next visit.</span>}
        <button className="ml-auto font-semibold text-violet disabled:text-faint" disabled={!unseen}
          onClick={() => { setReviewed(jobs.map(j => j.id)); setUnseenOnly(false); }}>
          {unseen ? "Check in for all roles →" : "✓ Up to date"}
        </button>
      </div>}

      {/* filter bar */}
      <section ref={listRef} className="relative z-30 -mx-4 mt-3 scroll-mt-24 px-4 py-3 sm:-mx-6 sm:px-6">
        <div className="absolute inset-0 bg-ink/75 backdrop-blur-xl [mask-image:linear-gradient(to_bottom,black_80%,transparent)]" />
        <div className="relative space-y-3">
          <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
            <label className="group relative flex flex-1 items-center">
              <Search size={16} className="pointer-events-none absolute left-3.5 text-faint transition-colors group-focus-within:text-violet" />
              <input ref={searchRef} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search role, company or skill…" aria-label="Search jobs"
                className="h-11 w-full rounded-xl bg-panel pl-10 pr-16 text-[14.5px] text-fg ring-1 ring-line outline-none transition placeholder:text-faint focus:ring-2 focus:ring-violet/70" />
              {q ? (
                <button onClick={() => setQ("")} aria-label="Clear search" className="absolute right-3 rounded-md p-1 text-faint hover:text-fg"><X size={15} /></button>
              ) : (
                <kbd className="pointer-events-none absolute right-3 rounded-md border border-line px-1.5 py-0.5 font-mono text-[11px] text-faint">/</kbd>
              )}
            </label>
            <div className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-xl bg-panel p-1 ring-1 ring-line" role="radiogroup" aria-label="Posted within">
              {POSTED.map((p) => (
                <button key={p.id} role="radio" aria-checked={posted === p.id} onClick={() => setPosted(p.id)}
                  className={cn("relative shrink-0 rounded-lg px-3 py-1.5 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-violet",
                    posted === p.id ? "text-ink" : "text-mute hover:text-fg")}>
                  {posted === p.id && <motion.span layoutId="posted-pill" className="absolute inset-0 bg-fg" style={{ borderRadius: 8 }} transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
                  <span className="relative">{p.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
            <button onClick={() => setMore(!more)} aria-expanded={more} className="flex shrink-0 items-center gap-1 rounded bg-fg px-3 py-1.5 text-sm text-ink lg:hidden"><SlidersHorizontal size={14}/> Filters</button>
            {presets.map((p) => (
              <button key={p.label} onClick={p.act} aria-pressed={p.on}
                className={cn("flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] ring-1 transition",
                  p.on ? "bg-violet text-white ring-violet" : "bg-panel text-mute ring-line hover:text-fg hover:ring-line-strong")}>
                <p.icon size={13.5} /> {p.label}
              </button>
            ))}
          </div>

          <div className={cn("flex-wrap items-center gap-2 lg:flex", more ? "flex" : "hidden")}>
            <Select label="Location" value={place} onChange={setPlace}
              options={[["all", "All India + remote"], ["remote", "Remote · India OK"], ...cities.map((c) => [c, c] as [string, string])]} />
            <Select label="Level" value={level} onChange={setLevel} options={[["all", "Any level"], [FRESHER, FRESHER], ...LEVELS.map((l) => [l, l] as [string, string])]} />
            <Select label="Company type" value={tier} onChange={setTier} options={[["all", "Any company"], ...[...TIERS, BOARDS].map((t) => [t, t] as [string, string])]} />
            <Select label="Source" value={source} onChange={setSource}
              options={[["all", "All sources"], ["verified", "Company sites only"], ...(hasEasyApply ? [["easy", "Easy Apply"]] as [string, string][] : [])]} />
            <button onClick={() => setSavedOnly(!savedOnly)} aria-pressed={savedOnly}
              className={cn("flex h-9 items-center gap-1.5 rounded-lg px-3 text-[13px] ring-1 transition", savedOnly ? "bg-violet/15 text-violet ring-violet/40" : "bg-panel text-mute ring-line hover:text-fg")}>
              <Bookmark size={14} className={savedOnly ? "fill-current" : ""} /> Saved {saved.length > 0 && <span className="tabular-nums text-faint">{saved.length}</span>}
            </button>

            {mine.length > 0 && <Select label="Sort" value={sort} onChange={(v) => setSort(v as "new" | "match")} options={[["new", "Newest first"], ["match", "Best match"]]} />}
          </div>

          <div className="no-scrollbar mask-x -mx-1 flex gap-2 overflow-x-auto px-1 py-0.5">
            <Chip active={!category} onClick={() => setCategory(null)} count={base.length}>All roles</Chip>
            {catCounts.map(([c, n]) => (
              <Chip key={c} active={category === c} onClick={() => setCategory(category === c ? null : c)} count={n} dot={hue(c)}>{c}</Chip>
            ))}
          </div>
        </div>
      </section>

      {!!mine.length && jobs && (
        <section className="my-4 border-y border-line-strong py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-serif text-2xl tracking-tight">One skill away</h2>
            <button aria-pressed={focus === "*"} onClick={() => setFocus(focus === "*" ? "" : "*")} className="text-sm font-semibold text-violet underline underline-offset-4">{gaps.complete.length} roles with every tag matched</button>
          </div>
          <p className="mt-1 text-sm text-mute">Across {scoped.length} filtered roles, each group shares one missing tag and at least one match. Tags reflect mentions, not eligibility.</p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {gaps.ranked.slice(0, 3).map(({skill,roles,employers}) =>
              <button key={skill} aria-pressed={focus === skill} onClick={() => setFocus(focus === skill ? "" : skill)}
                className="flex flex-wrap items-center justify-between gap-2 border border-line-strong bg-panel p-3 text-left hover:border-violet aria-pressed:bg-fg aria-pressed:text-ink">
                <strong>{skill}</strong><span className="text-xs">{roles.length} {roles.length === 1 ? "role" : "roles"} · {employers} {employers === 1 ? "company" : "companies"} ↘</span>
              </button>)}
          </div>
          {exportGaps.ranked.length > 0 && meta && <button className="mt-3 text-sm font-semibold text-violet underline underline-offset-4" onClick={() => downloadReport(exportGaps, meta.generated_at.slice(0,10))}>Download {exportGaps.ranked.length} skill groups · direct employers only (CSV)</button>}
          {!gaps.ranked.length && <p className="text-sm">No single gaps here. Add more skills or widen the filters.</p>}
        </section>
      )}

      {/* active filters + count */}
      <div className="mt-2 flex min-h-8 flex-wrap items-center gap-1.5">
        <span className="mr-1 text-[13px] text-mute tabular-nums" aria-live="polite">
          {jobs ? <><span className="font-medium text-fg">{list.length.toLocaleString("en-IN")}</span> roles</> : ""}
        </span>
        <AnimatePresence initial={false}>
          {pills.map((p) => (
            <motion.button key={p.label} layout initial={{ opacity: 0, scale: 0.8 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
              onClick={p.clear} className="flex items-center gap-1 rounded-full bg-violet/10 px-2.5 py-1 text-[12.5px] text-violet ring-1 ring-violet/25 hover:bg-violet/20">
              {p.label} <X size={12} />
            </motion.button>
          ))}
        </AnimatePresence>
        {pills.length > 1 && <button onClick={reset} className="ml-1 text-[12.5px] text-mute underline-offset-4 hover:text-fg hover:underline">Clear all</button>}
      </div>

      {/* list */}
      <section className="mt-3">
        {!jobs ? (
          <div className="grid gap-3 md:grid-cols-2">{Array.from({ length: 6 }, (_, i) => <div key={i} className="skeleton h-[200px] rounded-2xl" />)}</div>
        ) : list.length === 0 ? (
          <div className="mx-auto mt-16 max-w-sm text-center">
            <p className="font-serif text-3xl italic">Nothing here yet</p>
            <p className="mt-2 text-sm text-mute">{savedOnly ? "Save jobs with the bookmark icon to find them here." : "Try a wider time range or fewer filters."}</p>
            {pills.length > 0 && <button onClick={reset} className="mt-5 rounded-lg bg-fg px-4 py-2 text-sm font-medium text-ink">Reset filters</button>}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {list.slice(0, shown).map((j, i) => (
              <JobCard mine={mine} key={j.id} job={j} index={i % PAGE} score={matchScore(j, mine)} saved={saved.includes(j.id)}
                onOpen={() => setOpen(j)} onSave={() => toggleSave(j.id)} onCompany={() => pickCompany(j.company)} />
            ))}
          </div>
        )}
        <div ref={sentinel} />
      </section>

      <AnimatePresence>
        {open && <JobModal job={open} mine={mine} saved={saved.includes(open.id)} onSave={() => toggleSave(open.id)} onClose={() => setOpen(null)} />}
      </AnimatePresence>
    </>
  );
}

function onUrl(cb: () => void) {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}

function count(keys: string[]) {
  const m = new Map<string, number>();
  keys.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1));
  return [...m].sort((a, b) => b[1] - a[1]);
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="relative">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        className={cn("h-9 cursor-pointer appearance-none rounded-lg bg-panel pl-3 pr-8 text-[13px] ring-1 outline-none transition focus-visible:ring-2 focus-visible:ring-violet",
          value !== "all" && value !== "new" ? "text-fg ring-violet/40" : "text-mute ring-line hover:text-fg")}>
        {options.map(([v, l]) => <option key={v} value={v} className="bg-panel text-fg">{l}</option>)}
      </select>
      <svg aria-hidden className="pointer-events-none absolute right-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" viewBox="0 0 16 16" fill="none"><path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </label>
  );
}

function MatchRing({ score, size = 38 }: { score: number; size?: number }) {
  const r = size / 2 - 3, c = 2 * Math.PI * r;
  return (
    <span className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} title={`${score}% skill match`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line-strong)" strokeWidth="3" />
        <motion.circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--lime)" strokeWidth="3" strokeLinecap="round"
          strokeDasharray={c} initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - score / 100) }} transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }} />
      </svg>
      <span className="absolute text-[10.5px] font-semibold tabular-nums">{score}</span>
    </span>
  );
}

function JobCard({ mine, job, index, score, saved, onOpen, onSave, onCompany }:
  { mine: string[]; job: Job; index: number; score: number | null; saved: boolean; onOpen: () => void; onSave: () => void; onCompany: () => void }) {
  const fresh = !job.est && hoursSince(job.posted) < 24;
  return (
    <motion.article layoutId={`job-${job.id}`} style={{ borderRadius: 6 }}
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45, delay: Math.min(index, 10) * 0.035, ease: [0.16, 1, 0.3, 1] }}
      onMouseMove={spot} onClick={onOpen} onKeyDown={(e) => e.target === e.currentTarget && (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onOpen())}
      role="button" tabIndex={0} aria-label={`${job.title} at ${job.company}`}
      className="spotlight group flex cursor-pointer flex-col border border-line bg-panel/90 p-5 outline-none transition-[border-color,transform,box-shadow] duration-300 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-[var(--card-shadow)] focus-visible:ring-2 focus-visible:ring-violet">
      <div className="flex items-start gap-3.5">
        <Logo src={job.logo} name={job.company} size={46} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[13.5px]">
            <span role="link" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onCompany(); }} title={`All ${job.company} roles`}
              className="truncate font-semibold text-fg hover:text-violet">{job.company}</span>
            {job.trust === "verified" && <BadgeCheck size={14} className="shrink-0 text-violet" aria-label="From the company's own career page" />}
            {job.tier && <span className="hidden truncate text-[12px] text-faint sm:inline">· {job.tier}</span>}
          </div>
          <h3 className="mt-0.5 line-clamp-2 text-[16px] font-medium leading-snug tracking-[-0.01em] text-fg">{job.title}</h3>
        </div>
        {score !== null ? <MatchRing score={score} /> : null}
      </div>

      {!!mine.length && !!job.skills.length && <p className="mt-3 text-sm font-medium text-violet">
        {job.skills.filter(s => !mine.some(m => m.toLowerCase() === s.toLowerCase())).join(" · ").replace(/^(.+)/, "Missing tags — $1") || "All tags matched"}
      </p>}
      {job.summary && <p className="mt-3 line-clamp-2 text-[13.5px] leading-relaxed text-mute">{job.summary}</p>}

      <div className="mt-4 flex flex-wrap items-center gap-1.5">
        <span style={hue(job.category)} className="hue-tint hue-ring inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] text-fg">
          <span className="hue-fill size-1.5 rounded-full" />{job.category}
        </span>
        <Pill tone={job.mode === "Remote" ? (job.remote_india === "yes" ? "violet" : "warn") : "plain"}><MapPin size={11} />{where(job)}</Pill>
        <Pill>{job.level}</Pill>
        {job.years && <Pill>{job.years}</Pill>}
        {job.easy_apply && <Pill tone="violet"><Zap size={11} />Easy Apply</Pill>}
        {job.salary && <Pill tone="lime">{job.salary}</Pill>}
      </div>

      <div className="mt-auto flex items-center justify-between gap-3 pt-4">
        <span className="flex items-center gap-1.5 text-[12px] text-faint">
          {fresh ? <span className="rounded-full bg-lime px-1.5 py-px text-[10.5px] font-semibold text-on-lime">NEW</span> : <Clock size={12} />}
          {postedLabel(job)} · {job.source}
        </span>
        <button onClick={(e) => { e.stopPropagation(); onSave(); }} aria-label={saved ? "Remove from saved" : "Save job"} aria-pressed={saved}
          className={cn("grid size-8 place-items-center rounded-full transition hover:bg-fg/5", saved ? "text-violet" : "text-faint hover:text-fg")}>
          <motion.span key={String(saved)} initial={{ scale: saved ? 0.4 : 1 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 500, damping: 15 }}>
            <Bookmark size={15} className={saved ? "fill-current" : ""} />
          </motion.span>
        </button>
      </div>
    </motion.article>
  );
}

/** Jobs travel on WhatsApp in India, so sharing is one tap: native share sheet, copy link, or straight to WhatsApp. */
function Share({ job }: { job: Job }) {
  const [copied, setCopied] = useState(false);
  const link = typeof window === "undefined" ? "" : `${location.origin}${location.pathname}?job=${job.id}`;
  const text = `${job.title} at ${job.company} (${where(job)})`;
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: text, url: link }); } catch { /* user closed the sheet */ }
      return;
    }
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  return (
    <div className="relative mt-3 flex items-center gap-2 text-[13px]">
      <button onClick={share} className="flex items-center gap-1.5 rounded-lg bg-fg/[0.04] px-3 py-1.5 text-mute ring-1 ring-line hover:text-fg">
        <Link2 size={13} /> {copied ? "Link copied" : "Copy link"}
      </button>
      <a href={`https://wa.me/?text=${encodeURIComponent(`${text}\n${link}`)}`} target="_blank" rel="noopener noreferrer"
        className="flex items-center gap-1.5 rounded-lg bg-[#25d366]/10 px-3 py-1.5 text-[#1a9e4b] ring-1 ring-[#25d366]/30 hover:bg-[#25d366]/20 [[data-theme=dark]_&]:text-[#4ade80]">
        Share on WhatsApp
      </a>
    </div>
  );
}

function JobModal({ job, mine, saved, onSave, onClose }: { job: Job; mine: string[]; saved: boolean; onSave: () => void; onClose: () => void }) {
  const have = new Set(mine.map((m) => m.toLowerCase()));
  const score = matchScore(job, mine);
  const applyLabel = job.source === "LinkedIn" ? (job.easy_apply ? "Easy Apply on LinkedIn" : "Open on LinkedIn")
    : job.trust === "verified" ? `Apply on ${job.company}'s site` : `Apply via ${job.source}`;
  return (
    <Modal layoutId={`job-${job.id}`} onClose={onClose} label={`${job.title} at ${job.company}`}>
      <div className="relative overflow-hidden px-6 pb-6 pt-7 sm:px-8">
        <div aria-hidden className="absolute -top-24 left-1/2 h-48 w-[480px] -translate-x-1/2 rounded-full blur-[80px]" style={{ background: "var(--glow-1)" }} />
        <div className="relative flex items-center gap-3.5 pr-10">
          <Logo src={job.logo} name={job.company} size={54} />
          <div>
            <div className="flex items-center gap-1.5 text-[15px] font-semibold">
              {job.company}
              {job.trust === "verified" && <BadgeCheck size={15} className="text-violet" />}
            </div>
            <div className="mt-0.5 text-xs text-faint">{job.tier ?? "Remote job board"} · {job.est ? postedLabel(job) : `posted ${postedLabel(job)}`} · via {job.source}</div>
          </div>
        </div>
        <h2 className="relative mt-5 text-[1.6rem] font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">{job.title}</h2>
        <div className="relative mt-4 flex flex-wrap gap-1.5">
          <span style={hue(job.category)} className="hue-tint hue-ring inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] text-fg">
            <span className="hue-fill size-1.5 rounded-full" />{job.category}
          </span>
          <Pill tone={job.mode === "Remote" ? (job.remote_india === "yes" ? "violet" : "warn") : "plain"}><MapPin size={11} />{where(job)}</Pill>
          <Pill>{job.level}</Pill>
          {job.years && <Pill>{job.years}</Pill>}
          {job.salary && <Pill tone="lime">{job.salary}</Pill>}
        </div>

        <div className="relative mt-6 flex flex-col gap-2 sm:flex-row">
          <a href={job.url} target="_blank" rel="noopener noreferrer"
            className="group/apply flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-violet-deep px-5 text-[14.5px] font-medium text-white  transition hover:brightness-110">
            {applyLabel}
            <ArrowUpRight size={16} className="transition-transform group-hover/apply:-translate-y-0.5 group-hover/apply:translate-x-0.5" />
          </a>
          <button onClick={onSave} aria-pressed={saved}
            className={cn("flex h-11 items-center justify-center gap-2 rounded-xl px-5 text-sm ring-1 transition", saved ? "bg-violet/15 text-violet ring-violet/40" : "bg-fg/[0.04] text-fg ring-line hover:bg-fg/[0.07]")}>
            <Bookmark size={15} className={saved ? "fill-current" : ""} /> {saved ? "Saved" : "Save"}
          </button>
        </div>
        <Share job={job} />
        {job.mode === "Remote" && job.remote_india !== "yes" && (
          <p className="relative mt-3 text-xs text-warn">This remote role doesn&apos;t say who can apply. Check that it hires from India before applying.</p>
        )}
      </div>

      <div className="space-y-6 border-t border-line px-6 py-6 sm:px-8">
        {job.summary && (
          <section>
            <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">In one line</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-fg">{job.summary}</p>
          </section>
        )}
        {job.highlights.length > 0 && (
          <section>
            <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">Key points</h3>
            <ul className="mt-2.5 space-y-2">
              {job.highlights.map((h) => (
                <li key={h} className="flex gap-2.5 text-[14px] text-fg/90"><Check size={16} className="mt-0.5 shrink-0 text-lime" />{h}</li>
              ))}
            </ul>
          </section>
        )}
        {job.skills.length > 0 && (
          <section>
            <h3 className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-faint">
              Skills {score !== null && <span className="normal-case tracking-normal text-lime">· you match {score}%</span>}
            </h3>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {job.skills.map((s) => (
                <span key={s} className={cn("rounded-lg px-2.5 py-1 text-[13px] ring-1", have.has(s.toLowerCase()) ? "bg-lime/10 text-lime ring-lime/30" : "bg-fg/[0.04] text-mute ring-line")}>
                  {have.has(s.toLowerCase()) && <Check size={11} className="mr-1 inline" />}{s}
                </span>
              ))}
            </div>
          </section>
        )}
        {job.desc && (
          <section>
            <h3 className="text-[11px] font-medium uppercase tracking-[0.14em] text-faint">About the role</h3>
            <div className="relative mt-2">
              <p className="whitespace-pre-line text-[13.5px] leading-relaxed text-mute">{job.desc}</p>

            </div>
            <a href={job.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm text-violet hover:underline">
              Read the full posting <ArrowUpRight size={14} />
            </a>
          </section>
        )}
      </div>
    </Modal>
  );
}
