ALTER TABLE messages ADD COLUMN attachments text NOT NULL DEFAULT '[]';
--> statement-breakpoint
UPDATE members SET description = replace(replace(description, ' · 默认首回', ''), '默认首回', '') WHERE description LIKE '%默认首回%';
