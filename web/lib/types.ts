export type Job = {
  id: string;
  title: string;
  company: string;
  logo: string | null;
  url: string;
  source: string;
  trust: "verified" | "board";
  city: string | null;
  mode: "Remote" | "Hybrid" | "Onsite";
  remote_india: "yes" | "check" | null;
  category: string;
  level: string;
  skills: string[];
  years: string | null;
  posted: string;
  est: boolean; // true when the source gave no posting date (time = when we first saw it)
  day: boolean; // source only gives the day ("Posted 3 days ago"), not the time
  tier: string | null; // company type: Big Tech & MNC, AI Labs, Indian unicorns, Mid-size & startups (null = job board)
  salary: string | null;
  easy_apply: boolean;
  summary: string | null;
  highlights: string[];
  desc: string;
  loc_text: string;
};

export type Story = {
  id: string;
  title: string;
  url: string;
  source: string;
  section: string;
  image: string | null;
  published: string;
  excerpt: string;
  also: string[];
  summary?: string | null;
  why?: string | null;
  tag?: string | null;
};

export type Radar = {
  models: { id: string; likes: number; downloads: number; task: string | null; url: string }[];
  repos: { name: string; desc: string; stars: number; lang: string | null; url: string }[];
};

type Count = { name: string; count: number };

export type Meta = {
  generated_at: string;
  unavailable_companies?: string[];
  totals: { jobs: number; companies: number; tracked_companies: number; new_24h: number; remote_india: number; verified: number };
  by_category: (Count & { delta: number | null })[];
  by_city: Count[];
  top_companies: (Count & { logo: string | null })[];
  top_skills: Count[];
  sources: Record<string, number>;
  by_tier?: Count[];
  history: { date: string; total: number }[];
};
