CREATE TABLE "demo_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"visitor" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "llm_cache" ADD COLUMN "user_id" uuid;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "gemini_key_enc" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "gemini_key_hint" varchar(8);--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "gemini_key_added_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "demo_runs_created_idx" ON "demo_runs" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "llm_cache" ADD CONSTRAINT "llm_cache_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;