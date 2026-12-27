// Postgres 版表结构：与 server/src/schema.ts（SQLite，Muse 空间）一一对应，
// 独立部署构建时由 standalone/build.mjs 把 actions.ts 的 ./schema 重定向到这里。
// 字段名/默认值/枚举与 SQLite 版保持一致，业务代码不感知方言。
import { boolean, index, integer, pgTable, serial, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

const ts = (name: string) => timestamp(name, { mode: "date", withTimezone: true });

export const settings = pgTable("settings", {
  id: integer("id").primaryKey(),
  goal: text("goal").notNull().default(""),
  prefs: text("prefs").notNull().default(""),
  wallpaperImage: text("wallpaper_image").notNull().default(""),
  updatedAt: ts("updated_at").notNull().$defaultFn(() => new Date()),
});

export const members = pgTable("members", {
  id: serial("id").primaryKey(),
  ownerKey: text("owner_key").notNull().default("owner"),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  description: text("description").notNull().default(""),
  kind: text("kind", { enum: ["owner", "secretary", "member"] }).notNull().default("member"),
  agentType: text("agent_type", { enum: ["chat", "work", "manual"] }).notNull().default("chat"),
  accessType: text("access_type", { enum: ["vendor", "local", "manual"] }).notNull().default("manual"),
  connectionStatus: text("connection_status", { enum: ["connected", "pending", "manual"] }).notNull().default("pending"),
  presence: text("presence", { enum: ["online", "standby"] }).notNull().default("standby"),
  endpoint: text("endpoint").notNull().default(""),
  model: text("model").notNull().default(""),
  apiKey: text("api_key").notNull().default(""),
  keyProvider: text("key_provider").notNull().default(""),
  command: text("command").notNull().default(""),
  workdir: text("workdir").notNull().default(""),
  machine: text("machine", { enum: ["local", "server", ""] }).notNull().default(""),
  accessNote: text("access_note").notNull().default(""),
  personaPreset: text("persona_preset").notNull().default(""),
  speakingStyle: text("speaking_style").notNull().default(""),
  personaCustom: text("persona_custom").notNull().default(""),
  workDuties: text("work_duties").notNull().default(""),
  workStyle: text("work_style").notNull().default(""),
  workCustom: text("work_custom").notNull().default(""),
  usagePercent: integer("usage_percent"),
  quotaState: text("quota_state").notNull().default(""),
  quotaStateAt: ts("quota_state_at"),
  folderId: integer("folder_id"),
  avatarEmoji: text("avatar_emoji").notNull().default(""),
  avatarColor: text("avatar_color").notNull().default(""),
  avatarBlobKey: text("avatar_blob_key").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
});

export const providerKeys = pgTable("provider_keys", {
  id: serial("id").primaryKey(),
  ownerKey: text("owner_key").notNull().default("owner"),
  providerId: text("provider_id").notNull(),
  endpoint: text("endpoint").notNull().default(""),
  keyCipher: text("key_cipher").notNull(),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
  updatedAt: ts("updated_at").notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("provider_keys_owner_provider_uidx").on(t.ownerKey, t.providerId),
]);

export const keyVault = pgTable("key_vault", {
  id: integer("id").primaryKey(),
  masterKey: text("master_key").notNull(),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
});

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  machineName: text("machine_name").notNull().default(""),
  location: text("location", { enum: ["local", "server"] }).notNull().default("local"),
  path: text("path").notNull().default(""),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
});

export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  assigneeId: integer("assignee_id"),
  projectId: integer("project_id"),
  status: text("status", { enum: ["pending", "in_progress", "done"] }).notNull().default("pending"),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
  updatedAt: ts("updated_at").notNull().$defaultFn(() => new Date()),
});

export const memberUsage = pgTable("member_usage", {
  memberId: integer("member_id").primaryKey(),
  promptTokens: integer("prompt_tokens").notNull().default(0),
  completionTokens: integer("completion_tokens").notNull().default(0),
  totalTokens: integer("total_tokens").notNull().default(0),
  calls: integer("calls").notNull().default(0),
  updatedAt: ts("updated_at").notNull().$defaultFn(() => new Date()),
});

export const folders = pgTable("folders", {
  id: serial("id").primaryKey(),
  ownerKey: text("owner_key").notNull().default("owner"),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  collapsed: boolean("collapsed").notNull().default(false),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
});

export const rooms = pgTable("rooms", {
  id: serial("id").primaryKey(),
  ownerKey: text("owner_key").notNull().default("owner"),
  name: text("name").notNull().default(""),
  memberIds: text("member_ids").notNull().default("[]"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
  updatedAt: ts("updated_at").notNull().$defaultFn(() => new Date()),
});

export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  ownerKey: text("owner_key").notNull().default("owner"),
  memberId: integer("member_id").notNull(),
  title: text("title").notNull().default(""),
  createdBy: text("created_by").notNull().default("owner"),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
  updatedAt: ts("updated_at").notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("conversations_member_updated_idx").on(t.memberId, t.updatedAt),
]);

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  ownerKey: text("owner_key").notNull().default("owner"),
  senderId: integer("sender_id"),
  senderName: text("sender_name").notNull().default(""),
  kind: text("kind", { enum: ["user", "member", "system", "task"] }).notNull().default("member"),
  content: text("content").notNull(),
  attachments: text("attachments").notNull().default("[]"),
  taskId: integer("task_id"),
  conversationId: integer("conversation_id"),
  roomId: integer("room_id"),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("messages_conversation_id_idx").on(t.conversationId, t.id),
  index("messages_room_id_idx").on(t.roomId, t.id),
  index("messages_created_at_idx").on(t.createdAt),
]);

export const authUsers = pgTable("auth_users", {
  id: serial("id").primaryKey(),
  username: text("username").notNull(),
  displayName: text("display_name").notNull().default(""),
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  disabled: boolean("disabled").notNull().default(false),
  failedCount: integer("failed_count").notNull().default(0),
  lockedUntil: ts("locked_until"),
  prefs: text("prefs").notNull().default(""),
  wallpaperImage: text("wallpaper_image").notNull().default(""),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
  lastLoginAt: ts("last_login_at"),
}, (t) => [
  index("auth_users_username_idx").on(t.username),
]);

export const inviteCodes = pgTable("invite_codes", {
  id: serial("id").primaryKey(),
  codeHash: text("code_hash").notNull(),
  label: text("label").notNull().default(""),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  maxUses: integer("max_uses").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  usedBy: text("used_by").notNull().default(""),
  expiresAt: ts("expires_at"),
  revoked: boolean("revoked").notNull().default(false),
  createdBy: text("created_by").notNull().default(""),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("invite_codes_hash_idx").on(t.codeHash),
]);

export const authSessions = pgTable("auth_sessions", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  tokenHash: text("token_hash").notNull(),
  expiresAt: ts("expires_at").notNull(),
  createdAt: ts("created_at").notNull().$defaultFn(() => new Date()),
  lastSeenAt: ts("last_seen_at").notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("auth_sessions_token_idx").on(t.tokenHash),
  index("auth_sessions_user_idx").on(t.userId),
]);

export const authAttempts = pgTable("auth_attempts", {
  id: serial("id").primaryKey(),
  key: text("key").notNull(),
  count: integer("count").notNull().default(0),
  windowStart: ts("window_start").notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("auth_attempts_key_idx").on(t.key),
]);
