import { sql } from "drizzle-orm";
import {
  pgTable, uuid, text, varchar, integer, bigint, timestamp, jsonb, customType, index, uniqueIndex, primaryKey, boolean,
} from "drizzle-orm/pg-core";

const bytea = customType<{ data: Uint8Array; driverData: Uint8Array }>({ dataType: () => "bytea" });

export const players = pgTable("players", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").unique(),
  displayName: varchar("display_name", { length: 24 }).notNull().default("a sailor"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Anonymous device identities; several devices map to one player after magic-link sign-in. */
export const devices = pgTable("devices", {
  id: uuid("id").primaryKey(),
  playerId: uuid("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index("devices_player_idx").on(t.playerId)]);

export const magicLinks = pgTable("magic_links", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  deviceId: uuid("device_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
});

export const bottles = pgTable("bottles", {
  id: uuid("id").primaryKey().defaultRandom(),
  parentId: uuid("parent_id"),
  rootId: uuid("root_id"),
  depth: integer("depth").notNull().default(0),
  levelSeed: bigint("level_seed", { mode: "number" }).notNull(),
  /** Tide the sealer's run (and therefore the ghost) was played under. */
  tide: varchar("tide", { length: 16 }).notNull(),
  inheritedPlacements: jsonb("inherited_placements").notNull().default(sql`'[]'::jsonb`),
  placement: jsonb("placement"),
  note: varchar("note", { length: 40 }).notNull().default(""),
  /** gzip-compressed JSON replay. */
  replay: bytea("replay").notNull(),
  replayHash: varchar("replay_hash", { length: 8 }).notNull(),
  score: integer("score").notNull(),
  outcome: varchar("outcome", { length: 8 }).notNull(),
  ticks: integer("ticks").notNull(),
  sealedBy: uuid("sealed_by").notNull().references(() => players.id),
  sealedAt: timestamp("sealed_at", { withTimezone: true }).notNull().defaultNow(),
  day: integer("day").notNull(),
  /** Friend share code; while set and unclaimed, only the code holder can catch it. */
  shareCode: varchar("share_code", { length: 16 }).unique(),
  shareClaimedAt: timestamp("share_claimed_at", { withTimezone: true }),
  status: varchar("status", { length: 8 }).notNull().default("drifting"), // drifting | ashore
  catches: integer("catches").notNull().default(0),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
}, (t) => [
  index("bottles_parent_idx").on(t.parentId),
  index("bottles_drifting_idx").on(t.status, t.sealedAt),
  index("bottles_day_score_idx").on(t.day, t.score),
]);

export const catches = pgTable("catches", {
  bottleId: uuid("bottle_id").notNull().references(() => bottles.id, { onDelete: "cascade" }),
  playerId: uuid("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
  caughtAt: timestamp("caught_at", { withTimezone: true }).notNull().defaultNow(),
  day: integer("day").notNull(),
}, (t) => [primaryKey({ columns: [t.bottleId, t.playerId] })]);

export const tideDays = pgTable("tide_days", {
  day: integer("day").primaryKey(),
  tide: varchar("tide", { length: 16 }).notNull(),
  decayedCount: integer("decayed_count").notNull().default(0),
  ranAt: timestamp("ran_at", { withTimezone: true }).notNull().defaultNow(),
});

export const entitlements = pgTable("entitlements", {
  playerId: uuid("player_id").notNull().references(() => players.id, { onDelete: "cascade" }),
  sku: varchar("sku", { length: 32 }).notNull(),
  source: varchar("source", { length: 16 }).notNull().default("stripe"),
  stripeSessionId: text("stripe_session_id"),
  grantedAt: timestamp("granted_at", { withTimezone: true }).notNull().defaultNow(),
  livemode: boolean("livemode").notNull().default(false),
}, (t) => [primaryKey({ columns: [t.playerId, t.sku] }), uniqueIndex("entitlements_session_sku").on(t.stripeSessionId, t.sku)]);

/** Every processed Stripe event id, so webhook retries are no-ops. */
export const stripeEvents = pgTable("stripe_events", {
  id: text("id").primaryKey(),
  type: text("type").notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
});
