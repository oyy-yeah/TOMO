import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  goal: text("goal").notNull().default(""),
  // 界面设置 JSON（外观/个性化/壁纸选择/透明度/默认推理等），服务端持久化，刷新不丢
  prefs: text("prefs").notNull().default(""),
  // 自定义壁纸图片 dataURL（客户端压缩后的 JPEG），与 prefs 分开存避免每次改设置都重传
  wallpaperImage: text("wallpaper_image").notNull().default(""),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const members = sqliteTable("members", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // 数据隔离作用域：'owner' = Muse 主人空间数据（协作者共享使用层）；
  // 'user:<id>' = 独立部署注册用户的私人工作区，互不可见
  ownerKey: text("owner_key").notNull().default("owner"),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  description: text("description").notNull().default(""),
  kind: text("kind", { enum: ["owner", "secretary", "member"] }).notNull().default("member"),
  // chat = 聊天 AI（厂商 API / 本地 Ollama）；work = 工作 agent（CLI 型）；manual = 手动
  agentType: text("agent_type", { enum: ["chat", "work", "manual"] }).notNull().default("chat"),
  accessType: text("access_type", { enum: ["vendor", "local", "manual"] }).notNull().default("manual"),
  connectionStatus: text("connection_status", { enum: ["connected", "pending", "manual"] }).notNull().default("pending"),
  presence: text("presence", { enum: ["online", "standby"] }).notNull().default("standby"),
  endpoint: text("endpoint").notNull().default(""),
  model: text("model").notNull().default(""),
  // API Key 只存服务端配置，getState 永不回显明文，只返回 hasApiKey
  apiKey: text("api_key").notNull().default(""),
  // Key 来源：'' = 用上面单独填的 api_key；非空 = 服务商 id（如 deepseek/openrouter），
  // 调用时从 provider_keys 池里取该服务商的 Key（加密存），bot 本身不复制一份
  keyProvider: text("key_provider").notNull().default(""),
  // 工作 agent 配置
  command: text("command").notNull().default(""),
  workdir: text("workdir").notNull().default(""),
  machine: text("machine", { enum: ["local", "server", ""] }).notNull().default(""),
  accessNote: text("access_note").notNull().default(""),
  // 性格角色设定（聊天 bot）：性格预设 id + 说话风格预设 id + 自定义补充，
  // 服务端注入系统提示真生效；协作者不下发
  personaPreset: text("persona_preset").notNull().default(""),
  speakingStyle: text("speaking_style").notNull().default(""),
  personaCustom: text("persona_custom").notNull().default(""),
  // 工作设定（工作 agent）：工作职责 + 工作风格预设 id + 自定义补充
  workDuties: text("work_duties").notNull().default(""),
  workStyle: text("work_style").notNull().default(""),
  workCustom: text("work_custom").notNull().default(""),
  usagePercent: integer("usage_percent"),
  // 额度状态：'' = 未知/正常，'insufficient' = 上次调用被厂商明确报余额不足/欠费
  // （智谱 1113 等查不到余额的厂商靠它在左栏/底栏标灰；调用成功或换 Key 后清除）
  quotaState: text("quota_state").notNull().default(""),
  quotaStateAt: integer("quota_state_at", { mode: "timestamp_ms" }),
  // 文件夹分组（国外 AI / 国内 AI / 本地…），null = 未分组
  folderId: integer("folder_id"),
  // 头像：上传图片存 blob（只存 key）；emoji/底色为预设头像
  avatarEmoji: text("avatar_emoji").notNull().default(""),
  avatarColor: text("avatar_color").notNull().default(""),
  avatarBlobKey: text("avatar_blob_key").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

/* Key 池：按服务商统一存一份 API Key（AES-GCM 加密，key_cipher 非明文），
 * 建 bot 时选服务商即自动带出；按 owner_key 隔离（主人 'owner'、注册用户
 * 'user:<id>'），协作者无权读/写。明文永不下发前端、不进导出。 */
export const providerKeys = sqliteTable("provider_keys", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerKey: text("owner_key").notNull().default("owner"),
  providerId: text("provider_id").notNull(),
  endpoint: text("endpoint").notNull().default(""),
  keyCipher: text("key_cipher").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  uniqueIndex("provider_keys_owner_provider_uidx").on(t.ownerKey, t.providerId),
]);

/* Key 池加密主密钥（随机生成，只存服务端、永不下发）。独立部署可用
 * TOMO_KEY_ENCRYPTION_SECRET 环境变量覆盖，此时本表不用。 */
