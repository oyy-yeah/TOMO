CREATE TABLE folders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  collapsed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
INSERT INTO folders (name, sort_order, collapsed, created_at) VALUES ('国外 AI', 0, 0, CAST(strftime('%s', 'now') AS INTEGER) * 1000), ('国内 AI', 1, 0, CAST(strftime('%s', 'now') AS INTEGER) * 1000), ('本地', 2, 0, CAST(strftime('%s', 'now') AS INTEGER) * 1000);
--> statement-breakpoint
ALTER TABLE members ADD COLUMN folder_id INTEGER;
--> statement-breakpoint
ALTER TABLE members ADD COLUMN avatar_emoji TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN avatar_color TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE members ADD COLUMN avatar_blob_key TEXT NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE conversations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  member_id INTEGER NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN conversation_id INTEGER;
