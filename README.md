# Driftmail

An asynchronous message-in-a-bottle roguelite. Every 3-5 minute run is built from the previous
player's sealed bottle: their seeded level, a deterministic ghost of their run, one trap or gift
they placed, and a note of up to 40 characters.

Tracking: Linear SWO-4770 (one sub-issue per phase). Friction log: [DOGFOOD_LOG.md](DOGFOOD_LOG.md).
Asset licences: [ASSETS.md](ASSETS.md).

## Layout

| Path | What |
| --- | --- |
| `apps/web` | Vite + Phaser 3 client, PWA, Capacitor shell |
| `apps/api` | Hono API, deployed as Vercel serverless functions |
| `packages/sim` | Shared deterministic simulation (client and server run the same code) |
| `packages/db` | Neon Postgres schema, Drizzle ORM, checked-in migrations |
| `packages/ui` | Design tokens (colour, radii, spacing, blur, shadow/glow, motion) |

## Getting started

```bash
npm install
cp .env.example .env   # fill in your own TEST-mode values, never commit .env
npm run dev            # web on :5173 (proxies /api to :8787)
npm run dev -w @driftmail/api
npm run lint && npm run typecheck && npm test && npm run build
```

## Palette: deep-sea bioluminescence

Backgrounds are a navy "abyss" ramp (`#06121F` base). The single primary accent is a
bioluminescent cyan (`#3CE7F0`), the light that marks anything alive or important: the current
Tide, the primary button, a caught bottle. The single success colour is seafoam (`#5EF2A6`).
Why: the game is set on a night ocean, so glowing light on dark water is the natural metaphor,
and a cool cyan reads clearly through frosted glass without fighting the warm amber/coral used
sparingly for warnings and damage. The light theme uses a deeper cyan (`#0A7F8C`) so the accent
still meets WCAG AA on pale glass. All text pairs are checked for AA in `packages/ui`.

## Guardrails

Stripe and ads run in **test mode only**. Secrets come from environment variables; see
`.env.example`.
