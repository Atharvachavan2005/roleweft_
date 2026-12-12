"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Job } from "./types";

export function cn(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function hoursSince(iso: string) {
  return (Date.now() - new Date(iso).getTime()) / 36e5;
}

export function timeAgo(iso: string) {
  const h = hoursSince(iso);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m ago`;
  if (h < 24) return `${Math.round(h)}h ago`;
  const d = Math.round(h / 24);
  return d < 30 ? `${d}d ago` : `${Math.round(d / 30)}mo ago`;
}

/** "3h ago", or an honest label when the source didn't list a date. */
export function postedLabel(job: Job) {
  if (job.day) {
    const d = Math.floor(hoursSince(job.posted) / 24);
    return d === 0 ? "today" : d === 1 ? "yesterday" : `${d}d ago`;
  }
  if (!job.est) return timeAgo(job.posted);
  return hoursSince(job.posted) < 48 ? `spotted ${timeAgo(job.posted)}` : "date not listed";
}

// one fixed hue per section / company type (identity colour; the label is always shown next to it)
const HUES: Record<string, number> = {
  "Software Engineering": 212, "AI / ML": 268, "Data": 184, "Backend": 232, "Frontend": 14, "Full Stack": 322,
  "Mobile": 142, "DevOps / Cloud": 36, "Security": 354, "QA / Test": 86, "Embedded / Hardware": 54, "Product & Design": 296,
  "Big Tech & MNC": 222, "AI Labs": 268, "Indian unicorns": 28, "Mid-size & startups": 152, "Remote job boards": 200,
  "AI": 268, "India": 28, "Tech": 222, "Dev": 152,
};
export const hue = (name: string | null | undefined) => ({ "--h": HUES[name ?? ""] ?? 30 }) as React.CSSProperties;

export const fmt =(n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));

/** Share of the job's listed skills that you have. */
export function matchScore(job: Job, mine: string[]) {
  if (!mine.length || !job.skills.length) return null;
  const have = new Set(mine.map((s) => s.toLowerCase()));
  const hits = job.skills.filter((s) => have.has(s.toLowerCase())).length;
  return Math.min(100, Math.round((100 * hits) / job.skills.length));
}

export function where(job: Job) {
  if (job.mode === "Remote") return job.remote_india === "yes" ? "Remote · India OK" : "Remote · check eligibility";
  return [job.city ?? "India", job.mode === "Hybrid" ? "Hybrid" : null].filter(Boolean).join(" · ");
}

// tiny localStorage store shared across components (saved jobs, your skills)
const listeners = new Set<() => void>();
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
}

export function useStored<T>(key: string, fallback: T): [T, (v: T) => void] {
  const raw = useSyncExternalStore(subscribe, () => localStorage.getItem(key), () => null);
  // parse only when the stored string changes, so callers get a stable value for memo deps
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => (raw ? (JSON.parse(raw) as T) : fallback), [raw]);
  const set = useCallback(
    (v: T) => {
      localStorage.setItem(key, JSON.stringify(v));
      listeners.forEach((l) => l());
    },
    [key],
  );
  return [value, set];
}
