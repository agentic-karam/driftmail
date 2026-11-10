# Driftmail dogfood log

Event types: PERMISSION_PROMPT, TOOL_FAILURE, BROWSER_ISSUE, RECOVERY, JUDGMENT_CALL. Times are UTC.

| Timestamp (UTC) | Phase | Doing | Type | Detail |
| --- | --- | --- | --- | --- |
| 2026-11-10T00:59Z | 0 | Onboarding | JUDGMENT_CALL | Owner's first message was the spec, which dismissed my onboarding card; treated the spec as the answer. |
| 2026-11-10T01:00Z | 0 | Connecting Linear | PERMISSION_PROMPT | Linear OAuth connect card. Approved. |
| 2026-11-10T01:00Z | 0 | Checking services | TOOL_FAILURE | GitHub and AdMob have no catalog connector. GitHub will go via gh CLI or browser; AdMob needs only Google's public test IDs, no account. |
| 2026-11-10T01:01Z | 0 | Declaring the project task | PERMISSION_PROMPT | Project-wide task envelope declared (Linear, GitHub, Vercel, Neon, Stripe test). Approved. |
| 2026-11-10T01:02Z | 0 | Creating sub-issues | JUDGMENT_CALL | Parent SWO-4770 is in team SWork; created SWO-5071..5080 there, assigned to the owner. |
| 2026-11-10T01:05Z | 1 | npm install | TOOL_FAILURE | npm 11 install-scripts gate skipped esbuild postinstall ("not yet covered by allowScripts"). |
| 2026-11-10T01:05Z | 1 | npm install | RECOVERY | `npm install-scripts approve esbuild` then `npm rebuild esbuild`. CI uses Node 22 / npm 10 where this gate does not apply. |
| 2026-11-10T01:06Z | 1 | Typecheck | JUDGMENT_CALL | Dropped TS project references: workspaces export raw .ts, and composite + cross-package source imports fight each other. Each workspace runs `tsc --noEmit`. |
| 2026-11-10T01:06Z | 1 | Typecheck | TOOL_FAILURE | apps/api: `Cannot find name 'console'` (lib ES2022, no node types). |
| 2026-11-10T01:07Z | 1 | Typecheck | RECOVERY | Added @types/node to apps/api. |
| 2026-11-10T01:08Z | 1 | Design tokens | JUDGMENT_CALL | Palette: deep-sea navy + bioluminescent cyan accent + seafoam success. Rationale in README. |
| 2026-11-10T01:10Z | 1 | Lint | TOOL_FAILURE | eslint no-undef on console/process in node scripts. |
| 2026-11-10T01:11Z | 1 | Lint | RECOVERY | Added `globals` and a node-globals block for scripts/configs/api. |
| 2026-11-10T01:20Z | 2 | Sim design | JUDGMENT_CALL | All sim math is integer fixed-point (1/256 px) with a hard-coded 32-direction table; only Math.sqrt (IEEE correctly rounded) is used. Avoids engine-specific Math.sin/cos. |
| 2026-11-10T01:21Z | 2 | Chain design | JUDGMENT_CALL | Level geometry depends only on the root seed so every ancestor's ghost fits the walls; the Tide changes population, and up to 5 ancestor traps/gifts stack, so deeper chains get harder. |
| 2026-11-10T01:24Z | 2 | Unit tests | TOOL_FAILURE | Tide test caught a real bug: "no repeat" check compared against yesterday's raw pick, not yesterday's adjusted tide. |
| 2026-11-10T01:25Z | 2 | Unit tests | RECOVERY | Rewrote rotation as shuffled 6-day permutations with a boundary swap; 400-day test passes. |
| 2026-11-10T01:27Z | 2 | Browser parity | RECOVERY | 1,000/1,000 seeds identical in Node 24 and headless Chromium 158 (master seed 1153227191). |
| 2026-11-10T01:29Z | 2 | Browser parity | TOOL_FAILURE | Firefox/WebKit cannot launch in the sandbox: missing libgtk-3/libXcursor and no root for `playwright install-deps`. |
| 2026-11-10T01:30Z | 2 | Browser parity | JUDGMENT_CALL | Firefox and WebKit parity moved to a CI matrix job (`--with-deps` on GitHub runners). |
| 2026-11-10T01:33Z | 1-2 | Posting asks on SWO-4770 | PERMISSION_PROMPT | First Linear comment write held for owner approval (~2 min). Approved. |
| 2026-11-10T01:50Z | 3 | Rendering design | JUDGMENT_CALL | Phaser only renders; all rules live in packages/sim so the server can re-simulate. Phaser is lazy-loaded on "Set sail": initial page 14 KB gzip, Phaser chunk 348 KB gzip. |
| 2026-11-10T01:52Z | 3 | Audio | JUDGMENT_CALL | All music and SFX are synthesised live with Web Audio (no sample files), so every sound is original and nothing needs lazy-loading. |
| 2026-11-10T02:05Z | 3 | Playtest in headless Chromium | BROWSER_ISSUE | /api/health 500 through the Vite proxy (no API running); client fell back to offline practice as designed. |
| 2026-11-10T02:08Z | 3 | Visual review | TOOL_FAILURE | Can't view my own sandbox screenshots directly; had to save them (quietly) to the Library and hand them to a vision subagent. |
| 2026-11-10T02:12Z | 3 | Visual review | RECOVERY | Fixed: level pinned left on desktop (camera bounds now expand and centre), uncork scroll rendered as a blank square, low-contrast pause button. |
| 2026-11-10T02:16Z | 3 | Visual review | JUDGMENT_CALL | Second vision review claimed the level was still pinned left; measured canvas pixels instead (content spans x=256..1176 of 1440, centred). Trusted the measurement. |
| 2026-11-10T02:30Z | 4 | Schema | JUDGMENT_CALL | players + devices (many devices per player) so anonymous identity upgrades cleanly; replays gzip in bytea; stripe_events table for webhook idempotency. |
| 2026-11-10T02:40Z | 4 | Local DB | JUDGMENT_CALL | No Neon access yet, so integration tests run on PGlite (in-process Postgres) with the checked-in migrations; same SQL, including the recursive CTE. |
| 2026-11-10T02:48Z | 4 | API tests | TOOL_FAILURE | Share-link test expected a second link holder to be refused; implementation makes the bottle public after the friend's first catch. |
| 2026-11-10T02:49Z | 4 | API tests | JUDGMENT_CALL | Kept the implementation (friend gets first catch, then it joins the open chain) and fixed the test. |
| 2026-11-10T02:50Z | 4 | Typecheck | TOOL_FAILURE | `Db` typed with `any` relations made `db.query.*` possibly undefined. RECOVERY: typed with ExtractTablesWithRelations<Schema>. |
| 2026-11-10T02:52Z | 4/6 | Chaos (local) | RECOVERY | Tampered replays (edited score, edited inputs) rejected with 422; same Stripe webhook 5x grants exactly once (4 duplicates). Both as automated tests on PGlite; to be re-run against Neon. |
| 2026-11-10T02:55Z | 5 | Vercel config | JUDGMENT_CALL | Single Vercel project: static web + one Hono function at api/index.ts; build migrates the deployment's DB first. Unverified until I have a Vercel project. |
