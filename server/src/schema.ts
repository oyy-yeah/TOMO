import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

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
  name: text("name").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  collapsed: integer("collapsed", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 房间（多人群聊）：member_ids 为参与 bot id 的 JSON 数组；首个房间承接原团队群聊历史
export const rooms = sqliteTable("rooms", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().default(""),
  memberIds: text("member_ids").notNull().default("[]"),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date()),
});

// 与单个 bot 的单聊会话；房间消息 conversation_id 为 null、room_id 指向房间
export const conversations = sqliteTable("conversations", {
  id: integer("id").primaryKey({ autoIncrement: true }),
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
