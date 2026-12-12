"use client";

import { AnimatePresence, motion, useInView } from "motion/react";
import { ArrowUpRight, Boxes, GitFork, Heart, Layers, Lightbulb, Newspaper, Star, TrendingDown, TrendingUp } from "lucide-react";
import { useMemo, useRef, useState, type ReactNode } from "react";
import type { Meta, Radar, Story } from "@/lib/types";
import { cn, fmt, hue, timeAgo } from "@/lib/utils";
import { Chip, CountUp, Logo, Modal, Pill, spot } from "./ui";

const SECTIONS = ["All", "AI", "India", "Tech", "Dev"];

type Props = { stories?: Story[]; radar?: Radar; meta?: Meta; openCategory: (c: string) => void };

export default function Pulse({ stories, radar, meta, openCategory }: Props) {
  const [section, setSection] = useState("All");
  const [open, setOpen] = useState<Story | null>(null);
  const [more, setMore] = useState(false);
  const list = useMemo(() => (stories ?? []).filter((s) => section === "All" || s.section === section), [stories, section]);
  // lead with the most-covered story that has a picture
  const lead = useMemo(() => [...list].filter((s) => s.image).sort((a, b) => b.also.length - a.also.length)[0] ?? list[0], [list]);
  const rest = list.filter((s) => s !== lead);
  const visible = more ? rest : rest.slice(0, 10);

  return (
    <>
      <section className="pt-16 sm:pt-20">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-[12px] font-medium uppercase tracking-[0.2em] text-violet">The Pulse</motion.p>
        <motion.h1 initial={{ opacity: 0, y: 12, filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="mt-3 max-w-3xl text-[clamp(2.2rem,5.5vw,4rem)] font-semibold leading-[1.03] tracking-[-0.035em]">
          What moved in tech, <span className="text-gradient font-serif font-normal italic">in sixty seconds.</span>
        </motion.h1>
        <p className="mt-4 max-w-xl text-[15.5px] text-mute">AI launches, Indian startup news and what developers are reading, summarised and ranked by how many outlets covered it.</p>
        <div className="no-scrollbar mt-8 flex gap-2 overflow-x-auto">
          {SECTIONS.map((s) => (
            <Chip key={s} group="section" active={section === s} onClick={() => setSection(s)} dot={s === "All" ? undefined : hue(s)}
              count={s === "All" ? stories?.length : stories?.filter((x) => x.section === s).length}>{s}</Chip>
          ))}
        </div>
      </section>

      {!stories ? (
        <div className="mt-6 grid gap-3 md:grid-cols-3">{Array.from({ length: 6 }, (_, i) => <div key={i} className={cn("skeleton rounded-2xl", i === 0 ? "h-[420px] md:col-span-2 md:row-span-2" : "h-[200px]")} />)}</div>
      ) : (
        <section className="mt-6 grid auto-rows-auto gap-3 md:grid-cols-3">
          {lead && <LeadStory s={lead} onOpen={() => setOpen(lead)} />}
          {visible.map((s, i) => <StoryCard key={s.id} s={s} i={i} onOpen={() => setOpen(s)} />)}
        </section>
      )}
      {rest.length > 10 && !more && (
        <div className="mt-6 text-center">
          <button onClick={() => setMore(true)} className="rounded-full bg-fg/[0.04] px-5 py-2 text-sm text-fg ring-1 ring-line transition hover:bg-fg/[0.08]">
            Show {rest.length - 10} more stories
          </button>
        </div>
      )}

      {radar && (radar.models.length > 0 || radar.repos.length > 0) && <LaunchRadar radar={radar} />}
      {meta && <Market meta={meta} openCategory={openCategory} />}

      <AnimatePresence>{open && <StoryModal s={open} onClose={() => setOpen(null)} />}</AnimatePresence>
    </>
  );
}

function Img({ src, className }: { src: string | null; className?: string }) {
  const [ok, setOk] = useState(true);
  if (!src || !ok)
    return <div className={cn("bg-panel-2 bg-[radial-gradient(circle_at_30%_20%,color-mix(in_oklab,var(--violet)_35%,transparent),transparent_60%),radial-gradient(circle_at_80%_90%,color-mix(in_oklab,var(--lime)_15%,transparent),transparent_50%)]", className)} />;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setOk(false)} className={cn("object-cover", className)} />;
}

function StoryMeta({ s }: { s: Story }) {
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-faint">
      <span className="text-mute">{s.source}</span>· {timeAgo(s.published)}
      {s.also.length > 0 && <span className="text-violet">· +{s.also.length} sources</span>}
    </span>
  );
}

