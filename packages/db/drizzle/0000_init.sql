CREATE TABLE IF NOT EXISTS "bottles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"parent_id" uuid,
	"root_id" uuid,
	"depth" integer DEFAULT 0 NOT NULL,
	"level_seed" bigint NOT NULL,
	"tide" varchar(16) NOT NULL,
	"inherited_placements" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"placement" jsonb,
	"note" varchar(40) DEFAULT '' NOT NULL,
	"replay" "bytea" NOT NULL,
	"replay_hash" varchar(8) NOT NULL,
	"score" integer NOT NULL,
	"outcome" varchar(8) NOT NULL,
	"ticks" integer NOT NULL,
	"sealed_by" uuid NOT NULL,
	"sealed_at" timestamp with time zone DEFAULT now() NOT NULL,
	"day" integer NOT NULL,
	"share_code" varchar(16),
	"share_claimed_at" timestamp with time zone,
	"status" varchar(8) DEFAULT 'drifting' NOT NULL,
	"catches" integer DEFAULT 0 NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "bottles_share_code_unique" UNIQUE("share_code")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "catches" (
	"bottle_id" uuid NOT NULL,
	"player_id" uuid NOT NULL,
	"caught_at" timestamp with time zone DEFAULT now() NOT NULL,
	"day" integer NOT NULL,
	CONSTRAINT "catches_bottle_id_player_id_pk" PRIMARY KEY("bottle_id","player_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "devices" (
	"id" uuid PRIMARY KEY NOT NULL,
	"player_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "entitlements" (
	"player_id" uuid NOT NULL,
	"sku" varchar(32) NOT NULL,
	"source" varchar(16) DEFAULT 'stripe' NOT NULL,
	"stripe_session_id" text,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"livemode" boolean DEFAULT false NOT NULL,
	CONSTRAINT "entitlements_player_id_sku_pk" PRIMARY KEY("player_id","sku")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "magic_links" (
	"token_hash" text PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"device_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "players" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text,
	"display_name" varchar(24) DEFAULT 'a sailor' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "players_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "stripe_events" (
	"id" text PRIMARY KEY NOT NULL,
	"type" text NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tide_days" (
	"day" integer PRIMARY KEY NOT NULL,
	"tide" varchar(16) NOT NULL,
	"decayed_count" integer DEFAULT 0 NOT NULL,
	"ran_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "bottles" ADD CONSTRAINT "bottles_sealed_by_players_id_fk" FOREIGN KEY ("sealed_by") REFERENCES "public"."players"("id") ON DELETE no action ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "catches" ADD CONSTRAINT "catches_bottle_id_bottles_id_fk" FOREIGN KEY ("bottle_id") REFERENCES "public"."bottles"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "catches" ADD CONSTRAINT "catches_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "devices" ADD CONSTRAINT "devices_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "entitlements" ADD CONSTRAINT "entitlements_player_id_players_id_fk" FOREIGN KEY ("player_id") REFERENCES "public"."players"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION
 WHEN duplicate_object THEN null;
END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bottles_parent_idx" ON "bottles" USING btree ("parent_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bottles_drifting_idx" ON "bottles" USING btree ("status","sealed_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bottles_day_score_idx" ON "bottles" USING btree ("day","score");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "devices_player_idx" ON "devices" USING btree ("player_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "entitlements_session_sku" ON "entitlements" USING btree ("stripe_session_id","sku");