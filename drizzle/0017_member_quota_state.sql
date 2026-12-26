ALTER TABLE members ADD COLUMN quota_state TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN quota_state_at INTEGER;