function SectionDot({ s }: { s: Story }) {
  return <span style={hue(s.section)} className="hue-fill inline-block size-1.5 rounded-full" />;
}

function LeadStory({ s, onOpen }: { s: Story; onOpen: () => void }) {
  return (
    <motion.article layoutId={`story-${s.id}`} style={{ borderRadius: 20 }} onClick={onOpen} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onOpen()} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
      className="group relative min-h-[420px] cursor-pointer overflow-hidden border border-line outline-none focus-visible:ring-2 focus-visible:ring-violet md:col-span-2 md:row-span-2">
      <Img src={s.image} className="absolute inset-0 size-full transition-transform duration-[1.2s] ease-out group-hover:scale-[1.04]" />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-black/75 to-black/5" />
      <div className="relative flex h-full flex-col justify-end p-6 text-white sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[#c6ff3d] px-2.5 py-0.5 text-[11.5px] font-medium text-black">Top story</span>
          {s.tag && <span className="rounded-full bg-white/15 px-2.5 py-0.5 text-[11.5px] backdrop-blur">{s.tag}</span>}
        </div>
        <h2 className="mt-3 max-w-2xl text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-[2rem]">{s.title}</h2>
        {s.summary && <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-white/80">{s.summary}</p>}
        <p className="mt-4 text-[12px] text-white/60">{s.source} · {timeAgo(s.published)}{s.also.length > 0 && ` · +${s.also.length} sources`}</p>
      </div>
    </motion.article>
  );
}

function StoryCard({ s, i, onOpen }: { s: Story; i: number; onOpen: () => void }) {
  return (
    <motion.article layoutId={`story-${s.id}`} style={{ borderRadius: 18 }} onClick={onOpen} onMouseMove={spot} role="button" tabIndex={0}
      onKeyDown={(e) => e.key === "Enter" && onOpen()}
      initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }} transition={{ duration: 0.5, delay: (i % 3) * 0.06 }}
      className="spotlight group flex cursor-pointer flex-col overflow-hidden border border-line bg-panel/90 outline-none transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-[var(--card-shadow)] focus-visible:ring-2 focus-visible:ring-violet">
      <div className="relative aspect-[16/8] overflow-hidden">
        <Img src={s.image} className="size-full transition-transform duration-700 group-hover:scale-[1.05]" />
        {s.tag && <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-0.5 text-[11.5px] text-white backdrop-blur">{s.tag}</span>}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <p className="flex items-center gap-1.5 text-[11.5px] uppercase tracking-wider text-faint"><SectionDot s={s} />{s.section}</p>
        <h3 className="mt-1.5 line-clamp-2 text-[15px] font-medium leading-snug tracking-[-0.01em]">{s.title}</h3>
        {(s.summary || s.excerpt) && <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-mute">{s.summary || s.excerpt}</p>}
        <div className="mt-auto pt-3"><StoryMeta s={s} /></div>
      </div>
    </motion.article>
  );
}

