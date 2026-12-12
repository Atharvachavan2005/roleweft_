import type { Job } from "./types";

export function skillGaps(jobs: Job[], mine: string[]) {
  const known = new Set(mine.map(s => s.toLowerCase()));
  const complete: Job[] = [];
  const groups = new Map<string, Job[]>();
  for (const job of jobs) {
    if (!job.skills.length) continue;
    const missing = job.skills.filter(s => !known.has(s.toLowerCase()));
    if (!missing.length) complete.push(job);
    // A single, unrelated tag is too little evidence to recommend a role.
    if (missing.length !== 1 || job.skills.length < 2) continue;
    const key = missing[0];
    const rows = groups.get(key) ?? [];
    rows.push(job);
    groups.set(key, rows);
  }
  const ranked = Array.from(groups, ([skill, roles]) => ({
    skill, roles, employers: new Set(roles.map(j => j.company)).size,
  })).sort((a,b) => b.roles.length - a.roles.length || b.employers - a.employers || a.skill.localeCompare(b.skill));
  return { complete, groups, ranked };
}
