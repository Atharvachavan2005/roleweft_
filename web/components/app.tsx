"use client";

import { MotionConfig, motion } from "motion/react";
import { ArrowUp, Briefcase, Radio } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Job, Meta, Radar, Story } from "@/lib/types";
import { cn, hoursSince, timeAgo } from "@/lib/utils";
import Jobs from "./jobs";
import Pulse from "./pulse";
import { ThemeToggle } from "./ui";

type Data = { jobs: Job[]; meta: Meta; news: { stories: Story[]; radar: Radar } };
type Tab = "jobs" | "pulse";

// the tab lives in the URL hash (#pulse), so it can be linked and survives refresh
function onHash(cb: () => void) {
  window.addEventListener("hashchange", cb);
  return () => window.removeEventListener("hashchange", cb);
}

export default function App() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);
  const tab = useSyncExternalStore(onHash, () => (location.hash === "#pulse" ? "pulse" : "jobs"), () => "jobs") as Tab;
  const [category, setCategory] = useState<string | null>(null); // Pulse chart click -> filtered Jobs view

  useEffect(() => {
    const controller = new AbortController();
    const get = async (url: string) => {
      const response = await fetch(url, {
        cache: "no-store", referrerPolicy: "no-referrer",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
      });
      if (!response.ok) throw Error(String(response.status));
      return response.json();
    };
    const load = async (root: string, meta: Meta, version = "") => {
      const [jobs, news] = await Promise.all([get(root + "jobs.json" + version), get(root + "news.json" + version)]);
      if (!Array.isArray(jobs) || jobs.length !== meta.totals.jobs || !Array.isArray(news?.stories)) throw Error("Incomplete edition");
      if (!controller.signal.aborted) setData({ jobs, meta, news });
    };
    async function edition() {
      const local = await get("/data/meta.json");
      if (process.env.NODE_ENV === "production") {
        const root = "https://raw.githubusercontent.com/Atharvachavan2005/job_finder_knowledge_spreader/main/web/public/data/";
        try {
          const latest = await get(root + "meta.json");
          if (Date.parse(latest.generated_at) > Date.parse(local.generated_at)) {
            await load(root, latest, "?edition=" + encodeURIComponent(latest.generated_at));
            return;
          }
        } catch {
          // A missing or incomplete upstream edition must not blank the job board.
        }
      }
      if (!controller.signal.aborted) await load("/data/", local);
    }
    edition().catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);

  const go = (t: Tab) => {
    history.replaceState(null, "", t === "pulse" ? "#pulse" : location.pathname + location.search);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-dvh overflow-x-clip">
        <Header tab={tab} setTab={go} updated={data?.meta.generated_at} />
        <main className="relative mx-auto max-w-6xl px-4 pb-24 sm:px-6">
          {error ? (
            <Empty />
          ) : (
            // the new tab swaps in at once and animates in; no exit wait, so a tab can never get stuck hidden
            <motion.div key={tab} initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
              {tab === "jobs" ? (
                <Jobs jobs={data?.jobs} meta={data?.meta} category={category} setCategory={setCategory} />
              ) : (
                <Pulse stories={data?.news.stories} radar={data?.news.radar} meta={data?.meta}
                  openCategory={(c) => { setCategory(c); go("jobs"); }} />
              )}
            </motion.div>
          )}
        </main>
        <footer className="relative border-t border-line py-8 text-center text-xs text-faint">
          <p className="mx-auto mb-3 max-w-xl px-4">Skills, saved jobs and check-ins stay in this browser. Listings can close between updates. Always check the original posting.</p>
          Jobs from company career pages (Greenhouse, Lever, Ashby, SmartRecruiters, Workday, Amazon Jobs) and <a className="underline" href="https://himalayas.app/">Himalayas</a>, <a className="underline" href="https://remotive.com/">Remotive</a>, <a className="underline" href="https://jobicy.com/">Jobicy</a>. News from the original publishers.
        </footer>
        <BackToTop />
      </div>
    </MotionConfig>
  );
}

function Header({ tab, setTab, updated }: { tab: Tab; setTab: (t: Tab) => void; updated?: string }) {
  const tabs = [
    { id: "jobs" as const, label: "Jobs", icon: Briefcase },
    { id: "pulse" as const, label: "Pulse", icon: Radio },
  ];
  return (
    <header className="sticky top-0 z-40 border-b border-line-strong bg-ink px-4 sm:px-6">
      <nav className="mx-auto flex max-w-6xl items-center justify-between gap-1 py-3 sm:px-6">
        <a href="#" onClick={(e) => { e.preventDefault(); setTab("jobs"); }} className="flex items-center gap-2.5 pl-1 outline-none">
          <span aria-hidden className="size-8 shrink-0 bg-[url('/weft.svg')] bg-contain" />
          <span className="font-serif text-[1.55rem] font-bold tracking-[-.055em] sm:text-3xl">Roleweft</span>
        </a>

        <div className="flex items-center gap-1 rounded-xl bg-fg/[0.03] p-1 ring-1 ring-line" role="tablist">
          {tabs.map(({ id, label, icon: Icon }) => (
            <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}
              className={cn("relative flex items-center gap-1.5 rounded-lg px-2 sm:px-3.5 py-1.5 text-sm transition-colors outline-none focus-visible:ring-2 focus-visible:ring-violet",
                tab === id ? "text-fg" : "text-mute hover:text-fg")}>
              {tab === id && <motion.span layoutId="tab-pill" className="absolute inset-0 bg-fg/[0.08] ring-1 ring-line-strong" style={{ borderRadius: 8 }} transition={{ type: "spring", stiffness: 500, damping: 38 }} />}
              <Icon size={14} className="relative hidden sm:block" />
              <span className="relative">{label}</span>
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3 pr-1">
          <span className="hidden items-center gap-2 text-xs text-mute md:flex">
            <span className="relative flex size-2">
              <span className="absolute inline-flex size-full  rounded-full bg-lime opacity-60" />
              <span className={cn("relative inline-flex size-2 rounded-full", updated && hoursSince(updated)>36 ? "bg-warn" : "bg-lime")} />
            </span>
            {updated ? <>Updated {timeAgo(updated)}</> : "Loading…"}
          </span>
          <ThemeToggle />
        </div>
      </nav>
    </header>
  );
}

function BackToTop() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const on = () => setShow(window.scrollY > 1400);
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <motion.button initial={false} animate={{ opacity: show ? 1 : 0, y: show ? 0 : 16, pointerEvents: show ? "auto" : "none" }}
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} aria-label="Back to top"
      className="fixed bottom-6 right-6 z-40 grid size-11 place-items-center rounded-full bg-panel text-fg shadow-[var(--card-shadow)] ring-1 ring-line-strong transition hover:text-violet">
      <ArrowUp size={18} />
    </motion.button>
  );
}

function Empty() {
  return (
    <div className="mx-auto mt-32 max-w-md rounded-2xl border border-line bg-panel p-8 text-center">
      <p className="font-serif text-3xl italic">No data yet</p>
      <p className="mt-3 text-sm text-mute">
        We couldn’t load the latest edition. <button className="underline" onClick={() => location.reload()}>Try again</button>
      </p>
    </div>
  );
}