export const keyVault = sqliteTable("key_vault", {
  id: integer("id").primaryKey(),
  masterKey: text("master_key").notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const projects = sqliteTable("projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  machineName: text("machine_name").notNull().default(""),
  location: text("location", { enum: ["local", "server"] }).notNull().default("local"),
  path: text("path").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

export const tasks = sqliteTable("tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  assigneeId: integer("assignee_id"),
  projectId: integer("project_id"),
  status: text("status", { enum: ["pending", "in_progress", "done"] }).notNull().default("pending"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 本地 token 用量统计（聊天调用成功后按厂商返回的 usage 累计；
// 厂商没有余额接口时，底部用量栏用它显示已用 token）
export const memberUsage = sqliteTable("member_usage", {
  memberId: integer("member_id").primaryKey(),
  promptTokens: integer("prompt_tokens").notNull().default(0),
  completionTokens: integer("completion_tokens").notNull().default(0),
  totalTokens: integer("total_tokens").notNull().default(0),
  calls: integer("calls").notNull().default(0),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// Bot 文件夹分组（区分国外/国内/本地 AI 等）
export const folders = sqliteTable("folders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerKey: text("owner_key").notNull().default("owner"),
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  collapsed: integer("collapsed", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 房间（多人群聊）：member_ids 为参与 bot id 的 JSON 数组；首个房间承接原团队群聊历史
export const rooms = sqliteTable("rooms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerKey: text("owner_key").notNull().default("owner"),
  name: text("name").notNull().default(""),
  memberIds: text("member_ids").notNull().default("[]"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 与单个 bot 的单聊会话；房间消息 conversation_id 为 null、room_id 指向房间
export const conversations = sqliteTable("conversations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerKey: text("owner_key").notNull().default("owner"),
  memberId: integer("member_id").notNull(),
  title: text("title").notNull().default(""),
  // 会话归属：'owner' = 主人，协作者存其 Muse ID。协作者只能看/聊自己的单聊，
  // 主人的单聊不下发；存量会话默认归主人。
  createdBy: text("created_by").notNull().default("owner"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("conversations_member_updated_idx").on(t.memberId, t.updatedAt),
]);

export const messages = sqliteTable("messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  ownerKey: text("owner_key").notNull().default("owner"),
  senderId: integer("sender_id"),
  senderName: text("sender_name").notNull().default(""),
  kind: text("kind", { enum: ["user", "member", "system", "task"] }).notNull().default("member"),
  content: text("content").notNull(),
  // 附件 JSON 数组：[{name,mime,size,kind:"image"|"text",blobKey?,thumbBlobKey?,text?}]，图片字节存 blob
  attachments: text("attachments").notNull().default("[]"),
  taskId: integer("task_id"),
  conversationId: integer("conversation_id"),
  roomId: integer("room_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  // 分页拉消息（按会话/房间倒序取最近 N 条、上滑游标）与归档清理（按时间）走索引
  index("messages_conversation_id_idx").on(t.conversationId, t.id),
  index("messages_room_id_idx").on(t.roomId, t.id),
  index("messages_created_at_idx").on(t.createdAt),
]);

/* ---------- 注册登录 / 邀请码（独立部署 AUTH_MODE=account）----------
 * Muse 空间内凭运行时可信身份（ctx.viewer）跳过登录；独立部署无 Muse 身份，
 * 朋友凭管理员生成的邀请码注册，不开放公开注册。
 * 密码只存 PBKDF2 哈希；邀请码与会话 token 只存 SHA-256 哈希，明文只出现一次。 */
export const authUsers = sqliteTable("auth_users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull(),
  displayName: text("display_name").notNull().default(""),
  // pbkdf2-sha256$迭代次数$saltHex$hashHex
  passwordHash: text("password_hash").notNull(),
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  disabled: integer("disabled", { mode: "boolean" }).notNull().default(false),
  // 登录限流：连续失败计数与锁定截止
  failedCount: integer("failed_count").notNull().default(0),
  lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
  // 该用户自己的界面设置/壁纸（与主人 settings 表隔离）
  prefs: text("prefs").notNull().default(""),
  wallpaperImage: text("wallpaper_image").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
}, (t) => [
  index("auth_users_username_idx").on(t.username),
]);

export const inviteCodes = sqliteTable("invite_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // SHA-256(规范化邀请码) hex；明文永不入库、不进代码
  codeHash: text("code_hash").notNull(),
  label: text("label").notNull().default(""),
  // 凭此码注册得到的角色；admin 码只给管理员本人引导账号
  role: text("role", { enum: ["admin", "member"] }).notNull().default("member"),
  // 一次性：maxUses 默认 1，用完即失效
  maxUses: integer("max_uses").notNull().default(1),
  usedCount: integer("used_count").notNull().default(0),
  usedBy: text("used_by").notNull().default(""),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  revoked: integer("revoked", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").notNull().default(""),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("invite_codes_hash_idx").on(t.codeHash),
]);

export const authSessions = sqliteTable("auth_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  // SHA-256(session token) hex；token 本体只在用户 cookie/localStorage
  tokenHash: text("token_hash").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("auth_sessions_token_idx").on(t.tokenHash),
  index("auth_sessions_user_idx").on(t.userId),
]);

/* 注册/登录限流计数（按用户名+动作，独立部署无 IP 时也生效；
 *  standalone 服务端可再叠加 IP 限流） */
export const authAttempts = sqliteTable("auth_attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull(),
  count: integer("count").notNull().default(0),
  windowStart: integer("window_start", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
}, (t) => [
  index("auth_attempts_key_idx").on(t.key),
]);
