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
