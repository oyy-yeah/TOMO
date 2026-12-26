ALTER TABLE members ADD COLUMN owner_key text NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE folders ADD COLUMN owner_key text NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN owner_key text NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE conversations ADD COLUMN owner_key text NOT NULL DEFAULT 'owner';
--> statement-breakpoint
ALTER TABLE messages ADD COLUMN owner_key text NOT NULL DEFAULT 'owner';
--> statement-breakpoint
CREATE INDEX members_owner_key_idx ON members (owner_key);
--> statement-breakpoint
CREATE INDEX rooms_owner_key_idx ON rooms (owner_key);
--> statement-breakpoint
CREATE INDEX messages_owner_key_idx ON messages (owner_key);
--> statement-breakpoint
CREATE TABLE auth_users (
  id integer PRIMARY KEY AUTOINCREMENT,
  username text NOT NULL,
  display_name text NOT NULL DEFAULT '',
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'member',
  disabled integer NOT NULL DEFAULT 0,
  failed_count integer NOT NULL DEFAULT 0,
  locked_until integer,
  prefs text NOT NULL DEFAULT '',
  wallpaper_image text NOT NULL DEFAULT '',
  created_at integer NOT NULL,
  last_login_at integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX auth_users_username_unique ON auth_users (username);
--> statement-breakpoint
CREATE TABLE invite_codes (
  id integer PRIMARY KEY AUTOINCREMENT,
  code_hash text NOT NULL,
  label text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'member',
  max_uses integer NOT NULL DEFAULT 1,
  used_count integer NOT NULL DEFAULT 0,
  used_by text NOT NULL DEFAULT '',
  expires_at integer,
  revoked integer NOT NULL DEFAULT 0,
  created_by text NOT NULL DEFAULT '',
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX invite_codes_hash_unique ON invite_codes (code_hash);
--> statement-breakpoint
CREATE TABLE auth_sessions (
  id integer PRIMARY KEY AUTOINCREMENT,
  user_id integer NOT NULL,
  token_hash text NOT NULL,
  expires_at integer NOT NULL,
  created_at integer NOT NULL,
  last_seen_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX auth_sessions_token_unique ON auth_sessions (token_hash);
--> statement-breakpoint
CREATE INDEX auth_sessions_user_idx ON auth_sessions (user_id);
--> statement-breakpoint
CREATE TABLE auth_attempts (
  id integer PRIMARY KEY AUTOINCREMENT,
  key text NOT NULL,
  count integer NOT NULL DEFAULT 0,
  window_start integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX auth_attempts_key_unique ON auth_attempts (key);
