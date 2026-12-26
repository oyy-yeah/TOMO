ALTER TABLE members ADD COLUMN agent_type TEXT NOT NULL DEFAULT 'chat';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN api_key TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN command TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN workdir TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN machine TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN access_note TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN usage_percent INTEGER;
--> statement-breakpoint
UPDATE members SET agent_type = 'manual' WHERE kind = 'owner';
--> statement-breakpoint
CREATE TABLE projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  machine_name TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT 'local',
  path TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE tasks ADD COLUMN project_id INTEGER;
