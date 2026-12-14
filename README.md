# Roleweft

[Open Roleweft](https://roleweft.pages.dev) · [Daily refresh runs](https://github.com/Atharvachavan2005/job_finder_knowledge_spreader/actions/workflows/daily.yml)

Roleweft answers a practical question for people looking for tech work in India. Which skill would complete the most job tag lists in my target market?

## Try it

1. Add Python, SQL and AWS. Choose your city, experience level and role, or save a shortlist and switch to Saved.
2. In **One skill away**, open a group to inspect the postings behind it. A role counts if you have at least one of its tags and exactly one tag is missing. The ranking counts roles, then distinct employer names. Fully matched roles appear separately. A missing tag may be optional. The score counts all extracted tags, up to eight per role. It does not estimate interview odds.
3. Download the CSV to inspect employer and posting links. The three tiles show the leading groups. The export recalculates groups using direct employer listings only. Third-party job boards are excluded.
4. Check in to remember the IDs across the whole board. On your next visit, filter to listings absent at check-in. An employer returning after a feed outage can show up again. Skills, bookmarks and the last check-in stay in browser storage.

## Develop

Use Python 3.12 and Node 24. From the repository root run the following commands.

```powershell
python -m pip install -r pipeline/requirements.txt
python pipeline/test_classify.py
python pipeline/test_refresh.py
python pipeline/run.py --no-llm
cd web
npm ci
npm run dev
```

The committed snapshot is enough for frontend development. Live collection can take many minutes. The default model provider is off locally. The scheduled workflow uses Gemma through the free Gemini API, with the key stored as the GEMINI_API_KEY repository secret. Without that secret it runs on rules only. It passes no Apify key. Optional local overrides belong in an untracked .env file. Never publish keys or private candidate data.

## Operations

- GitHub Actions requests a refresh at 00:17 UTC (05:47 IST) daily on main. Start one manually under Actions → Daily refresh → Run workflow. Start times can slip. Keep Actions enabled and allow the workflow to push data to main.
- The Python pipeline reads public job sources, RSS feeds and launch data. It filters jobs, tracks IDs, deduplicates, discovers employers and writes web/public/data. The tracked pipeline/state directory contains public feed caches and history. The workflow uses the GitHub Actions bot identity for data commits.
- The frontend checks public GitHub raw metadata for a newer edition and validates the row count before showing it. If upstream fails, it uses the bundled export. Keep the repo public and update the root in web/components/app.tsx if it moves. A data refresh needs no Cloudflare credentials.
- Empty runs and drops below half the previous count fail before publication. Inspect failed feeds before changing the threshold. No method covers all vacancies. Queries have limits, role and remote labels are inferred, and an unavailable employer may disappear for an edition. Job dates can be missing. The date filters exclude undated jobs.
- UI changes require a new static deployment. From web run npm run build, then wrangler pages deploy out --project-name roleweft --branch main. See [web checks](web/README.md).

## Product experiment

Ask two placement officers to pick a city, an entry-level role family and a syllabus. Use the CSV to check whether one additional lab would address a repeated gap across several employers. Review the actual descriptions with them before choosing a lab. Offer a four-week pilot at a test price of ₹2,500 per department for a weekly report, a reviewed shortlist and one practical assignment. Measure repeat usage, applications and interview invitations with voluntary aggregate feedback. Keep applicant search free. Validate demand and source permissions before charging. Billing is outside this release.
