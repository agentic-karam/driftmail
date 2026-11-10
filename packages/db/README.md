# @driftmail/db

Neon Postgres via Drizzle. Migrations live in `drizzle/` and are generated from `src/schema.ts`:

```bash
npm run db:generate -w @driftmail/db   # after editing the schema
DATABASE_URL=... npm run db:migrate -w @driftmail/db
```

- Ancestry: `ancestry()` walks parents with a recursive CTE (capped at 200 hops).
- Replays: stored gzip-compressed in `bottles.replay` (bytea).
- Previews: each Vercel preview gets its own Neon branch (Neon's Vercel integration sets `DATABASE_URL`);
  `scripts/vercel-build.mjs` migrates it on every deploy, so a deleted branch self-heals on redeploy.
- Tests run against PGlite (in-process Postgres) with the same checked-in migrations.
