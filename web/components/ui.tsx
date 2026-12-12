"use client";

import { animate, motion, useInView } from "motion/react";
import { Moon, Sun, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/** Company logo on a white tile (looks right in both themes); a coloured monogram if there's no logo. */
export function Logo({ src, name, size = 40 }: { src: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const box = { width: size, height: size, borderRadius: size * 0.28 };
  if (src && !broken)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt="" style={box} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)}
        className="shrink-0 bg-white object-contain p-1 ring-1 ring-line" />
    );
  const h = [...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <span aria-hidden style={{ ...box, fontSize: size * 0.42, background: `linear-gradient(135deg, hsl(${h} 70% 55%), hsl(${h + 40} 70% 38%))` }}
      className="grid shrink-0 place-items-center font-semibold text-white ring-1 ring-line">
      {name.trim()[0]?.toUpperCase() ?? "?"}
    </span>
  );
}

export function CountUp({ value, className }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  useEffect(() => {
    if (!inView || !ref.current) return;
    const el = ref.current;
    const final = value.toLocaleString("en-IN");
    const c = animate(0, value, { duration: 1.4, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => (el.textContent = Math.round(v).toLocaleString("en-IN")) });
    const t = setTimeout(() => (el.textContent = final), 1800); // if frames are throttled (background tab), still land on the real number
    return () => {
      c.stop();
      clearTimeout(t);
    };
  }, [inView, value]);
  // renders the real number first, so it is correct even where animation never runs
  return <span ref={ref} className={cn("tabular-nums", className)}>{value.toLocaleString("en-IN")}</span>;
}

/** `group` makes the active pill slide between chips (single-choice groups only). */
export function Chip({ active, onClick, children, count, group, dot }:
  { active?: boolean; onClick?: () => void; children: ReactNode; count?: number; group?: string; dot?: React.CSSProperties }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={cn("relative shrink-0 rounded-full px-3.5 py-1.5 text-[13px] transition-colors outline-none focus-visible:ring-2 focus-visible:ring-violet",
        active ? "text-ink" : "bg-fg/[0.03] text-mute ring-1 ring-line hover:text-fg hover:ring-line-strong")}>
      {active && <motion.span layoutId={group ? `chip-${group}` : undefined} className="absolute inset-0 bg-fg" style={{ borderRadius: 999 }} transition={{ type: "spring", stiffness: 500, damping: 40 }} />}
      <span className="relative flex items-center gap-1.5">
        {dot && <span style={dot} className="hue-fill size-2 rounded-full" />}
        {children}
        {count !== undefined && <span className={cn("tabular-nums text-[11px]", active ? "text-ink/60" : "text-faint")}>{count}</span>}
      </span>
    </button>
  );
}

export function Pill({ children, tone = "plain", className }: { children: ReactNode; tone?: "plain" | "violet" | "lime" | "warn"; className?: string }) {
  const tones = {
    plain: "bg-fg/[0.04] text-mute ring-line",
    violet: "bg-violet/10 text-violet ring-violet/25",
    lime: "bg-lime/10 text-lime ring-lime/25",
    warn: "bg-warn/10 text-warn ring-warn/30",
  };
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] ring-1", tones[tone], className)}>{children}</span>;
}

/** Centered sheet that morphs out of the card with the same layoutId. Portalled so sticky headers can't cover it. */
export function Modal({ onClose, layoutId, label, children }: { onClose: () => void; layoutId?: string; label: string; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
      prev?.focus({ preventScroll: true });
    };
  }, [onClose]);
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={label}>
      <motion.div className="absolute inset-0 bg-black/60 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.div layoutId={layoutId} style={{ borderRadius: 24 }} transition={{ type: "spring", stiffness: 420, damping: 38 }}
        initial={layoutId ? undefined : { opacity: 0, y: 40 }} animate={layoutId ? undefined : { opacity: 1, y: 0 }} exit={layoutId ? undefined : { opacity: 0, y: 40 }}
        className="border border-line-strong bg-panel relative max-h-[92dvh] w-full max-w-2xl overflow-y-auto overscroll-contain shadow-2xl">
        <button ref={closeRef} onClick={onClose} aria-label="Close"
          className="absolute right-4 top-4 z-10 grid size-9 place-items-center rounded-full bg-fg/5 text-mute ring-1 ring-line transition hover:bg-fg/10 hover:text-fg outline-none focus-visible:ring-2 focus-visible:ring-violet">
          <X size={16} />
        </button>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1, transition: { delay: 0.12 } }} exit={{ opacity: 0, transition: { duration: 0.05 } }}>
          {children}
        </motion.div>
      </motion.div>
    </div>,
    document.body,
  );
}

/** Sets --x/--y for the .spotlight hover glow. */
export function spot(e: React.MouseEvent<HTMLElement>) {
  const r = e.currentTarget.getBoundingClientRect();
  e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
  e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
}

// ---------- light / dark ----------
const THEME_EVENT = "lumen:theme";
function onTheme(cb: () => void) {
  window.addEventListener(THEME_EVENT, cb);
  return () => window.removeEventListener(THEME_EVENT, cb);
}

export function ThemeToggle() {
  const theme = useSyncExternalStore(onTheme, () => document.documentElement.dataset.theme ?? "dark", () => "dark");
  const dark = theme === "dark";
  const flip = (e: React.MouseEvent<HTMLButtonElement>) => {
    const next = dark ? "light" : "dark";
    const apply = () => {
      document.documentElement.dataset.theme = next;
      localStorage.setItem("lumen:theme", next);
      window.dispatchEvent(new Event(THEME_EVENT));
    };
    const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
    if (!doc.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return apply();
    const r = e.currentTarget.getBoundingClientRect(); // the new theme spreads out from the button
    document.documentElement.style.setProperty("--vt-x", `${r.left + r.width / 2}px`);
    document.documentElement.style.setProperty("--vt-y", `${r.top + r.height / 2}px`);
    doc.startViewTransition(apply);
  };
  return (
    <button onClick={flip} aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      className="relative grid size-9 place-items-center overflow-hidden rounded-xl bg-fg/[0.04] text-mute ring-1 ring-line transition hover:text-fg hover:ring-line-strong">
      <motion.span key={theme} initial={{ y: 16, rotate: -90, opacity: 0 }} animate={{ y: 0, rotate: 0, opacity: 1 }} transition={{ type: "spring", stiffness: 400, damping: 20 }}>
        {dark ? <Moon size={16} /> : <Sun size={16} />}
      </motion.span>
    </button>
  );
}