function StoryModal({ s, onClose }: { s: Story; onClose: () => void }) {
  return (
    <Modal layoutId={`story-${s.id}`} onClose={onClose} label={s.title}>
      <div className="relative aspect-[16/8] overflow-hidden">
        <Img src={s.image} className="size-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-panel to-transparent" />
      </div>
      <div className="-mt-10 px-6 pb-7 sm:px-8">
        <div className="relative flex flex-wrap gap-2">
          {s.tag && <Pill tone="violet">{s.tag}</Pill>}
          <Pill><SectionDot s={s} />{s.section}</Pill>
        </div>
        <h2 className="relative mt-3 text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-[1.75rem]">{s.title}</h2>
        <div className="mt-2"><StoryMeta s={s} /></div>
        {s.summary && <p className="mt-5 text-[15.5px] leading-relaxed text-fg">{s.summary}</p>}
        {s.why && (
          <div className="mt-5 flex gap-3 rounded-xl bg-lime/[0.07] p-4 ring-1 ring-lime/25">
            <Lightbulb size={18} className="mt-0.5 shrink-0 text-lime" />
            <div>
              <p className="text-[11px] font-medium uppercase tracking-[0.14em] text-lime">Why it matters</p>
              <p className="mt-1 text-[14px] text-fg/90">{s.why}</p>
            </div>
          </div>
        )}
        {s.excerpt && !s.summary && <p className="mt-5 text-[14px] leading-relaxed text-mute">{s.excerpt}</p>}
        {s.also.length > 0 && <p className="mt-5 text-[13px] text-mute">Also covered by <span className="text-fg">{s.also.join(", ")}</span></p>}
        <a href={s.url} target="_blank" rel="noopener noreferrer"
          className="mt-6 flex h-11 items-center justify-center gap-2 rounded-xl bg-fg text-[14.5px] font-medium text-ink transition hover:opacity-90">
          Read on {s.source} <ArrowUpRight size={16} />
        </a>
      </div>
    </Modal>
  );
}

function Heading({ icon, kicker, title }: { icon: ReactNode; kicker: string; title: ReactNode }) {
  return (
    <div>
      <p className="flex items-center gap-2 text-[12px] font-medium uppercase tracking-[0.2em] text-violet">{icon}{kicker}</p>
      <h2 className="mt-2 text-[clamp(1.6rem,3.5vw,2.4rem)] font-semibold tracking-[-0.03em]">{title}</h2>
    </div>
  );
}

function LaunchRadar({ radar }: { radar: Radar }) {
  return (
    <section className="mt-24">
      <Heading icon={<Boxes size={13} />} kicker="Launch radar" title={<>New models & repos <span className="font-serif font-normal italic text-mute">trending this week</span></>} />
      <div className="mt-8 grid gap-3 lg:grid-cols-2">
        <RadarList title="Trending on Hugging Face" icon={<Layers size={15} />}
          rows={radar.models.map((m) => ({ key: m.id, url: m.url, title: m.id.split("/")[1] ?? m.id, sub: `${m.id.split("/")[0]}${m.task ? ` · ${m.task}` : ""}`,
            stat: <><Heart size={12} />{fmt(m.likes)}</> }))} />
        <RadarList title="Fastest-rising new repos on GitHub" icon={<GitFork size={15} />}
          rows={radar.repos.map((r) => ({ key: r.name, url: r.url, title: r.name, sub: r.desc || r.lang || "", stat: <><Star size={12} />{fmt(r.stars)}</> }))} />
      </div>
    </section>
  );
}

