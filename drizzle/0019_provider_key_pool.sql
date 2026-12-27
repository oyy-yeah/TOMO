ALTER TABLE members ADD COLUMN key_provider text NOT NULL DEFAULT '';
--> statement-breakpoint
CREATE TABLE provider_keys (
  id integer PRIMARY KEY AUTOINCREMENT,
  owner_key text NOT NULL DEFAULT 'owner',
  provider_id text NOT NULL,
  endpoint text NOT NULL DEFAULT '',
  key_cipher text NOT NULL,
  created_at integer NOT NULL,
  updated_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX provider_keys_owner_provider_uidx ON provider_keys (owner_key, provider_id);
--> statement-breakpoint
CREATE TABLE key_vault (
  id integer PRIMARY KEY,
  master_key text NOT NULL,
  created_at integer NOT NULL
);
