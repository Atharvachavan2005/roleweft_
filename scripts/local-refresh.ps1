# Optional manual refresh. Stop if the checkout has diverged or the fetch fails.
$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot)
git pull --ff-only
if ($LASTEXITCODE) { throw "Pull failed" }
python pipeline/run.py --no-llm
if ($LASTEXITCODE) { throw "Refresh failed" }
git add web/public/data pipeline/state pipeline/companies.json
git diff --cached --quiet
if ($LASTEXITCODE -ne 0) { git commit -m "data: local refresh"; git push }
