CREATE TABLE rooms (
  id integer PRIMARY KEY AUTOINCREMENT NOT NULL,
  name text DEFAULT '' NOT NULL,
  member_ids text DEFAULT '[]' NOT NULL,
  sort_order integer DEFAULT 0 NOT NULL,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN room_id integer;