function RadarList({ title, icon, rows }: { title: string; icon: ReactNode; rows: { key: string; url: string; title: string; sub: string; stat: ReactNode }[] }) {
  return (
    <div className="rounded-2xl border border-line bg-panel/80 p-2">
      <p className="flex items-center gap-2 px-3 pb-2 pt-3 text-sm font-medium text-fg">{icon}{title}</p>
      <ol>
        {rows.slice(0, 8).map((r, i) => (
          <motion.li key={r.key} initial={{ opacity: 0, x: -8 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }} transition={{ delay: i * 0.04 }}>
            <a href={r.url} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-3 rounded-xl px-3 py-2.5 transition hover:bg-fg/[0.04]">
              <span className="w-5 text-right font-mono text-xs tabular-nums text-faint">{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] text-fg group-hover:text-violet">{r.title}</span>
                <span className="block truncate text-[12px] text-faint">{r.sub}</span>
              </span>
              <span className="flex items-center gap-1 text-[12px] tabular-nums text-mute">{r.stat}</span>
            </a>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}

// ---------- market pulse: built only from our own job data ----------

function Market({ meta, openCategory }: { meta: Meta; openCategory: (c: string) => void }) {
  const t = meta.totals;
  return (
    <section className="mt-24">
      <Heading icon={<Newspaper size={13} />} kicker="Market pulse" title={<>Who&apos;s hiring in India, <span className="font-serif font-normal italic text-mute">right now</span></>} />
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          ["Open roles", t.jobs, "across tracked sources", 222],
          ["New in 24h", t.new_24h, "before the last refresh", 14],
          ["Remote · India OK", t.remote_india, "work from anywhere in India", 268],
          ["Companies hiring", t.companies, `including remote boards`, 152],
        ].map(([label, v, sub, h]) => (
          <div key={label as string} className="relative overflow-hidden rounded-2xl border border-line bg-panel/80 p-5">
            <span style={{ ["--h" as string]: h }} className="hue-fill absolute inset-x-0 top-0 h-[3px]" />
            <p className="text-[13px] text-mute">{label}</p>
            <p className="mt-2 text-3xl font-semibold tracking-tight"><CountUp value={v as number} /></p>
            <p className="mt-1 text-[12px] text-faint">{sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <Panel title="Openings by role" note="Click a role to see its jobs">
          <Bars rows={meta.by_category} total={t.jobs} onPick={openCategory} colored />
        </Panel>
        <Panel title="Skills companies ask for" note="Share of open roles that mention each skill">
          <Bars rows={meta.top_skills.slice(0, 12)} total={t.jobs} />
        </Panel>
        <Panel title="Where the jobs are">
          <Bars rows={meta.by_city} total={t.jobs} />
        </Panel>
        <Panel title="Hiring the most">
          <ol className="grid grid-cols-1 gap-1 sm:grid-cols-2">
            {meta.top_companies.map((c, i) => (
              <li key={c.name} className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-fg/[0.03]">
                <span className="w-4 text-right font-mono text-xs text-faint">{i + 1}</span>
                <Logo src={c.logo} name={c.name} size={30} />
                <span className="min-w-0 flex-1 truncate text-[14px]">{c.name}</span>
                <span className="text-[13px] tabular-nums text-mute">{c.count}</span>
              </li>
            ))}
          </ol>
        </Panel>
        {meta.by_tier && meta.by_tier.length > 0 && (
          <Panel title="By company type">
            <Bars rows={meta.by_tier} total={t.jobs} colored />
          </Panel>
        )}
        <Panel title="Open roles over time">
          <Trend history={meta.history} />
        </Panel>
      </div>
    </section>
  );
}

function Panel({ title, note, children, className }: { title: string; note?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-line bg-panel/80 p-5", className)}>
      <div className="mb-4 flex items-baseline justify-between gap-3">
        <h3 className="text-[15px] font-medium">{title}</h3>
        {note && <span className="text-[12px] text-faint">{note}</span>}
      </div>
      {children}
    </div>
  );
}

/** Horizontal bars with labelled values and hover detail. `colored` gives each row its category colour (label shown beside it). */
function Bars({ rows, total, onPick, colored }: { rows: { name: string; count: number; delta?: number | null }[]; total: number; onPick?: (n: string) => void; colored?: boolean }) {
  const [hover, setHover] = useState<string | null>(null);
  const ref = useRef<HTMLUListElement>(null);
  const shown = useInView(ref, { once: true, margin: "-40px" }); // watch the list: a 0-width bar never "enters" view
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul ref={ref} className="space-y-1">
      {rows.map((r, i) => {
        const pct = Math.round((100 * r.count) / Math.max(1, total));
        const Row = onPick ? "button" : "div";
        return (
          <li key={r.name}>
            <Row {...(onPick ? { onClick: () => onPick(r.name), type: "button" as const } : {})}
              onMouseEnter={() => setHover(r.name)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(r.name)} onBlur={() => setHover(null)}
              aria-label={`${r.name}: ${r.count} roles, ${pct}% of all`}
              className={cn("grid w-full grid-cols-[minmax(0,9.5rem)_1fr_auto] items-center gap-3 rounded-lg px-2 py-1.5 text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-violet",
                onPick && "cursor-pointer", hover === r.name && "bg-fg/[0.04]")}>
              <span className="flex items-center gap-2 truncate text-[13px] text-fg/90">
                {colored && <span style={hue(r.name)} className="hue-fill size-2 shrink-0 rounded-full" />}{r.name}
              </span>
              <span className="relative h-2 rounded-full bg-fg/[0.05]">
                <motion.span style={{ ...(colored ? hue(r.name) : {}), opacity: hover && hover !== r.name ? 0.45 : 1 }}
                  className={cn("absolute inset-y-0 left-0 rounded-full", colored ? "hue-fill" : "bg-violet")}
                  initial={{ width: 0 }} animate={{ width: shown ? `${(100 * r.count) / max}%` : 0 }}
                  transition={{ duration: 0.9, delay: i * 0.035, ease: [0.16, 1, 0.3, 1] }} />
              </span>
              <span className="flex min-w-[4.5rem] items-center justify-end gap-2 text-[12.5px] tabular-nums">
                {hover === r.name ? <span className="text-mute">{pct}%</span> : r.delta != null && r.delta !== 0 && (
                  <span className="flex items-center gap-0.5 text-faint" title="Change vs a week ago">
                    {r.delta > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}{Math.abs(r.delta)}%
                  </span>
                )}
                <span className="text-fg">{r.count}</span>
              </span>
            </Row>
          </li>
        );
      })}
    </ul>
  );
}

function Trend({ history }: { history: Meta["history"] }) {
  const [hi, setHi] = useState<number | null>(null);
  if (history.length < 2)
    return <p className="py-6 text-center text-sm text-mute">The trend line fills in as the daily runs add up. Check back after a few days.</p>;
  const W = 800, H = 160, P = 8;
  const max = Math.max(...history.map((h) => h.total)), min = Math.min(...history.map((h) => h.total));
  const x = (i: number) => P + (i * (W - 2 * P)) / (history.length - 1);
  const y = (v: number) => H - P - ((v - min) / Math.max(1, max - min)) * (H - 2 * P - 20);
  const line = history.map((h, i) => `${i ? "L" : "M"}${x(i)},${y(h.total)}`).join(" ");
  const p = hi !== null ? history[hi] : history[history.length - 1];
  return (
    <div>
      <p className="text-sm text-mute"><span className="text-2xl font-semibold tabular-nums text-fg">{p.total.toLocaleString("en-IN")}</span> roles on {new Date(p.date).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</p>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 h-40 w-full" role="img" aria-label="Open roles per day" onMouseLeave={() => setHi(null)}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round((((e.clientX - r.left) / r.width) * W - P) / ((W - 2 * P) / (history.length - 1)));
          setHi(Math.max(0, Math.min(history.length - 1, i)));
        }}>
        <defs>
          <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--violet)" stopOpacity="0.28" />
            <stop offset="1" stopColor="var(--violet)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line} L${x(history.length - 1)},${H} L${x(0)},${H} Z`} fill="url(#area)" />
        <path d={line} fill="none" stroke="var(--violet)" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        {hi !== null && (
          <>
            <line x1={x(hi)} x2={x(hi)} y1={0} y2={H} stroke="var(--line-strong)" vectorEffect="non-scaling-stroke" />
            <circle cx={x(hi)} cy={y(history[hi].total)} r="5" fill="var(--violet)" stroke="var(--panel)" strokeWidth="2" />
          </>
        )}
      </svg>
    </div>
  );
}
