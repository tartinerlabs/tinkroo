CREATE TABLE "blocked_users" (
	"user_id" text,
	"blocked_user_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "blocked_users_pkey" PRIMARY KEY("user_id","blocked_user_id")
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" text PRIMARY KEY,
	"alerts" jsonb DEFAULT '{}' NOT NULL,
	"quiet_hours" boolean DEFAULT false NOT NULL,
	"quiet_from" integer DEFAULT 22 NOT NULL,
	"quiet_until" integer DEFAULT 8 NOT NULL,
	"share_usage" boolean DEFAULT true NOT NULL,
	"travel_km" integer,
	"usual_material" text,
	"usual_colour_id" text,
	"ask_other_makers" boolean DEFAULT false NOT NULL,
	"company_name" text,
	"company_uen" text,
	"stripe_customer_id" text UNIQUE,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "web_push_subscriptions" (
	"endpoint" text PRIMARY KEY,
	"user_id" text NOT NULL,
	"session_id" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "maker_profiles" ADD COLUMN "break_until" timestamp;--> statement-breakpoint
ALTER TABLE "maker_profiles" ADD COLUMN "max_jobs" integer;--> statement-breakpoint
ALTER TABLE "maker_profiles" ADD COLUMN "request_max_km" integer;--> statement-breakpoint
ALTER TABLE "maker_profiles" ADD COLUMN "request_min_cents" integer;--> statement-breakpoint
ALTER TABLE "maker_profiles" ADD COLUMN "request_max_pieces" integer;--> statement-breakpoint
ALTER TABLE "maker_profiles" ADD COLUMN "first_message" text;--> statement-breakpoint
ALTER TABLE "maker_profiles" ADD COLUMN "usual_days" integer;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "session_id" text;--> statement-breakpoint
ALTER TABLE "push_tokens" ADD COLUMN "has_quiet_channel" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "order_payments" ADD COLUMN "commission_cents" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "blocked_users_blocked_user_id_index" ON "blocked_users" ("blocked_user_id");--> statement-breakpoint
CREATE INDEX "web_push_subscriptions_user_id_index" ON "web_push_subscriptions" ("user_id");--> statement-breakpoint
ALTER TABLE "push_tokens" ADD CONSTRAINT "push_tokens_session_id_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "blocked_users" ADD CONSTRAINT "blocked_users_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "blocked_users" ADD CONSTRAINT "blocked_users_blocked_user_id_users_id_fkey" FOREIGN KEY ("blocked_user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "web_push_subscriptions" ADD CONSTRAINT "web_push_subscriptions_user_id_users_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "web_push_subscriptions" ADD CONSTRAINT "web_push_subscriptions_session_id_sessions_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE;