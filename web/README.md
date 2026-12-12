# Roleweft web checks

Run these from web using Node 24 and Python on PATH.

```powershell
npm ci
node tests/gaps.mjs
npm run lint
npm run build
npm run start
```

In another terminal in web, run `npx playwright test`. The tests use Edge on Windows. Elsewhere run `npx playwright install chromium` first. The local static server listens on 127.0.0.1 port 3000. Tests block external requests to exercise the bundled fallback.
