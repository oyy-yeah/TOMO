import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { and, asc, count, desc, eq, gte, inArray, lt, ne, sql } from "drizzle-orm";
import * as schema from "./schema";

const memberSchema = z.object({
  id: z.number(), name: z.string(), role: z.string(), description: z.string(),
  kind: z.enum(["owner", "secretary", "member"]),
  agentType: z.enum(["chat", "work", "manual"]),
  accessType: z.enum(["vendor", "local", "manual"]),
  connectionStatus: z.enum(["connected", "pending", "manual"]),
  presence: z.enum(["online", "standby"]),
  endpoint: z.string(), model: z.string(), hasApiKey: z.boolean(),
  // Key 来源服务商 id（'' = 单独填的 Key；非空 = 用 Key 池里该服务商的 Key），主人专属下发
  keyProvider: z.string(),
  command: z.string(), workdir: z.string(),
  machine: z.enum(["local", "server", ""]), accessNote: z.string(),
  // 性格角色设定（聊天 bot）与工作设定（工作 agent），主人专属下发
  personaPreset: z.string(), speakingStyle: z.string(), personaCustom: z.string(),
  workDuties: z.string(), workStyle: z.string(), workCustom: z.string(),
  usagePercent: z.number().nullable(), sortOrder: z.number(),
  // 所属文件夹 id（分类 bot 用），null = 未分类平铺
  folderId: z.number().nullable(),
  avatarEmoji: z.string(), avatarColor: z.string(),
  avatarUrl: z.string().nullable(),
  // 是否已配置好 + 还差什么（服务端判定）：只读协作者拿不到 endpoint/command 等
  // 配置字段，界面靠这两个判断 bot 能不能聊/进房间，不必暴露配置本身
  configured: z.boolean(), missing: z.array(z.string()),
  // 额度状态（主人专属）：'insufficient' = 上次调用被厂商明确报余额不足，界面据此标灰
  quotaState: z.string(),
});
const folderSchema = z.object({
  id: z.number(), name: z.string(), collapsed: z.boolean(), sortOrder: z.number(),
});
const roomSchema = z.object({
  id: z.number(), name: z.string(), memberIds: z.array(z.number()),
  createdAt: z.string(), updatedAt: z.string(),
});
const conversationSchema = z.object({
  id: z.number(), memberId: z.number(), title: z.string(),
  createdAt: z.string(), updatedAt: z.string(),
});
const attachmentSchema = z.object({
  name: z.string(), mime: z.string(), size: z.number(),
  kind: z.enum(["image", "text"]), imageUrl: z.string().nullable(),
  // 列表里先显示小图（480px 缩略图），点开看原图；旧附件没有缩略图时为 null
  thumbUrl: z.string().nullable(),
});
const messageSchema = z.object({
  id: z.number(), senderId: z.number().nullable(), senderName: z.string(),
  kind: z.enum(["user", "member", "system", "task"]),
  content: z.string(), attachments: z.array(attachmentSchema), taskId: z.number().nullable(),
  conversationId: z.number().nullable(), roomId: z.number().nullable(), createdAt: z.string(),
});
/* getState 只回元数据（成员/房间/会话列表，体积小、可常轮询）；
 * 消息单独走 getMessages 分页拉（最近 N 条 + 上滑游标加载更早），
 * 长对话不再每次全量传输、也不会撞上旧的 1000 条上限看不到新消息。 */
const stateResponse = z.object({
  members: z.array(memberSchema),
  folders: z.array(folderSchema),
  rooms: z.array(roomSchema),
  conversations: z.array(conversationSchema),
  // 服务端判定的当前身份：界面据此裁剪入口（viewer hook 未加载时也不误露）
  // isOwner = 全功能权限（主人 / use·edit 协作者 / 注册用户本人工作区）；
  // canUse 同为全功能或只读以上的使用层，view 协作者两者皆 false
  viewer: z.object({
    isOwner: z.boolean(), canUse: z.boolean(), name: z.string().nullable(),
    // mode: muse-owner/muse-collaborator = Muse 空间凭可信身份跳过登录；
    // auth-user = 独立部署注册用户（自己的工作区）；guest = 未登录，需走登录页
    mode: z.enum(["muse-owner", "muse-collaborator", "auth-user", "guest"]),
    username: z.string().nullable(), isAdmin: z.boolean(),
  }),
});
const messagePageResponse = z.object({
  messages: z.array(messageSchema),
  hasMore: z.boolean(),
});
type State = z.infer<typeof stateResponse>;
/* 无权限不抛错刷 500：全功能动作对只读身份返回明确状态 { ok:false, error }，
 * 界面把 error 当人话提示显示；成功时 error 为空串。 */
const okResponse = z.object({ ok: z.boolean(), error: z.string() });
const OWNER_ONLY_ERROR = "这个操作需要全功能权限（主人或 use 协作者：改配置、删除、余额、全局设置），你现在是只读";
const ownerOnly = (): z.infer<typeof okResponse> => ({ ok: false, error: OWNER_ONLY_ERROR });
const USE_ONLY_ERROR = "这个操作需要使用权限，你现在是只读";
const useOnly = (): z.infer<typeof okResponse> => ({ ok: false, error: USE_ONLY_ERROR });
const okTrue = (): z.infer<typeof okResponse> => ({ ok: true, error: "" });

/* ---------- 协作权限（2026-12-27 欧阳确认全开）----------
 * TOMO 与协作者共享使用：use/edit 协作者（Mob）与主人等同、共用同一份数据
 * （scope='owner'，不做数据隔离）——改 bot 配置/API Key/人格、Key 池增删、
 * 增删 bot、删房间/单聊/文件夹、清聊天、导出、余额、全局设置、账号与邀请码
 * 管理（含生成邀请码、删注册账号）全部开放。Key 明文仍永不回显（只回
 * hasApiKey / Key 池状态），协作者发言仍署名本人、不冒充主人。
 * 边界不变：view 只读协作者/分享访客仍受限；服务器版未登录访客（无
 * ctx.viewer、无会话 token）仍是 guest 只见登录页；注册用户之间数据隔离
 * 不变，member 账号仍只能用自己工作区、不能管账号。
 * 服务端为准，界面隐藏只是体验。 */
function isOwner(ctx: Ctx): boolean {
  return ctx.viewer?.isOwner === true;
}
/** 使用层权限：主人，或运行时验证过的 use/edit 协作者（peer 本人或 onBehalfOf）。
 * 只读（view）协作者、分享链接访客、无身份调用都不算。 */
function canUse(ctx: Ctx): boolean {
  if (isOwner(ctx)) return true;
  const v = ctx.viewer;
  if (!v) return false;
  const role = ("onBehalfOf" in v ? v.onBehalfOf?.role : undefined)
    ?? ("role" in v ? v.role : undefined);
  return role === "use" || role === "edit";
}
/** 布局版本号：成员顺序+文件夹归属的指纹。拖动/排序带上操作前的版本，
 * 期间别人改过就拒绝并让界面刷新，不静默覆盖对方的改动。 */
function layoutVersion(rows: { id: number; sortOrder: number; folderId: number | null }[]): string {
  return [...rows].sort((a, b) => a.id - b.id)
    .map((m) => `${m.id}:${m.sortOrder}:${m.folderId ?? ""}`).join("|");
}
const STALE_LAYOUT_ERROR = "列表刚被其他人改过，已刷新到最新，再拖一次";
/** 会话归属键：主人 'owner'；协作者用运行时验证过的 Muse ID（peer/onBehalfOf），
 * 拿不到 ID 时退到名字键。只作署名/空白会话去重，全功能协作者读全部单聊。 */
function viewerKey(ctx: Ctx): string {
  if (isOwner(ctx)) return "owner";
  const v = ctx.viewer;
  if (v && "onBehalfOf" in v && v.onBehalfOf?.museId) return v.onBehalfOf.museId;
  if (v && "museId" in v && v.museId) return v.museId;
  if (v && "userId" in v && v.userId) return `local:${v.userId}`;
  if (v && "shareId" in v && v.shareId) return `share:${v.shareId}`;
  return `collaborator:${viewerName(ctx) ?? "协作者"}`;
}
/** 能读的单聊：全功能身份（主人/use 协作者/注册用户本人）读工作区全部；
 * 只读协作者只有自己建的。 */
function canReadConversation(idn: Identity, conv: { createdBy: string; ownerKey: string }): boolean {
  if (conv.ownerKey !== idn.scope) return false;
  return idn.canConfig || conv.createdBy === idn.key;
}
/** 当前发言者显示名：主人用个性化名字；协作者用运行时验证过的名字（peer/onBehalfOf），
 * 拿不到名字时标「协作者」，绝不冒充主人。 */
function viewerName(ctx: Ctx): string | null {
  const v = ctx.viewer;
  if (!v || v.isOwner) return null;
  const name = ("onBehalfOf" in v ? v.onBehalfOf?.name : undefined)
    ?? ("name" in v ? v.name : undefined);
  return name?.trim() ? name.trim().slice(0, 32) : "协作者";
}

/* ---------- 注册登录 / 邀请码 / 数据隔离 ----------
 * 身份只认两样可信来源，绝不认前端传参自称：
 * 1) Muse 运行时验证过的 ctx.viewer（主人/协作者）——Muse 空间跳过登录；
 * 2) 服务端签发的会话 token（独立部署 AUTH_MODE=account，cookie 携带，
 *    服务端只存其 SHA-256 哈希，校验通过才算登录用户）。
 * 两样都没有 = guest，未登录，拿不到任何工作区数据，界面走登录/注册页。
 * 数据隔离：主人数据 scope='owner'（use/edit 协作者全功能共享同一份），
 * 注册用户 scope='user:<id>' 私人工作区（自己的 bot/Key/房间/单聊/设置），
 * 互不可见；未登录访客 scope='guest' 拿不到任何数据。 */
const sessionField = { sessionToken: z.string().max(200).default("") };
type Identity = {
  kind: "muse-owner" | "muse-collaborator" | "auth-user" | "guest";
  scope: string;
  /** 能改工作区全部配置（Muse 主人 / use·edit 协作者 / 注册用户本人） */
  canConfig: boolean;
  canUse: boolean;
  /** 能生成邀请码/管用户（Muse 主人 / use·edit 协作者 / 注册管理员） */
  isAdmin: boolean;
  key: string;
  name: string | null;
  userId: number | null;
  username: string | null;
};
const GUEST: Identity = {
  kind: "guest", scope: "guest", canConfig: false, canUse: false,
  isAdmin: false, key: "guest", name: null, userId: null, username: null,
};
function toHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}
async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return toHex(new Uint8Array(digest));
}
function randomToken(bytes = 32): string {
  const buf = new Uint8Array(bytes);
  crypto.getRandomValues(buf);
  return toHex(buf);
}
/** 邀请码明文格式 TOMO-XXXX-XXXX-XXXX（去掉易混字符），只在生成时出现一次。 */
function generateInviteCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const buf = new Uint8Array(12);
  crypto.getRandomValues(buf);
  const chars = [...buf].map((b) => alphabet[b % alphabet.length] ?? "A").join("");
  return `TOMO-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}
/** 规范化邀请码：大写、去空格，保留连字符；哈希只认规范形。 */
function normalizeInviteCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/\s+/g, "");
}
const PBKDF2_ITERATIONS = 120_000;
async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, key, 256);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}
async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "pbkdf2-sha256") return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 2_000_000) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: fromHex(parts[2] ?? ""), iterations }, key, 256);
  const actual = toHex(new Uint8Array(bits));
  const expected = parts[3] ?? "";
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  return diff === 0;
}
const SESSION_DAYS = 30;
async function createSession(ctx: Ctx, userId: number): Promise<string> {
  const token = randomToken(32);
  const db = ctx.db<typeof schema>();
  const now = new Date();
  await db.insert(schema.authSessions).values({
    userId, tokenHash: await sha256Hex(token),
    expiresAt: new Date(now.getTime() + SESSION_DAYS * 24 * 3600 * 1000),
    createdAt: now, lastSeenAt: now,
  });
  return token;
}
/** 限流计数：窗口内超过 limit 返回 false。注册/登录共用，防爆破邀请码与密码。 */
async function bumpAttempt(ctx: Ctx, key: string, limit: number, windowMs: number): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const [row] = await db.select().from(schema.authAttempts).where(eq(schema.authAttempts.key, key));
  if (!row || now - row.windowStart.getTime() > windowMs) {
    if (row) {
      await db.update(schema.authAttempts)
        .set({ count: 1, windowStart: new Date(now) }).where(eq(schema.authAttempts.id, row.id));
    } else {
      await db.insert(schema.authAttempts).values({ key, count: 1, windowStart: new Date(now) })
        .onConflictDoNothing();
    }
    return true;
  }
  if (row.count >= limit) return false;
  await db.update(schema.authAttempts)
    .set({ count: row.count + 1 }).where(eq(schema.authAttempts.id, row.id));
  return true;
}
async function resolveIdentity(ctx: Ctx, sessionToken = ""): Promise<Identity> {
  if (isOwner(ctx)) {
    return {
      kind: "muse-owner", scope: "owner", canConfig: true, canUse: true,
      isAdmin: true, key: "owner", name: null, userId: null, username: null,
    };
  }
  // use/edit 协作者与主人等同（全功能 + 管理员档）：Muse 可信身份优先于
  // 会话 token，浏览器里残留的注册账号 token 不能把协作者降级成 member。
  // 独立部署 viewer 恒空，不受影响，仍只认会话 token。
  if (ctx.viewer && canUse(ctx)) {
    return {
      kind: "muse-collaborator", scope: "owner", canConfig: true,
      canUse: true, isAdmin: true, key: viewerKey(ctx),
      name: viewerName(ctx), userId: null, username: null,
    };
  }
  if (sessionToken) {
    try {
      const db = ctx.db<typeof schema>();
      const tokenHash = await sha256Hex(sessionToken);
      const [session] = await db.select().from(schema.authSessions)
        .where(eq(schema.authSessions.tokenHash, tokenHash));
      if (session && session.expiresAt.getTime() > Date.now()) {
        const [user] = await db.select().from(schema.authUsers)
          .where(eq(schema.authUsers.id, session.userId));
        if (user && !user.disabled) {
          if (Date.now() - session.lastSeenAt.getTime() > 3600 * 1000) {
            await db.update(schema.authSessions).set({ lastSeenAt: new Date() })
              .where(eq(schema.authSessions.id, session.id)).catch(() => undefined);
          }
          return {
            kind: "auth-user", scope: `user:${user.id}`, canConfig: true, canUse: true,
            isAdmin: user.role === "admin", key: `user:${user.id}`,
            name: user.displayName || user.username, userId: user.id, username: user.username,
          };
        }
      }
    } catch { /* 会话表未就绪等异常按未登录处理，不放行 */ }
  }
  if (ctx.viewer) {
    // view 只读协作者/分享访客：能看房间与自己单聊，配置/删除/余额/设置/
    // Key 池/账号管理一律不给（canConfig/isAdmin 皆 false）。
    return {
      kind: "muse-collaborator", scope: "owner", canConfig: false,
      canUse: false, isAdmin: false, key: viewerKey(ctx),
      name: viewerName(ctx), userId: null, username: null,
    };
  }
  return GUEST;
}
const LOGIN_REQUIRED_ERROR = "请先登录（独立部署需账号；没有账号请凭邀请码注册）";
const ADMIN_ONLY_ERROR = "只有管理员能做这个操作（生成邀请码、管理用户）";

/* 本地 Ollama（localhost）服务端够不到用户电脑：sendMessage 把待回复清单交回浏览器，
 * 浏览器直连本机 Ollama 拿到回复后经 postLocalReply 写回消息流。 */
const pendingLocalSchema = z.object({
  memberId: z.number(), memberName: z.string(), endpoint: z.string(), model: z.string(),
  conversationId: z.number().nullable(), roomId: z.number().nullable(),
  turns: z.array(z.object({ role: z.enum(["system", "user", "assistant"]), content: z.string() })),
});
const sendMessageResponse = z.object({ ok: z.literal(true), pendingLocal: z.array(pendingLocalSchema) });
type PendingLocalReply = z.infer<typeof pendingLocalSchema>;

/* 界面设置（外观/个性化/壁纸/透明度/默认推理等）存服务端 settings 表，
 * 不只靠 localStorage（沙箱 iframe 里可能被清/换源），刷新与换设备都不丢。 */
const prefsSchema = z.object({
  appearance: z.enum(["dark", "light", "system"]),
  defaultEffort: z.enum(["off", "low", "medium", "high"]),
  defaultBotId: z.number().int().nullable(),
  sidebarDefault: z.enum(["expanded", "collapsed"]),
  sendKey: z.enum(["enter", "ctrl-enter"]),
  fontSize: z.union([z.literal(13), z.literal(14), z.literal(16)]),
  wallpaper: z.enum(["none", "ocean", "dusk", "forest", "amber", "rose", "graphite", "custom"]),
  wallpaperOpacity: z.number().int().min(10).max(100),
  wallpaperBlur: z.number().int().min(0).max(24),
  sidebarOpacity: z.number().int().min(40).max(100),
  accent: z.enum(["neutral", "ocean", "violet"]),
  density: z.enum(["cozy", "compact"]),
  bubbleRadius: z.enum(["small", "medium", "large"]),
  // 界面缩放 %；default 让旧版本存的 prefs（没有这个字段）也能读回
  uiScale: z.union([z.literal(90), z.literal(100), z.literal(110), z.literal(125)]).default(100),
  // 落地页问候里的用户名（设置里可改）；默认空白不预填，default 同上兼容旧 prefs
  userName: z.string().trim().max(16).default(""),
  // 布局状态（侧栏宽度/段折叠）同样存服务端，刷新不丢；旧 prefs 缺字段用默认
  leftWidth: z.number().int().min(220).max(420).default(288),
  rightWidth: z.number().int().min(240).max(440).default(300),
  botsSectionOpen: z.boolean().default(true),
  roomSectionOpen: z.boolean().default(true),
});
type Prefs = z.infer<typeof prefsSchema>;

/* 旧版种子默认成员（主人/秘书/组长/审查席/工程师）已取消：新用户注册后是
 * 空工作区，bot 与房间都自己按需添加，不再预置。此表只用来识别存量注册
 * 账号里「从未动过」的旧默认成员并清理（精确匹配 + 零配置才删，见
 * cleanupLegacyDefaults）；用户已配置/改过的同名 bot 不受影响。 */
const LEGACY_DEFAULT_MEMBERS = [
  { name: "主人", role: "老板", description: "发起聊天", kind: "owner", agentType: "manual", accessType: "manual" },
  { name: "秘书", role: "聊天", description: "聊天", kind: "secretary", agentType: "chat", accessType: "vendor" },
  { name: "组长", role: "执行", description: "工作 agent", kind: "member", agentType: "work", accessType: "manual" },
  { name: "审查席", role: "审查", description: "审查挑刺 · 风险复核", kind: "member", agentType: "chat", accessType: "local" },
  { name: "工程师", role: "工程", description: "写代码 · 查问题", kind: "member", agentType: "work", accessType: "manual" },
] as const;
const LEGACY_DEFAULT_ROOM_NAME = "团队群聊";

type MemberRow = typeof schema.members.$inferSelect;
type MessageRow = typeof schema.messages.$inferSelect;
type StoredAttachment = {
  name: string; mime: string; size: number; kind: "image" | "text";
  blobKey?: string; thumbBlobKey?: string; text?: string;
};
function parseAttachments(raw: string): StoredAttachment[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? (v as StoredAttachment[]) : [];
  } catch { return []; }
}
type Effort = "off" | "low" | "medium" | "high";
type IncomingAttachment = {
  name: string; mime: string; size: number; kind: "image" | "text";
  imageBase64: string; thumbBase64: string; text: string;
};

/** 聊天 AI 是否已配齐可真实调用：baseURL + 模型名 + Key（本地 Ollama 可无 Key）。 */
function chatConfigured(m: Pick<MemberRow, "agentType" | "accessType" | "endpoint" | "model" | "apiKey">): boolean {
  return m.agentType === "chat" && m.endpoint.trim().length > 0 && m.model.trim().length > 0
    && (m.apiKey.trim().length > 0 || m.accessType === "local");
}
function effectiveStatus(m: MemberRow): MemberRow["connectionStatus"] {
  if (m.agentType === "chat") return chatConfigured(m) ? "connected" : "pending";
  // 工作 agent 的 CLI 还没连到这个空间，如实标待接入，不沿用旧的手动标记
  if (m.agentType === "work") return "pending";
  return "manual";
}
function missingChatConfig(m: Pick<MemberRow, "accessType" | "endpoint" | "model" | "apiKey">): string[] {
  const missing: string[] = [];
  if (!m.endpoint.trim()) missing.push("baseURL");
  if (!m.model.trim()) missing.push("模型");
  if (!m.apiKey.trim() && m.accessType !== "local") missing.push("API Key");
  return missing;
}

/** bot 是否配置好（能接入房间/群聊的门槛）：
 * 聊天 AI 缺 baseURL/模型/Key（本地 Ollama 可无 Key）、工作 agent 缺启动命令、
 * 手动成员没有接入方式，都算未配置。返回还差什么，空数组 = 已配置。 */
function missingConfig(m: Pick<MemberRow, "agentType" | "accessType" | "endpoint" | "model" | "apiKey" | "command">): string[] {
  if (m.agentType === "chat") return missingChatConfig(m);
  if (m.agentType === "work") return m.command.trim() ? [] : ["启动命令"];
  return ["接入配置"];
}
const botConfigured = (m: Parameters<typeof missingConfig>[0]): boolean => missingConfig(m).length === 0;
/** 未配置的人话说明，如「差 API Key」「差 baseURL、模型」。 */
function missingText(m: Parameters<typeof missingConfig>[0]): string {
  if (m.agentType === "manual") return "手动成员没有接入 AI";
  return `差：${missingConfig(m).join("、")}`;
}


/* ---------- Key 池（按服务商统一存一份 Key）+ 聚合服务 ----------
 * 服务商注册表：id 与客户端预设一致，endpoint 为官方 OpenAI 兼容地址。
 * openrouter / siliconflow 是聚合服务：一把 Key 可选多家模型（模型列表
 * 仍从其 /models 实时拉取，不手写模型名），建多个 bot 共用同一把池 Key。
 * bot 用池时 members.key_provider 记服务商 id、api_key 清空，调用前服务端
 * 解密池 Key 注入（resolveMembers），bot 本身不复制一份，池里换 Key 全员生效。
 * 池 Key 以 AES-GCM 加密存 provider_keys.key_cipher，明文永不下发前端、
 * 不进日志与导出；主密钥优先 TOMO_KEY_ENCRYPTION_SECRET 环境变量（独立部署），
 * 否则服务端随机生成存 key_vault（永不下发）。按 owner_key 隔离：
 * 注册用户只见自己的池；use/edit 协作者与主人共用同一池（可增删，
 * 明文仍不回显），只读协作者与访客无权读/写池。 */
const PROVIDERS: { id: string; name: string; endpoint: string }[] = [
  { id: "deepseek", name: "DeepSeek", endpoint: "https://api.deepseek.com/v1" },
  { id: "kimi", name: "Kimi", endpoint: "https://api.moonshot.cn/v1" },
  { id: "glm", name: "GLM", endpoint: "https://open.bigmodel.cn/api/paas/v4" },
  { id: "openai", name: "GPT", endpoint: "https://api.openai.com/v1" },
  { id: "wenxin", name: "文心", endpoint: "https://qianfan.baidubce.com/v2" },
  { id: "qwen", name: "Qwen", endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1" },
  { id: "doubao", name: "豆包", endpoint: "https://ark.cn-beijing.volces.com/api/v3" },
  { id: "minimax", name: "MiniMax", endpoint: "https://api.minimaxi.com/v1" },
  { id: "grok", name: "Grok", endpoint: "https://api.x.ai/v1" },
  { id: "gemini", name: "Gemini", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai" },
  { id: "claude", name: "Claude", endpoint: "https://api.anthropic.com/v1" },
  { id: "mimo", name: "MiMo", endpoint: "https://api.xiaomimimo.com/v1" },
  { id: "longcat", name: "LongCat", endpoint: "https://api.longcat.chat/openai/v1" },
  { id: "mistral", name: "Mistral", endpoint: "https://api.mistral.ai/v1" },
  { id: "muse", name: "Muse", endpoint: "https://api.meta.ai/v1" },
  { id: "openrouter", name: "OpenRouter", endpoint: "https://openrouter.ai/api/v1" },
  { id: "siliconflow", name: "硅基流动", endpoint: "https://api.siliconflow.cn/v1" },
];
const providerById = (id: string) => PROVIDERS.find((x) => x.id === id);
/** 池 Key 只发往该服务商官方地址（同源）：endpoint 换了源就不能借池 Key，
 * 防把池 Key 发到任意第三方服务器（与已存 Key 同源保护同一原则）。 */
function poolKeyAllowedFor(providerId: string, endpoint: string): boolean {
  const provider = providerById(providerId);
  if (!provider || !endpoint.trim()) return false;
  try {
    const raw = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(endpoint.trim()) ? endpoint.trim() : `https://${endpoint.trim()}`;
    return new URL(raw).origin === new URL(provider.endpoint).origin;
  } catch { return false; }
}

const b64encode = (bytes: Uint8Array): string => {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
};
const b64decode = (text: string): Uint8Array => {
  const bin = atob(text);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
let vaultKeyPromise: Promise<CryptoKey> | null = null;
/** 池加密主密钥：环境变量优先（独立部署运维保管），否则 key_vault 随机生成一份。
 * 进程内缓存；主密钥本身永不下发、永不写日志。 */
function vaultKey(ctx: Ctx): Promise<CryptoKey> {
  if (!vaultKeyPromise) {
    vaultKeyPromise = (async () => {
      // 独立部署由服务端经 ctx 注入 TOMO_KEY_ENCRYPTION_SECRET；Muse 空间无此字段，走 key_vault
      const injected = (ctx as { keyEncryptionSecret?: unknown }).keyEncryptionSecret;
      const envSecret = typeof injected === "string" ? injected.trim() : "";
      let raw: Uint8Array;
      if (envSecret) {
        raw = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(envSecret)));
      } else {
        const db = ctx.db<typeof schema>();
        const [row] = await db.select().from(schema.keyVault).where(eq(schema.keyVault.id, 1));
        if (row?.masterKey) {
          raw = b64decode(row.masterKey);
        } else {
          raw = new Uint8Array(32);
          crypto.getRandomValues(raw);
          await db.insert(schema.keyVault)
            .values({ id: 1, masterKey: b64encode(raw) }).onConflictDoNothing();
          // 并发首写可能写了另一份：读回以库里为准，保证之后解密一致
          const [stored] = await db.select().from(schema.keyVault).where(eq(schema.keyVault.id, 1));
          if (stored?.masterKey) raw = b64decode(stored.masterKey);
        }
      }
      return crypto.subtle.importKey("raw", raw as unknown as ArrayBuffer, "AES-GCM", false, ["encrypt", "decrypt"]);
    })().catch((e) => { vaultKeyPromise = null; throw e; });
  }
  return vaultKeyPromise;
}
async function encryptPoolKey(ctx: Ctx, plain: string): Promise<string> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const cipher = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as unknown as ArrayBuffer }, await vaultKey(ctx), new TextEncoder().encode(plain));
  return `v1.${b64encode(iv)}.${b64encode(new Uint8Array(cipher))}`;
}
/** 解密池 Key；密文损坏/主密钥变了返回空串（按未填处理，界面提示重填），不抛错刷屏。 */
async function decryptPoolKey(ctx: Ctx, stored: string): Promise<string> {
  try {
    const parts = stored.split(".");
    if (parts.length !== 3 || parts[0] !== "v1") return "";
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: b64decode(parts[1] ?? "") as unknown as ArrayBuffer },
      await vaultKey(ctx), b64decode(parts[2] ?? "") as unknown as ArrayBuffer);
    return new TextDecoder().decode(plain);
  } catch { return ""; }
}
type PoolKeyInfo = { key: string; updatedAt: Date };
/** 读某工作区的池 Key（已解密，仅服务端内存用）。 */
async function loadPoolKeys(ctx: Ctx, scope: string): Promise<Map<string, PoolKeyInfo>> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.providerKeys)
    .where(eq(schema.providerKeys.ownerKey, scope));
  const out = new Map<string, PoolKeyInfo>();
  for (const row of rows) {
    const key = await decryptPoolKey(ctx, row.keyCipher);
    if (key) out.set(row.providerId, { key, updatedAt: row.updatedAt });
  }
  return out;
}
/** 把用池的 bot 的 apiKey 在内存里换成池 Key（不落库）：之后 chatConfigured/
 * missingConfig/调用/余额判定与单独填 Key 完全一致。池里没填/解不开 = 空 Key，
 * 如实算未配置差 API Key。没有用池的 bot 时不查池表。 */
async function resolveMembers(ctx: Ctx, scope: string, rows: MemberRow[]): Promise<MemberRow[]> {
  if (!rows.some((m) => m.keyProvider)) return rows;
  const pool = await loadPoolKeys(ctx, scope);
  return rows.map((m) => (m.keyProvider
    ? { ...m, apiKey: poolKeyAllowedFor(m.keyProvider, m.endpoint) ? pool.get(m.keyProvider)?.key ?? "" : "" }
    : m));
}
async function resolveMember(ctx: Ctx, scope: string, row: MemberRow): Promise<MemberRow> {
  const [resolved] = await resolveMembers(ctx, scope, [row]);
  return resolved ?? row;
}
/** 池 Key 变更后清掉受影响 bot 的模型/用量缓存，余额不足标记一并作废重判。 */
async function invalidatePoolMembers(ctx: Ctx, scope: string, providerId: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select({ id: schema.members.id }).from(schema.members)
    .where(and(eq(schema.members.ownerKey, scope), eq(schema.members.keyProvider, providerId)));
  for (const r of rows) {
    for (const k of [...modelsCache.keys()]) if (k.startsWith(`${r.id}|`)) modelsCache.delete(k);
    clearUsageCache(r.id);
  }
  if (rows.length > 0) {
    await db.update(schema.members).set({ quotaState: "", quotaStateAt: null })
      .where(and(eq(schema.members.ownerKey, scope), eq(schema.members.keyProvider, providerId)))
      .catch(() => undefined);
  }
}

type RoomRow = typeof schema.rooms.$inferSelect;
function parseMemberIds(raw: string): number[] {
  try {
    const v = JSON.parse(raw) as unknown;
    return Array.isArray(v) ? v.filter((x): x is number => typeof x === "number") : [];
  } catch { return []; }
}

/** 房间列表（只读）：不再自动建「团队群聊」，删空就是空，用户自己新建。 */
async function loadRooms(ctx: Ctx, idn: Identity): Promise<RoomRow[]> {
  const db = ctx.db<typeof schema>();
  return db.select().from(schema.rooms)
    .where(eq(schema.rooms.ownerKey, idn.scope))
    .orderBy(asc(schema.rooms.sortOrder), asc(schema.rooms.id));
}

/* 工作区准备进程内每 scope 只跑一次：新用户空工作区什么都不种；
 * 存量注册账号清理旧默认 bot/房间（见下）。Muse 主人/协作者空间不动，
 * 主人的真实 bot 与房间原样保留。 */
const workspacePromises = new Map<string, Promise<void>>();
function prepareWorkspace(ctx: Ctx, idn: Identity): Promise<void> {
  if (idn.kind === "guest") return Promise.resolve();
  let promise = workspacePromises.get(idn.scope);
  if (!promise) {
    promise = cleanupLegacyDefaults(ctx, idn)
      .catch((e) => { workspacePromises.delete(idn.scope); throw e; });
    workspacePromises.set(idn.scope, promise);
  }
  return promise;
}

/** 成员是否「从未动过的旧默认」：与旧种子逐字段一致，且零配置
 * （无 endpoint/模型/Key/命令/头像/性格设定/文件夹/用量）。 */
function isPristineLegacyDefault(m: MemberRow): boolean {
  const spec = LEGACY_DEFAULT_MEMBERS.find((d) => d.name === m.name);
  if (!spec) return false;
  return m.role === spec.role && m.description === spec.description
    && m.kind === spec.kind && m.agentType === spec.agentType
    && m.accessType === spec.accessType
    && !m.endpoint && !m.model && !m.apiKey && !m.keyProvider && !m.command && !m.workdir
    && !m.accessNote && !m.personaPreset && !m.speakingStyle && !m.personaCustom
    && !m.workDuties && !m.workStyle && !m.workCustom
    && !m.avatarEmoji && !m.avatarColor && !m.avatarBlobKey
    && !m.quotaState && m.folderId === null && m.usagePercent === null;
}

/** 清理存量注册账号的旧默认 bot 与默认房间，只删没动过的：
 * - 至少 2 个未动过的旧默认成员同时存在才判定为旧种子残留并删除
 *   （用户自己新建的同名 bot 凑不出逐字段一致的两个，不会误删；
 *   已配置/改名/换头像的默认 bot 保留）；
 * - 默认房间「团队群聊」：成员只剩被删默认（或为空）且只有系统消息时删；
 *   用户在里面聊过天或加了自己的 bot 就保留；
 * - 工作区已无成员时，孤零零的默认房间同样删。
 * 清理后无残留，后续进程重启再跑也是空操作。 */
async function cleanupLegacyDefaults(ctx: Ctx, idn: Identity): Promise<void> {
  if (idn.kind !== "auth-user") return;
  const db = ctx.db<typeof schema>();
  const memberRows = await db.select().from(schema.members)
    .where(eq(schema.members.ownerKey, idn.scope));
  const pristine = memberRows.filter(isPristineLegacyDefault);
  const deleteMembers = pristine.length >= 2 ? pristine : [];
  const deleteIds = new Set(deleteMembers.map((m) => m.id));

  const roomRows = await loadRooms(ctx, idn);
  const deleteRoomIds: number[] = [];
  for (const room of roomRows) {
    if (room.name !== LEGACY_DEFAULT_ROOM_NAME) continue;
    const ids = parseMemberIds(room.memberIds);
    const onlyDeletedOrGone = ids.every((id) =>
      deleteIds.has(id) || !memberRows.some((m) => m.id === id));
    if (!onlyDeletedOrGone) continue;
    if (deleteMembers.length === 0 && memberRows.length > 0) continue;
    const [real] = await db.select({ n: count() }).from(schema.messages)
      .where(and(eq(schema.messages.roomId, room.id),
        ne(schema.messages.kind, "system")));
    if (Number(real?.n ?? 0) === 0) deleteRoomIds.push(room.id);
  }
  if (deleteMembers.length === 0 && deleteRoomIds.length === 0) return;

  for (const roomId of deleteRoomIds) {
    await db.delete(schema.messages).where(eq(schema.messages.roomId, roomId));
    await db.delete(schema.rooms).where(and(
      eq(schema.rooms.id, roomId), eq(schema.rooms.ownerKey, idn.scope)));
  }
  if (deleteMembers.length > 0) {
    const ids = [...deleteIds];
    const convs = await db.select({ id: schema.conversations.id })
      .from(schema.conversations)
      .where(and(eq(schema.conversations.ownerKey, idn.scope),
        inArray(schema.conversations.memberId, ids)));
    for (const conv of convs) {
      await db.delete(schema.messages).where(eq(schema.messages.conversationId, conv.id));
      await db.delete(schema.conversations).where(eq(schema.conversations.id, conv.id));
    }
    // 保留房间里这些默认成员的历史消息只断开 sender 关联，署名还在
    await db.update(schema.messages).set({ senderId: null })
      .where(and(eq(schema.messages.ownerKey, idn.scope),
        inArray(schema.messages.senderId, ids)));
    await db.update(schema.tasks).set({ assigneeId: null })
      .where(inArray(schema.tasks.assigneeId, ids));
    await db.delete(schema.memberUsage)
      .where(inArray(schema.memberUsage.memberId, ids));
    await db.delete(schema.members).where(and(
      eq(schema.members.ownerKey, idn.scope), inArray(schema.members.id, ids)));
    // 同步移出保留下来的房间
    for (const room of roomRows) {
      if (deleteRoomIds.includes(room.id)) continue;
      const roomIds = parseMemberIds(room.memberIds);
      if (roomIds.some((id) => deleteIds.has(id))) {
        await db.update(schema.rooms).set({
          memberIds: JSON.stringify(roomIds.filter((id) => !deleteIds.has(id))),
          updatedAt: new Date(),
        }).where(eq(schema.rooms.id, room.id));
      }
    }
  }
  ctx.invalidateQueries();
}

/** blob 已被删/丢失时返回 null 回退默认头像，不让整页 getState 500 打不开 */
async function safeBlobUrl(ctx: Ctx, key: string): Promise<string | null> {
  if (!key) return null;
  try { return await ctx.blobs.getUrl(key); } catch { return null; }
}

async function loadMeta(ctx: Ctx, idn: Identity): Promise<State> {
  await prepareWorkspace(ctx, idn);
  const owner = idn.canConfig;
  const db = ctx.db<typeof schema>();
  const [memberRows, folderRows, roomRows, conversationRows] = await Promise.all([
    db.select().from(schema.members).where(eq(schema.members.ownerKey, idn.scope))
      .orderBy(asc(schema.members.sortOrder), asc(schema.members.id)),
    db.select().from(schema.folders).where(eq(schema.folders.ownerKey, idn.scope))
      .orderBy(asc(schema.folders.sortOrder), asc(schema.folders.id)),
    db.select().from(schema.rooms).where(eq(schema.rooms.ownerKey, idn.scope))
      .orderBy(asc(schema.rooms.sortOrder), asc(schema.rooms.id)),
    db.select().from(schema.conversations).where(eq(schema.conversations.ownerKey, idn.scope))
      .orderBy(asc(schema.conversations.id)),
  ]);
  const folderIds = new Set(folderRows.map((f) => f.id));
  // 用 Key 池的 bot 在内存里注入池 Key 再判定配置状态（池空 = 差 API Key）
  const resolvedRows = await resolveMembers(ctx, idn.scope, memberRows);
  const members = await Promise.all(resolvedRows.map(async (m) => ({
    // 角色/说明是配置备注，只读身份不下发；全功能身份（主人/use 协作者）全给
    id: m.id, name: m.name,
    role: owner ? m.role : "", description: owner ? m.description : "", kind: m.kind,
    agentType: m.agentType, accessType: m.accessType, connectionStatus: effectiveStatus(m),
    presence: effectiveStatus(m) === "connected" ? "online" as const : "standby" as const,
    // 配置字段只给全功能身份：只读身份只拿到模型名与 configured；
    // missing 明细（差 baseURL/Key…）同样只给全功能身份。Key 明文永不下发
    endpoint: owner ? m.endpoint : "", model: m.model,
    hasApiKey: owner ? m.apiKey.length > 0 : false,
    keyProvider: owner ? m.keyProvider : "",
    command: owner ? m.command : "", workdir: owner ? m.workdir : "",
    machine: owner ? m.machine : "" as const, accessNote: owner ? m.accessNote : "",
    personaPreset: owner ? m.personaPreset : "", speakingStyle: owner ? m.speakingStyle : "",
    personaCustom: owner ? m.personaCustom : "",
    workDuties: owner ? m.workDuties : "", workStyle: owner ? m.workStyle : "",
    workCustom: owner ? m.workCustom : "",
    usagePercent: owner ? m.usagePercent : null, sortOrder: m.sortOrder,
    configured: botConfigured(m), missing: owner ? missingConfig(m) : [],
    quotaState: owner ? m.quotaState : "",
    // 指向已删文件夹的旧归属按未分类处理，不让 bot 消失
    folderId: m.folderId !== null && folderIds.has(m.folderId) ? m.folderId : null,
    avatarEmoji: m.avatarEmoji, avatarColor: m.avatarColor,
    avatarUrl: await safeBlobUrl(ctx, m.avatarBlobKey),
  })));
  return {
    members,
    folders: folderRows.map((f) => ({
      id: f.id, name: f.name, collapsed: f.collapsed, sortOrder: f.sortOrder,
    })),
    rooms: roomRows.map((r) => ({
      id: r.id, name: r.name, memberIds: parseMemberIds(r.memberIds),
      createdAt: r.createdAt.toISOString(), updatedAt: r.updatedAt.toISOString(),
    })),
    // 单聊下发：全功能身份拿工作区全部单聊，只读协作者只有自己建的
    conversations: conversationRows
      .filter((c) => canReadConversation(idn, c))
      .map((c) => ({
        id: c.id, memberId: c.memberId, title: c.title,
        createdAt: c.createdAt.toISOString(), updatedAt: c.updatedAt.toISOString(),
      })),
    viewer: {
      isOwner: owner, canUse: idn.canUse, name: idn.kind === "muse-owner" ? null : idn.name,
      mode: idn.kind, username: idn.username, isAdmin: idn.isAdmin,
    },
  };
}

type MessageOut = z.infer<typeof messageSchema>;
async function messageOut(ctx: Ctx, m: MessageRow): Promise<MessageOut> {
  return {
    id: m.id, senderId: m.senderId, senderName: m.senderName, kind: m.kind,
    content: m.content, taskId: m.taskId, conversationId: m.conversationId, roomId: m.roomId,
    createdAt: m.createdAt.toISOString(),
    attachments: await Promise.all(parseAttachments(m.attachments).map(async (a) => ({
      name: a.name, mime: a.mime, size: a.size, kind: a.kind,
      imageUrl: a.blobKey ? await safeBlobUrl(ctx, a.blobKey) : null,
      thumbUrl: a.thumbBlobKey ? await safeBlobUrl(ctx, a.thumbBlobKey) : null,
    }))),
  };
}

/** 分页拉消息：beforeId 为空取最近 limit 条，给了则取它之前更早的 limit 条（上滑加载）。 */
async function loadMessagePage(
  ctx: Ctx,
  target: { conversationId: number | null; roomId: number | null },
  beforeId: number | null,
  limit: number,
  aroundId: number | null = null,
): Promise<{ messages: MessageOut[]; hasMore: boolean }> {
  const db = ctx.db<typeof schema>();
  const scope = target.conversationId !== null
    ? eq(schema.messages.conversationId, target.conversationId)
    : target.roomId !== null
      ? eq(schema.messages.roomId, target.roomId)
      : null;
  if (!scope) return { messages: [], hasMore: false };
  // 定位页（全局搜索/房间历史按日期跳转）：目标消息前后各取半页，hasMore 仍指更早还有
  if (aroundId !== null && beforeId === null) {
    const beforeCount = Math.floor(limit / 2);
    const [beforeRows, afterRows] = await Promise.all([
      db.select().from(schema.messages)
        .where(and(scope, lt(schema.messages.id, aroundId)))
        .orderBy(desc(schema.messages.id)).limit(beforeCount + 1),
      db.select().from(schema.messages)
        .where(and(scope, gte(schema.messages.id, aroundId)))
        .orderBy(asc(schema.messages.id)).limit(limit - beforeCount),
    ]);
    const hasMore = beforeRows.length > beforeCount;
    const page = [...beforeRows.slice(0, beforeCount).reverse(), ...afterRows];
    return { messages: await Promise.all(page.map((m) => messageOut(ctx, m))), hasMore };
  }
  const where = beforeId !== null ? and(scope, lt(schema.messages.id, beforeId)) : scope;
  const rows = await db.select().from(schema.messages)
    .where(where).orderBy(desc(schema.messages.id)).limit(limit + 1);
  const hasMore = rows.length > limit;
  const page = rows.slice(0, limit).reverse();
  return { messages: await Promise.all(page.map((m) => messageOut(ctx, m))), hasMore };
}

/** 收集一批消息行里附件的 blob key（原图 + 缩略图），删消息时一并删文件不留孤儿。 */
function attachmentBlobKeys(rows: { attachments: string }[]): string[] {
  const keys: string[] = [];
  for (const row of rows) {
    for (const a of parseAttachments(row.attachments)) {
      if (a.blobKey) keys.push(a.blobKey);
      if (a.thumbBlobKey) keys.push(a.thumbBlobKey);
    }
  }
  return keys;
}
async function deleteBlobs(ctx: Ctx, keys: string[]): Promise<void> {
  await Promise.all([...new Set(keys)].map((k) => ctx.blobs.delete(k).catch(() => undefined)));
}

/** 未配置好时单聊的占位回复，如实说明差什么、去哪配。称呼用个性化里设置的名字。 */
function placeholderReply(member: MemberRow, userName = "朋友", detailed = true): string {
  // 只读身份触发时用通用文案：不把启动命令等配置写进他能读到的消息里
  if (!detailed) {
    return `收到，${userName}，我是${member.name}，这条先记下。我还没配置好，暂时不能真实回复——请主人配好后再聊。\n（${member.name}占位回复 · 未配置）`;
  }
  if (member.agentType === "chat") {
    const missing = missingChatConfig(member);
    return `收到，${userName}，我是${member.name}，这条先记下。我还没配置好（差：${missing.join("、")}），暂时不能真实回复——点左侧我的编辑，填好 baseURL、模型和 API Key，再点「测试连接」验证。\n（${member.name}占位回复 · 未配置）`;
  }
  if (member.agentType === "work") {
    if (!member.command.trim()) {
      return `收到，${userName}，我是${member.name}，这条先记下。我还没配置好（差启动命令），暂时不能回复——点左侧我的编辑，在工作 agent 里填上启动命令（如 claude / codex）。\n（${member.name}占位回复 · 未配置）`;
    }
    const work = workPrompt(member);
    return `收到，${userName}，我是${member.name}（工作 agent · ${member.command}）。${work ? `我的工作设定：${work}。` : ""}CLI 还没连到这个空间，暂时不能在这里执行，先记下这条。\n（${member.name}占位回复 · 工作 agent 未接入）`;
  }
  return `收到，${userName}，我是${member.name}，这条先记下。我是手动成员，没有接入 AI——点左侧我的编辑，改成聊天 AI 或工作 agent 并配好配置。\n（${member.name}占位回复 · 未配置）`;
}

/* ---------- 真实调用聊天 AI（OpenAI 兼容接口） ---------- */

type ChatPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };
type ChatTurn = { role: "system" | "user" | "assistant"; content: string | ChatPart[] };
type TokenUsage = { prompt: number; completion: number; total: number };
type CallResult = { ok: true; text: string; effortIgnored?: boolean; usage?: TokenUsage }
  | { ok: false; error: string; insufficient?: boolean };

/** 厂商报错是否明确指向余额不足/欠费（区别于普通限流 429）：
 * 智谱业务码 1113「余额不足或无可用资源包」/「账户已欠费」、OpenAI insufficient_quota、
 * HTTP 402 等。命中后把 bot 记为余额不足，左栏/底栏标灰，直到调用成功或换 Key。 */
const INSUFFICIENT_RE = /余额不足|积分不足|额度不足|账户已欠费|已欠费|无可用资源包|insufficient[_\s-]?(quota|balance|funds|credit|points)|exceeded your current quota|out of credits|arrearage/i;
function isInsufficientError(status: number, body: string): boolean {
  if (status === 402) return true;
  if (INSUFFICIENT_RE.test(body)) return true;
  // 智谱内层业务码 1113（外层 HTTP 429）；只认 error.code 形状，避免误伤正文里的数字
  return /"code"\s*:\s*"?1113"?/.test(body);
}

/** 记录/清除 bot 的余额不足状态（调用成功、换 Key、换地址时清除）。 */
async function setQuotaState(ctx: Ctx, memberId: number, insufficient: boolean): Promise<void> {
  const db = ctx.db<typeof schema>();
  await db.update(schema.members).set({
    quotaState: insufficient ? "insufficient" : "",
    quotaStateAt: insufficient ? new Date() : null,
  }).where(eq(schema.members.id, memberId)).catch(() => undefined);
  clearUsageCache(memberId);
}

/** 余额不足标记：用同一把池 Key 的 bot 同步标灰/清除（同一把 Key 欠费，
 * 兄弟 bot 不必各失败一次才灰）；单独 Key 只标自己。查不到余额≠不可用：
 * 只有厂商明确报欠费（insufficient）才标，普通失败不动。 */
async function setQuotaStateForBot(ctx: Ctx, member: MemberRow, insufficient: boolean): Promise<void> {
  if (!member.keyProvider) { await setQuotaState(ctx, member.id, insufficient); return; }
  const db = ctx.db<typeof schema>();
  const siblings = await db.select({ id: schema.members.id }).from(schema.members)
    .where(and(eq(schema.members.ownerKey, member.ownerKey),
      eq(schema.members.keyProvider, member.keyProvider)));
  await db.update(schema.members).set({
    quotaState: insufficient ? "insufficient" : "",
    quotaStateAt: insufficient ? new Date() : null,
  }).where(and(eq(schema.members.ownerKey, member.ownerKey),
    eq(schema.members.keyProvider, member.keyProvider))).catch(() => undefined);
  for (const sib of siblings) clearUsageCache(sib.id);
}

/** 思考强度 -> 各厂商参数。返回 null = 该厂商无等价参数，忽略（UI 同步标注）。 */
function effortParams(host: string, effort: Effort): Record<string, unknown> | null {
  if (effort === "off") {
    if (host === "api.deepseek.com" || host === "open.bigmodel.cn") return { thinking: { type: "disabled" } };
    if (host === "dashscope.aliyuncs.com") return { enable_thinking: false };
    return {}; // 其余厂商不额外开启即为关
  }
  switch (host) {
    case "api.openai.com": case "api.x.ai": case "api.anthropic.com":
    case "generativelanguage.googleapis.com": case "localhost": case "127.0.0.1":
      return { reasoning_effort: effort };
    case "api.deepseek.com":
      return { thinking: { type: "enabled" }, reasoning_effort: effort === "high" ? "max" : "high" };
    case "open.bigmodel.cn":
      return { thinking: { type: "enabled" } };
    case "dashscope.aliyuncs.com":
      return { enable_thinking: true, thinking_budget: effort === "low" ? 1024 : effort === "medium" ? 4096 : 16384 };
    default:
      return null;
  }
}

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
function isPrivateIp(host: string): boolean {
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a = 0, b = 0] = [Number(v4[1]), Number(v4[2])];
    return a === 10 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  return h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80");
}

/** 服务端 fetch 的目标校验：只允许 https 公网地址。
 * 本地 Ollama（loopback）由浏览器直连主人电脑，服务端永不直连 loopback/内网，
 * 免得被当跳板打空间服务器本机服务。 */
function serverFetchAllowed(u: URL): boolean {
  const host = u.hostname.toLowerCase();
  return u.protocol === "https:" && !LOOPBACK_HOSTS.has(host)
    && !isPrivateIp(host) && !host.endsWith(".local") && host !== "metadata.google.internal";
}
/** 带重定向复检的 fetch：手动跟随最多 3 跳，每跳都重新校验目标，
 * 不让 https 地址 302 跳进内网/元数据地址。301/302/303 按规范转 GET 去 body。 */
async function safeFetch(url: string, init: RequestInit): Promise<Response> {
  let current = url;
  let method = init.method ?? "GET";
  let body = init.body;
  for (let hop = 0; hop <= 3; hop++) {
    const u = new URL(current);
    if (!serverFetchAllowed(u)) throw new Error("目标地址不允许服务端直连");
    const res = await fetch(current, { ...init, method, body, redirect: "manual" });
    if (![301, 302, 303, 307, 308].includes(res.status)) return res;
    const loc = res.headers.get("location");
    if (!loc || hop === 3) return res;
    await res.text().catch(() => "");
    const next = new URL(loc, current);
    // 跨源重定向直接拒绝：不把 API Key/聊天内容转发到另一个源
    if (next.origin !== u.origin) throw new Error("厂商接口跨源重定向，已拒绝");
    current = next.toString();
    if ([301, 302, 303].includes(res.status) && method !== "GET" && method !== "HEAD") {
      method = "GET"; body = undefined;
    }
  }
  throw new Error("重定向次数太多");
}

/** 解析并校验用户填的 baseURL。没写 https:// 时自动补上。 */
function parseBase(rawBase: string): { origin: string; path: string; host: string; loopback: boolean } | { error: string } {
  let raw = rawBase.trim();
  if (raw && !/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try { u = new URL(raw); } catch { return { error: "baseURL 格式不对，应形如 https://api.deepseek.com/v1 或 https://api.openai.com/v1" }; }
  const host = u.hostname.toLowerCase();
  const loopback = LOOPBACK_HOSTS.has(host);
  if (u.username || u.password) return { error: "baseURL 里不要带账号密码，Key 填在 API Key 框里" };
  if (u.protocol === "http:" && !loopback) return { error: "baseURL 需用 https（只有本机 localhost 的 Ollama 可用 http）" };
  if (u.protocol !== "https:" && u.protocol !== "http:") return { error: "baseURL 需以 https:// 开头" };
  if (!loopback && (isPrivateIp(host) || host.endsWith(".local") || host === "metadata.google.internal")) {
    return { error: "baseURL 不能指向内网地址；本地 Ollama 请填 http://localhost:11434/v1" };
  }
  let path = u.pathname.replace(/\/+$/, "");
  if (host === "api.anthropic.com" && (path === "" || path === "/")) path = "/v1";
  if (path.endsWith("/chat/completions")) path = path.slice(0, -"/chat/completions".length);
  return { origin: u.origin, path, host, loopback };
}

/** 把 baseURL 拼成 chat/completions 完整地址。 */
function completionsUrl(rawBase: string): { url: string; host: string; loopback: boolean } | { error: string } {
  const base = parseBase(rawBase);
  if ("error" in base) return base;
  return { url: `${base.origin}${base.path}/chat/completions`, host: base.host, loopback: base.loopback };
}

/** 把 baseURL 拼成模型列表地址 GET {baseURL}/models（OpenAI 兼容接口的官方模型列表）。 */
function modelsUrl(rawBase: string): { url: string; host: string; loopback: boolean } | { error: string } {
  const base = parseBase(rawBase);
  if ("error" in base) return base;
  const path = base.path.endsWith("/models") ? base.path : `${base.path}/models`;
  return { url: `${base.origin}${path}`, host: base.host, loopback: base.loopback };
}

/* 模型列表缓存：同一 bot + 同一 baseURL 30 分钟内不重复请求官网；
 * 同时打开多个下拉只发一个在途请求；官网临时抽风时用旧缓存兜底不报错。
 * bot 改了配置（saveMember）会清掉他的缓存。 */
const modelsCache = new Map<string, { at: number; models: string[] }>();
const modelsInFlight = new Map<string, Promise<ModelsResult>>();
const MODELS_CACHE_MS = 30 * 60 * 1000;

type ModelsResult = { ok: true; models: string[] } | { ok: false; error: string };

type ModelsCfg = { cacheId: string; endpoint: string; apiKey: string };
async function fetchModels(cfg: ModelsCfg): Promise<ModelsResult> {
  const target = modelsUrl(cfg.endpoint);
  if ("error" in target) return { ok: false, error: target.error };
  const cacheKey = `${cfg.cacheId}|${target.url}`;
  const cached = modelsCache.get(cacheKey);
  if (cached && Date.now() - cached.at < MODELS_CACHE_MS) return { ok: true, models: cached.models };
  const inFlight = modelsInFlight.get(cacheKey);
  if (inFlight) return inFlight;
  const task = fetchModelsRemote(cfg, target, cacheKey)
    .then((result): ModelsResult => {
      if (!result.ok && cached) return { ok: true, models: cached.models };
      return result;
    })
    .finally(() => modelsInFlight.delete(cacheKey));
  modelsInFlight.set(cacheKey, task);
  return task;
}

/** 向厂商官网请求模型列表：GET {baseURL}/models，带已保存的 Key。失败给人话原因。 */
async function fetchModelsRemote(
  cfg: ModelsCfg,
  target: { url: string; host: string; loopback: boolean },
  cacheKey: string,
): Promise<ModelsResult> {
  const headers: Record<string, string> = {};
  if (cfg.apiKey) headers.Authorization = `Bearer ${cfg.apiKey}`;
  if (target.host === "api.anthropic.com" && cfg.apiKey) {
    headers["x-api-key"] = cfg.apiKey;
    headers["anthropic-version"] = "2023-06-01";
  }
  // 与聊天调用同理：首连偶发长时间无回应，超时/连不上自动重试一次
  let res: Response | undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < 2 && !res; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      res = await safeFetch(target.url, { method: "GET", headers, signal: controller.signal });
    } catch (e) { lastError = e; } finally { clearTimeout(timer); }
  }
  if (!res) {
    if (target.loopback) {
      return { ok: false, error: "服务端连不上 localhost 的 Ollama（这里的 localhost 指空间服务器，不是你的电脑）。拉取/聊天会改走浏览器直连你本机；若浏览器也连不上，确认 Ollama 已启动并设置 OLLAMA_ORIGINS=* 后重启，或把 baseURL 换成内网穿透的 https 地址" };
    }
    if (lastError instanceof Error && lastError.name === "AbortError") {
      return { ok: false, error: `向 ${target.host} 拉模型列表超时（已自动重试一次），稍后再打开下拉试试` };
    }
    return { ok: false, error: `连不上 ${target.host}（已自动重试一次），检查 baseURL 是否写对` };
  }
  const bodyText = await res.text().catch(() => "");
  if (!res.ok) {
    const detail = providerErrorMessage(bodyText, cfg.apiKey);
    const suffix = detail ? `（${detail}）` : "";
    if (res.status === 401 || res.status === 403) return { ok: false, error: `API Key 无效或没权限（${res.status}），拉不到模型列表，检查 Key 是否填对${suffix}` };
    if (res.status === 404) return { ok: false, error: `对方没有模型列表接口（404），检查 baseURL 是否写对${suffix}` };
    if (res.status === 429) return { ok: false, error: `被限流或额度不足（429），稍后再试${suffix}` };
    if (res.status >= 500) return { ok: false, error: `对方服务出错（${res.status}），稍后再试${suffix}` };
    return { ok: false, error: `拉模型列表被拒绝（${res.status}）${suffix}` };
  }
  // OpenAI 兼容形状 {data:[{id}]}；个别厂商 {models:[{id|name}]} 或裸数组，一并兼容
  let ids: string[] = [];
  try {
    const parsed = JSON.parse(bodyText) as unknown;
    const list = Array.isArray(parsed) ? parsed
      : Array.isArray((parsed as { data?: unknown }).data) ? (parsed as { data: unknown[] }).data
      : Array.isArray((parsed as { models?: unknown }).models) ? (parsed as { models: unknown[] }).models
      : [];
    ids = list.map((item) => {
      if (typeof item === "string") return item;
      const o = item as { id?: unknown; name?: unknown };
      return typeof o.id === "string" ? o.id : typeof o.name === "string" ? o.name.replace(/^models\//, "") : "";
    }).filter(Boolean);
  } catch { /* 下面统一报格式问题 */ }
  // 聚合服务（OpenRouter/硅基流动）模型数百个，上限放宽到 600 不截断常用模型
  const models = [...new Set(ids)].slice(0, 600);
  if (models.length === 0) return { ok: false, error: "对方返回了空的模型列表，检查 baseURL 和 Key 是否对应同一家厂商" };
  modelsCache.set(cacheKey, { at: Date.now(), models });
  return { ok: true, models };
}

/** 提取厂商报错摘要：兼容 OpenAI 式 {error:{message}}、Google 式 [{error:{message}}] 等形状；
 *  摘不到时回退到脱敏后的原文片段。Key 本体和厂商打码片段一律抹掉，绝不回显。 */
function providerErrorMessage(body: string, apiKey: string): string {
  let msg = "";
  try {
    const parsed = JSON.parse(body) as unknown;
    const root = (Array.isArray(parsed) ? parsed[0] : parsed) as
      { error?: { message?: string; status?: string } | string; message?: string; msg?: string } | undefined;
    if (root) {
      msg = typeof root.error === "string" ? root.error
        : root.error?.message ?? root.message ?? root.msg ?? "";
      if (!msg && typeof root.error === "object" && root.error?.status) msg = root.error.status;
    }
  } catch { /* 非 JSON 走下面的原文片段 */ }
  if (!msg.trim() && body.trim()) msg = body.replace(/\s+/g, " ").trim();
  msg = msg.trim().slice(0, 200);
  if (apiKey && msg.includes(apiKey)) msg = msg.split(apiKey).join("***");
  // 厂商常在报错里带打码 Key（如 sk-fake-****0000 / ****0000），一并抹掉
  msg = msg.replace(/\b(?:sk|xai)-[A-Za-z0-9_\-*]{4,}/g, "***").replace(/\*{2,}[A-Za-z0-9]{2,}/g, "***");
  return msg;
}

async function callChatAI(
  cfg: { endpoint: string; model: string; apiKey: string; accessType: MemberRow["accessType"] },
  turns: ChatTurn[],
  timeoutMs: number,
  effort: Effort = "off",
): Promise<CallResult> {
  const target = completionsUrl(cfg.endpoint);
  if ("error" in target) return { ok: false, error: target.error };
  // 各厂商首连偶发长时间无回应、重试即通（2026-12-25 实测 DeepSeek/智谱/MiniMax/Grok 均如此），
  // 超时或连不上时自动重试一次；拿到 HTTP 响应（哪怕报错）不重试。
  const extra = effortParams(target.host, effort) ?? {};
  const hasExtra = Object.keys(extra).length > 0;
  const doFetch = async (withExtra: boolean): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await safeFetch(target.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {}),
        },
        body: JSON.stringify({ model: cfg.model, messages: turns, stream: false, ...(withExtra ? extra : {}) }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };
  let res: Response | undefined;
  let lastError: unknown;
  let effortIgnored = false;
  for (let attempt = 0; attempt < 2 && !res; attempt++) {
    try { res = await doFetch(true); } catch (e) { lastError = e; }
  }
  // 模型不支持思考参数时厂商回 400：去掉参数重试一次，回复里如实标注已忽略
  if (res && res.status === 400 && hasExtra) {
    try {
      const retry = await doFetch(false);
      if (retry.ok) { res = retry; effortIgnored = true; }
    } catch { /* 保留原始 400 报错 */ }
  }
  if (!res) {
    if (lastError instanceof Error && lastError.name === "AbortError") {
      return { ok: false, error: `调用 ${target.host} 超时（已自动重试一次，每次 ${Math.round(timeoutMs / 1000)} 秒没回应）。多半是网络抖动，稍后再点一次；一直超时就检查 baseURL` };
    }
    if (target.loopback) {
      return { ok: false, error: "服务端连不上 localhost 的 Ollama（这里的 localhost 指空间服务器，不是你的电脑）。聊天会改走浏览器直连你本机；若浏览器也连不上，确认 Ollama 已启动并设置 OLLAMA_ORIGINS=* 后重启，或把 baseURL 换成内网穿透的 https 地址" };
    }
    return { ok: false, error: `连不上 ${target.host}（已自动重试一次），检查 baseURL 是否写对、稍后再试` };
  }
  const bodyText = await res.text().catch(() => "");
  if (!res.ok) {
    const detail = providerErrorMessage(bodyText, cfg.apiKey);
    const suffix = detail ? `（${detail}）` : "";
    if (isInsufficientError(res.status, bodyText)) {
      return { ok: false, insufficient: true, error: `余额不足（${res.status}），去厂商控制台充值后再试${suffix}` };
    }
    if (res.status === 401 || res.status === 403) return { ok: false, error: `API Key 无效或没权限（${res.status}），检查 Key 是否填对、是否过期${suffix}` };
    if (res.status === 404) return { ok: false, error: `接口或模型不存在（404），检查 baseURL 和模型名「${cfg.model}」${suffix}` };
    if (res.status === 429) return { ok: false, error: `被限流或额度不足（429），稍后再试或查账户余额${suffix}` };
    if (res.status >= 500) return { ok: false, error: `对方服务出错（${res.status}），稍后再试${suffix}` };
    if (res.status === 400) return { ok: false, error: `请求被拒绝（400），常见原因是模型名「${cfg.model}」不对或 Key 无效，检查这两项${suffix}` };
    return { ok: false, error: `请求被拒绝（${res.status}）${suffix}` };
  }
  let text = "";
  let usage: TokenUsage | undefined;
  try {
    const parsed = JSON.parse(bodyText) as {
      choices?: { message?: { content?: string | { type?: string; text?: string }[] } }[];
      usage?: {
        prompt_tokens?: number; completion_tokens?: number; total_tokens?: number;
        input_tokens?: number; output_tokens?: number;
      };
    };
    const content = parsed.choices?.[0]?.message?.content;
    if (typeof content === "string") text = content;
    else if (Array.isArray(content)) text = content.map((part) => part.text ?? "").join("");
    const u = parsed.usage;
    if (u) {
      const prompt = u.prompt_tokens ?? u.input_tokens ?? 0;
      const completion = u.completion_tokens ?? u.output_tokens ?? 0;
      const total = u.total_tokens ?? prompt + completion;
      if (total > 0) usage = { prompt, completion, total };
    }
  } catch { /* 下面统一报格式问题 */ }
  text = text.replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!text) return { ok: false, error: "对方返回了空回复，可能是模型名不对或模型只输出了思考过程，换个模型名试试" };
  return { ok: true, text: text.slice(0, 8000), effortIgnored, usage };
}

/* 性格角色设定预设：界面存 id，服务端映射成系统提示指令真生效。
 * 自定义文本原样拼进提示（长度已在保存时限制）。 */
const PERSONA_PRESETS: Record<string, string> = {
  warm: "性格温和亲切，像朋友一样耐心，先共情再给建议，不说教",
  sharp: "性格犀利直接，指出问题不绕弯，结论先行，敢于否定不靠谱的想法并说明理由",
  humorous: "性格幽默轻松，适当玩梗和自嘲调节气氛，但正事不含糊",
  rigorous: "性格严谨专业，讲究证据和逻辑，不确定的事明确标注不确定，不编造",
  lively: "性格活泼元气，语气有感染力，多用感叹和鼓励，像打了鸡血的队友",
  steady: "性格沉稳可靠，不慌不忙，把复杂问题拆成可执行的步骤一步步来",
  tsundere: "性格毒舌吐槽，嘴上不饶人但实际很帮忙，吐槽点到为止不人身攻击",
};
const SPEAKING_STYLES: Record<string, string> = {
  concise: "说话简洁直接，短句为主，先给结论再补理由，不堆废话",
  detailed: "说话详细展开，把背景、原理和步骤讲透，适合学习型问题",
  casual: "说话口语自然，像微信聊天，少用书面语和条条框框",
  formal: "说话正式专业，用词准确克制，结构清晰，适合正式场合文本",
  examples: "说话善用比喻和具体例子，把抽象概念落到生活场景里讲",
};
const WORK_STYLES: Record<string, string> = {
  plan_first: "工作风格先计划后执行：先列步骤和风险，确认方向再动手",
  hands_on: "工作风格直接动手少问：能自己判断的直接做，做完汇报结果",
  careful: "工作风格谨慎复核：改动前备份/确认影响面，改完自测并说明验证结果",
  report_often: "工作风格多汇报进度：关键节点主动同步进展、卡点和下一步",
  fast: "工作风格追求速度：先交付可用版本，再迭代打磨，不纠结完美",
};
/** 性格角色设定拼成系统提示片段（聊天 bot）；没设定返回空串。 */
function personaPrompt(m: MemberRow): string {
  const parts: string[] = [];
  if (PERSONA_PRESETS[m.personaPreset]) parts.push(PERSONA_PRESETS[m.personaPreset] ?? "");
  if (SPEAKING_STYLES[m.speakingStyle]) parts.push(SPEAKING_STYLES[m.speakingStyle] ?? "");
  if (m.personaCustom.trim()) parts.push(m.personaCustom.trim().slice(0, 500));
  return parts.length > 0 ? `性格与说话风格设定：${parts.join("；")}。请始终按这个设定回复，不要自称 AI 模型或跳出角色。` : "";
}
/** 工作设定拼成提示片段（工作 agent 占位/将来 CLI 接入共用）；没设定返回空串。 */
function workPrompt(m: MemberRow): string {
  const parts: string[] = [];
  if (m.workDuties.trim()) parts.push(`工作职责：${m.workDuties.trim().slice(0, 500)}`);
  if (WORK_STYLES[m.workStyle]) parts.push(WORK_STYLES[m.workStyle] ?? "");
  if (m.workCustom.trim()) parts.push(m.workCustom.trim().slice(0, 500));
  return parts.join("；");
}

/** 组装上下文：系统人设 + 最近对话（本 bot 的话作 assistant，其余作 user 并标名字）。 */
function buildTurns(
  member: MemberRow, history: MessageRow[], group: boolean,
  latestImages: { mime: string; imageBase64: string }[] = [],
  userName = "朋友",
  speakerName = userName,
): ChatTurn[] {
  const persona = [member.role, member.description].filter(Boolean).join("，");
  // 个性化名字传给 AI：系统提示写明称呼，房间里用户发言也以名字署名，不再叫「主人」。
  // 协作者发言时 speakerName 是协作者本人，历史里每条 user 消息按 senderName 署名，
  // AI 分得清谁说的，不把协作者的话当主人的。
  const personaSetting = personaPrompt(member);
  const system = `你是「${member.name}」${persona ? `（${persona}）` : ""}，在 TOMO ${group ? "房间" : "单聊"}里和「${speakerName}」聊天。称呼对方时用「${speakerName}」，不要叫他主人或用户。${group ? "房间里可能有多人发言，每条消息前标了发言者名字。" : ""}${personaSetting ? `${personaSetting}` : "简洁直接，先给结论；"}用对方的语言回复。`;
  const turns: ChatTurn[] = [{ role: "system", content: system }];
  const sliced = history.slice(-16);
  sliced.forEach((msg, idx) => {
    let content = msg.content.slice(0, 2000);
    if (msg.kind === "user") {
      const isLatest = idx === sliced.length - 1;
      const atts = parseAttachments(msg.attachments);
      for (const a of atts) {
        // 附件全文只随最新一条发，历史附件只留名字占位，避免每轮把文件重发一遍烧 token
        if (a.kind === "text" && a.text && isLatest) content += `\n\n[附件文件 ${a.name} 内容]\n${a.text.slice(0, 12000)}`;
        else if (a.kind === "text") content += `\n[附件文件 ${a.name}]`;
        else if (a.kind === "image" && !(isLatest && latestImages.length > 0)) content += `\n[图片附件 ${a.name}]`;
      }
      if (isLatest && latestImages.length > 0) {
        turns.push({
          role: "user",
          content: [
            { type: "text", text: group ? `${msg.senderName || userName}：${content || "看图回复"}` : content || "看图回复" },
            ...latestImages.map((img) => ({
              type: "image_url" as const,
              image_url: { url: `data:${img.mime};base64,${img.imageBase64}` },
            })),
          ],
        });
      } else {
        turns.push({ role: "user", content: group ? `${msg.senderName || userName}：${content}` : content });
      }
    }
    else if (msg.kind === "member" && msg.senderId === member.id) {
      if (!content.includes("占位回复") && !content.startsWith("⚠️")) turns.push({ role: "assistant", content });
    } else if (msg.kind === "member" && group) {
      turns.push({ role: "user", content: `${msg.senderName}：${content}` });
    }
  });
  return turns;
}

/** 上下文只需最近几条：倒序取 24 条再正过来，长对话不再全量拉历史。 */
async function recentHistory(ctx: Ctx, scope: ReturnType<typeof eq>): Promise<MessageRow[]> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.messages)
    .where(scope).orderBy(desc(schema.messages.id)).limit(24);
  return rows.reverse();
}

/** 让一位 bot 回复：配齐的聊天 AI 真实调用，失败如实报错；其余占位。回复写入消息流。
 * 本地 Ollama 的 localhost 服务端够不到：不写消息，返回待办交给浏览器直连本机，
 * 浏览器拿到回复后经 postLocalReply 写回（图片附件本地直连不带，只带文字）。 */
/** 个性化里的用户名字（设置存服务端 prefs）；没填时注册用户用注册昵称，
 * 其余用通用称呼「朋友」，不预填任何人的名字。 */
async function loadUserName(ctx: Ctx, idn: Identity): Promise<string> {
  const db = ctx.db<typeof schema>();
  const row = idn.kind === "auth-user" && idn.userId !== null
    ? (await db.select({ prefs: schema.authUsers.prefs })
        .from(schema.authUsers).where(eq(schema.authUsers.id, idn.userId)))[0]
    : (await db.select({ prefs: schema.settings.prefs })
        .from(schema.settings).where(eq(schema.settings.id, 1)))[0];
  if (row?.prefs) {
    try {
      const parsed = prefsSchema.safeParse(JSON.parse(row.prefs) as unknown);
      if (parsed.success && parsed.data.userName.trim()) return parsed.data.userName.trim().slice(0, 16);
    } catch { /* 坏 prefs 用兜底名 */ }
  }
  return idn.kind === "auth-user" ? (idn.name ?? "朋友") : "朋友";
}

async function botRespond(
  ctx: Ctx, idn: Identity, member: MemberRow, history: MessageRow[], conversationId: number | null,
  opts: { modelOverride?: string; effort?: Effort; images?: { mime: string; imageBase64: string }[]; roomId?: number | null; speakerName?: string; allowLocal?: boolean } = {},
): Promise<PendingLocalReply | null> {
  const db = ctx.db<typeof schema>();
  const userName = await loadUserName(ctx, idn);
  const speakerName = opts.speakerName ?? userName;
  let content: string;
  const resolved = await resolveMember(ctx, idn.scope, member);
  const cfg = { ...resolved, model: opts.modelOverride?.trim() || member.model };
  if (chatConfigured(cfg) && cfg.accessType === "local") {
    const base = parseBase(cfg.endpoint);
    if (!("error" in base) && base.loopback) {
      // 本地 Ollama 在主人电脑上：全功能身份的浏览器可直连写回（协作者
      // 浏览器连的是他自己电脑的 localhost）；只读身份触发时如实说明
      if (opts.allowLocal === false) {
        await db.insert(schema.messages).values({
          ownerKey: idn.scope, senderName: "系统", kind: "system",
          content: `「${member.name}」是主人电脑上的本地 Ollama，你这边连不上。换一个厂商 bot 聊，或等主人在线时用。`,
          conversationId, roomId: conversationId === null ? opts.roomId ?? null : null,
        });
        return null;
      }
      const turns = buildTurns(member, history, conversationId === null, [], userName, speakerName)
        .map((t) => ({
          role: t.role,
          content: typeof t.content === "string" ? t.content
            : t.content.map((p) => p.type === "text" ? p.text : "[图片附件]").join("\n"),
        }));
      return {
        memberId: member.id, memberName: member.name, endpoint: cfg.endpoint, model: cfg.model,
        conversationId, roomId: conversationId === null ? opts.roomId ?? null : null, turns,
      };
    }
  }
  if (chatConfigured(cfg)) {
    let result: CallResult;
    try {
      result = await callChatAI(
        cfg, buildTurns(member, history, conversationId === null, opts.images ?? [], userName, speakerName),
        45000, opts.effort ?? "off",
      );
    } catch {
      // 意料外异常（网络层/运行时）也如实落失败消息，界面据此给重试入口
      result = { ok: false, error: "调用时出了意外（网络或服务中断），稍后再试" };
    }
    content = result.ok
      ? result.text + (result.effortIgnored ? "\n（注：该模型不支持所选思考强度参数，已忽略）" : "")
      : `⚠️ 调用 ${member.name} 失败：${result.error}。${idn.canConfig ? "点我的头像检查配置，或先「测试连接」；" : ""}可以点下方「重新发送」再试一次。`;
    // 余额状态落库：明确报余额不足就记下（左栏/底栏标灰），调用成功就清除；
    // 普通失败（限流/超时/Key 错）不动，避免误标
    if (result.ok && member.quotaState === "insufficient") await setQuotaStateForBot(ctx, member, false);
    else if (!result.ok && result.insufficient) await setQuotaStateForBot(ctx, member, true);
    // 本地 token 统计：厂商没余额接口时底部用量栏靠它显示已用
    if (result.ok && result.usage) {
      const u = result.usage;
      await db.insert(schema.memberUsage).values({
        memberId: member.id, promptTokens: u.prompt, completionTokens: u.completion,
        totalTokens: u.total, calls: 1, updatedAt: new Date(),
      }).onConflictDoUpdate({
        target: schema.memberUsage.memberId,
        set: {
          promptTokens: sql`${schema.memberUsage.promptTokens} + ${u.prompt}`,
          completionTokens: sql`${schema.memberUsage.completionTokens} + ${u.completion}`,
          totalTokens: sql`${schema.memberUsage.totalTokens} + ${u.total}`,
          calls: sql`${schema.memberUsage.calls} + 1`,
          updatedAt: new Date(),
        },
      }).catch(() => undefined);
      clearUsageCache(member.id);
    }
  } else {
    content = placeholderReply(cfg, speakerName, idn.canConfig);
  }
  await db.insert(schema.messages).values({
    ownerKey: idn.scope,
    senderId: member.id, senderName: member.name, kind: "member", content, conversationId,
    roomId: conversationId === null ? opts.roomId ?? null : null,
  });
  return null;
}

function decodeBase64(base64: string, label: string): Uint8Array {
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    throw new Error(`${label}读取失败，重新添加试试`);
  }
}
async function storeAvatar(ctx: Ctx, memberId: number, base64: string, mimeType: string): Promise<string> {
  const bytes = decodeBase64(base64, "头像图片");
  const key = `avatar/member-${memberId}-${Date.now()}`;
  await ctx.blobs.put(key, bytes, { contentType: mimeType });
  return key;
}

/** 房间成员校验：能当 bot 的（非主人，或主人位配成聊天 AI）且配置好的才能新加入房间。
 * 已在房间里、后来变未配置的成员（grandfatherIds）允许保留/移出，不因改名等保存被踢；
 * 但移出后想再加回来，必须先配好。未配置的新成员直接拒绝并说明差什么。 */
async function validBotIds(
  ctx: Ctx, ids: number[], idn: Identity, grandfatherIds: number[] = [],
): Promise<{ validIds: number[]; names: string[] }> {
  const unique = [...new Set(ids)];
  if (unique.length === 0) return { validIds: [], names: [] };
  const db = ctx.db<typeof schema>();
  const rawRows = await db.select().from(schema.members)
    .where(and(eq(schema.members.ownerKey, idn.scope), inArray(schema.members.id, unique)));
  const rows = await resolveMembers(ctx, idn.scope, rawRows);
  const bots = rows.filter((m) => m.kind !== "owner" || m.agentType === "chat");
  const grandfather = new Set(grandfatherIds);
  const unconfigured = bots.filter((m) => !botConfigured(m) && !grandfather.has(m.id));
  if (unconfigured.length > 0) {
    const detail = unconfigured.map((m) => `「${m.name}」${missingText(m)}`).join("；");
    throw new Error(`${detail}，还没配置好，不能加入房间。配好后再加进来。`);
  }
  const ok = new Map(bots.map((m) => [m.id, m.name]));
  const validIds = unique.filter((id) => ok.has(id));
  return { validIds, names: validIds.map((id) => ok.get(id) ?? "").filter(Boolean) };
}

/* ---------- 底部用量栏：各 bot 剩余额度/已用 ----------
 * 能查的厂商走官方接口（DeepSeek /user/balance、Kimi /v1/users/me/balance、
 * OpenAI organization/costs 需管理员 Key、OpenRouter /api/v1/auth/key、
 * 硅基流动 /v1/user/info）；查不到的如实标「无法查询」并显示本地 token 统计，
 * 不编造百分比/重置时间。结果缓存 10 分钟，force 才重新请求厂商。 */
type UsageInfo = {
  memberId: number;
  // insufficient = 余额不足（查到余额为 0，或上次调用被厂商明确报欠费）；unavailable = 无法查询
  status: "ok" | "insufficient" | "unavailable" | "unconfigured" | "local";
  headline: string; // 底栏短文案：¥12.34 / 已用 12.3k / 余额不足 / 无法查询 / 未配置
  detail: string[]; // 弹层/tooltip 明细行
  percent: number | null; // 有明确额度上限时才有（已用百分比）
  updatedAt: string;
  rechargeUrl: string | null; // 官网充值/控制台页（只放已知官方地址，未知厂商为 null 不编）
  rechargeLabel: string; // 「去续费」/「打开控制台」，无链接时为空
};

/** 已知厂商的官方充值/控制台页（按 API host 认，不按 bot 名字猜）。
 * 深链只用确知的充值页；只知控制台域名的给根地址并标「打开控制台」。 */
function rechargeFor(host: string): { url: string; label: string } | null {
  switch (host) {
    case "api.deepseek.com": return { url: "https://platform.deepseek.com/top_up", label: "去续费" };
    case "api.moonshot.cn": return { url: "https://platform.moonshot.cn/console/account", label: "去续费" };
    case "api.moonshot.ai": return { url: "https://platform.moonshot.ai/console/account", label: "去续费" };
    case "api.openai.com": return { url: "https://platform.openai.com/settings/organization/billing/overview", label: "去续费" };
    case "openrouter.ai": return { url: "https://openrouter.ai/settings/credits", label: "去续费" };
    case "api.anthropic.com": return { url: "https://console.anthropic.com/settings/billing", label: "去续费" };
    case "api.siliconflow.cn": return { url: "https://cloud.siliconflow.cn/", label: "打开控制台" };
    case "api.siliconflow.com": return { url: "https://cloud.siliconflow.com/", label: "打开控制台" };
    case "generativelanguage.googleapis.com": return { url: "https://aistudio.google.com/", label: "打开控制台" };
    case "dashscope.aliyuncs.com": return { url: "https://bailian.console.aliyun.com/", label: "打开控制台" };
    case "open.bigmodel.cn": return { url: "https://open.bigmodel.cn/", label: "打开控制台" };
    case "api.minimaxi.com": return { url: "https://platform.minimaxi.com/", label: "打开控制台" };
    case "api.minimax.io": return { url: "https://platform.minimax.io/", label: "打开控制台" };
    case "api.x.ai": return { url: "https://console.x.ai/", label: "打开控制台" };
    case "api.groq.com": return { url: "https://console.groq.com/", label: "打开控制台" };
    default: return null;
  }
}
const rechargeFields = (host: string) => {
  const r = rechargeFor(host);
  return { rechargeUrl: r?.url ?? null, rechargeLabel: r?.label ?? "" };
};
const usageCache = new Map<string, { at: number; info: UsageInfo }>();
const usageInFlight = new Map<string, Promise<UsageInfo>>();
function clearUsageCache(memberId: number) {
  for (const k of [...usageCache.keys()]) if (k.startsWith(`${memberId}|`)) usageCache.delete(k);
}
const USAGE_CACHE_MS = 10 * 60 * 1000;
const money = (currency: string, value: number) =>
  `${currency === "CNY" ? "¥" : currency === "USD" ? "$" : `${currency} `}${(Number.isFinite(value) ? value : 0).toFixed(2)}`;
const fmtTokens = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

async function fetchJson(url: string, apiKey: string, timeoutMs = 12000): Promise<{ ok: true; data: unknown } | { ok: false; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await safeFetch(url, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status };
    return { ok: true, data: await res.json().catch(() => null) };
  } catch {
    return { ok: false, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

type LocalUsage = { promptTokens: number; completionTokens: number; totalTokens: number; calls: number } | undefined;
function localUsageDetail(local: LocalUsage): string[] {
  if (!local || local.totalTokens <= 0) return ["本地还没有 token 统计（在这里聊天后开始累计）"];
  return [
    `本地统计已用 ${fmtTokens(local.totalTokens)} tokens（输入 ${fmtTokens(local.promptTokens)} · 输出 ${fmtTokens(local.completionTokens)} · ${local.calls} 次调用）`,
  ];
}

async function fetchVendorUsage(member: MemberRow, local: LocalUsage): Promise<UsageInfo> {
  const now = new Date().toISOString();
  const base = parseBase(member.endpoint);
  const host0 = "error" in base ? "" : base.host;
  const unavailable = (reason: string): UsageInfo => ({
    memberId: member.id, status: "unavailable",
    headline: local && local.totalTokens > 0 ? `已用 ${fmtTokens(local.totalTokens)}` : "无法查询",
    detail: [reason, ...localUsageDetail(local)],
    percent: null, updatedAt: now, ...rechargeFields(host0),
  });
  if ("error" in base) return unavailable("baseURL 不对，查不了余额");
  const { origin, host } = base;
  const rf = rechargeFields(host);
  const key = member.apiKey;

  if (host === "api.deepseek.com") {
    const r = await fetchJson(`${origin}/user/balance`, key);
    if (!r.ok) return unavailable(r.status === 401 || r.status === 403 ? "DeepSeek 余额查询被拒（Key 无效或没权限）" : "DeepSeek 余额暂时查不到，稍后刷新");
    const payload = r.data as { is_available?: boolean; balance_infos?: { currency?: string; total_balance?: string; granted_balance?: string; topped_up_balance?: string }[] } | null;
    const infos = payload?.balance_infos ?? [];
    const info = infos.find((i) => i.currency === "CNY") ?? infos[0];
    if (!info) return unavailable("DeepSeek 没返回余额信息");
    const total = Number(info.total_balance ?? NaN);
    if (!Number.isFinite(total)) return unavailable("DeepSeek 没返回可读的余额信息");
    const currency = info.currency ?? "CNY";
    const insufficient = total <= 0 || payload?.is_available === false;
    return {
      memberId: member.id, status: insufficient ? "insufficient" : "ok",
      headline: insufficient ? "余额不足" : money(currency, total),
      detail: [
        insufficient
          ? `余额不足：剩余 ${money(currency, total)}（赠送 ${money(currency, Number(info.granted_balance ?? 0))} · 充值 ${money(currency, Number(info.topped_up_balance ?? 0))}），充值后再聊`
          : `剩余余额 ${money(currency, total)}（赠送 ${money(currency, Number(info.granted_balance ?? 0))} · 充值 ${money(currency, Number(info.topped_up_balance ?? 0))}）`,
        ...localUsageDetail(local),
      ],
      percent: null, updatedAt: now, ...rf,
    };
  }
  if (host === "api.moonshot.cn" || host === "api.moonshot.ai") {
    const r = await fetchJson(`${origin}/v1/users/me/balance`, key);
    if (!r.ok) return unavailable(r.status === 401 || r.status === 403 ? "Kimi 余额查询被拒（Key 与平台不一致或无效）" : "Kimi 余额暂时查不到，稍后刷新");
    const data = (r.data as { data?: { available_balance?: number; voucher_balance?: number; cash_balance?: number } } | null)?.data;
    if (!data || typeof data.available_balance !== "number") return unavailable("Kimi 没返回余额信息");
    const currency = host.endsWith(".cn") ? "CNY" : "USD";
    const insufficient = data.available_balance <= 0;
    return {
      memberId: member.id, status: insufficient ? "insufficient" : "ok",
      headline: insufficient ? "余额不足" : money(currency, data.available_balance),
      detail: [
        insufficient
          ? `余额不足：可用 ${money(currency, data.available_balance)}（现金 ${money(currency, data.cash_balance ?? 0)} · 代金券 ${money(currency, data.voucher_balance ?? 0)}），充值后再聊`
          : `可用余额 ${money(currency, data.available_balance)}（现金 ${money(currency, data.cash_balance ?? 0)} · 代金券 ${money(currency, data.voucher_balance ?? 0)}）`,
        ...localUsageDetail(local),
      ],
      percent: null, updatedAt: now, ...rf,
    };
  }
  if (host === "api.openai.com") {
    // 用量/费用接口只认组织管理员 Key（sk-admin-）；普通 Key 查不到就如实说
    const start = Math.floor((Date.now() - 30 * 24 * 3600 * 1000) / 1000);
    const r = await fetchJson(`${origin}/v1/organization/costs?start_time=${start}&limit=31`, key);
    if (!r.ok) {
      return unavailable(r.status === 401 || r.status === 403
        ? "OpenAI 用量接口需要组织管理员 Key（sk-admin-），普通 Key 查不到余额"
        : "OpenAI 用量暂时查不到，稍后刷新");
    }
    const buckets = (r.data as { data?: { results?: { amount?: { value?: number; currency?: string } }[] }[] } | null)?.data ?? [];
    let sum = 0;
    for (const b of buckets) for (const item of b.results ?? []) sum += item.amount?.value ?? 0;
    return {
      memberId: member.id, status: "ok", headline: `近30天 $${sum.toFixed(2)}`,
      detail: [`近 30 天已用 $${sum.toFixed(2)}（OpenAI 费用接口，管理员 Key）`, ...localUsageDetail(local)],
      percent: null, updatedAt: now, ...rf,
    };
  }
  if (host === "openrouter.ai") {
    const r = await fetchJson(`${origin}/api/v1/auth/key`, key);
    if (!r.ok) return unavailable("OpenRouter 额度暂时查不到，稍后刷新");
    const data = (r.data as { data?: { usage?: number; limit?: number | null; limit_remaining?: number | null } } | null)?.data;
    if (!data) return unavailable("OpenRouter 没返回额度信息");
    if (typeof data.limit_remaining === "number") {
      const percent = data.limit && data.limit > 0
        ? Math.min(100, Math.max(0, Math.round(((data.limit - data.limit_remaining) / data.limit) * 100))) : null;
      const insufficient = data.limit_remaining <= 0;
      return {
        memberId: member.id, status: insufficient ? "insufficient" : "ok",
        headline: insufficient ? "余额不足" : money("USD", data.limit_remaining),
        detail: [`${insufficient ? "余额不足：" : ""}剩余额度 ${money("USD", data.limit_remaining)}${data.limit ? ` / 上限 ${money("USD", data.limit)}` : ""}（已用 ${money("USD", data.usage ?? 0)}）`, ...localUsageDetail(local)],
        percent, updatedAt: now, ...rf,
      };
    }
    return {
      memberId: member.id, status: "ok", headline: `已用 $${(data.usage ?? 0).toFixed(2)}`,
      detail: [`已用 ${money("USD", data.usage ?? 0)}（此 Key 未设额度上限）`, ...localUsageDetail(local)],
      percent: null, updatedAt: now, ...rf,
    };
  }
  if (host === "api.siliconflow.cn" || host === "api.siliconflow.com") {
    const r = await fetchJson(`${origin}/v1/user/info`, key);
    if (!r.ok) return unavailable("硅基流动余额暂时查不到，稍后刷新");
    const data = (r.data as { data?: { balance?: string; totalBalance?: string; chargeBalance?: string } } | null)?.data;
    const total = Number(data?.totalBalance ?? data?.balance ?? NaN);
    if (!Number.isFinite(total)) return unavailable("硅基流动没返回余额信息");
    const insufficient = total <= 0;
    return {
      memberId: member.id, status: insufficient ? "insufficient" : "ok",
      headline: insufficient ? "余额不足" : money("CNY", total),
      detail: [insufficient ? `余额不足：剩余 ${money("CNY", total)}，充值后再聊` : `剩余余额 ${money("CNY", total)}`, ...localUsageDetail(local)],
      percent: null, updatedAt: now, ...rf,
    };
  }
  // 其余厂商（Claude/Gemini/通义/智谱/MiniMax/Grok/自定义等）：
  // 普通 API Key 没有公开的余额查询接口，如实标无法查询 + 本地 token 统计。
  // 无法查询≠不可用：通义千问（百炼）是积分制、没有余额接口，只要模型能
  // 接通就正常显示不标灰；只有调用被明确报欠费/积分不足才标余额不足。
  if (base.host === "dashscope.aliyuncs.com") {
    return unavailable("通义千问（百炼）是积分制，没有余额查询接口，积分请在百炼控制台查看；能正常回复即为可用，不标灰");
  }
  return unavailable("该厂商未提供普通 API Key 可查的余额接口，余额请在厂商控制台查看；能正常回复即为可用，不标灰");
}

export const Actions = {
  getState: defineAction({
    description: "读取成员（聊天 AI/工作 agent，含所属文件夹）、bot 文件夹、房间与单聊会话列表（不含消息，消息走 getMessages 分页）。",
    request: z.object({ ...sessionField }), response: stateResponse,
    async handler(ctx, args): Promise<State> {
      const idn = await resolveIdentity(ctx, args.sessionToken); return loadMeta(ctx, idn); },
  }),
  getSettings: defineAction({
    description: "读取服务端保存的界面设置（外观/个性化/壁纸/透明度/默认推理等）与自定义壁纸图片；从没保存过时 settings 为 null。",
    request: z.object({ ...sessionField }),
    response: z.object({
      allowed: z.boolean(), settings: prefsSchema.nullable(), wallpaperImage: z.string(),
    }),
    async handler(ctx, args): Promise<{ allowed: boolean; settings: Prefs | null; wallpaperImage: string }> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      await prepareWorkspace(ctx, idn);
      // 全局设置/壁纸只给全功能身份（主人/use 协作者共用一份）；只读身份
      // 明确 allowed:false，用自己浏览器里的本地设置
      if (!idn.canConfig) return { allowed: false, settings: null, wallpaperImage: "" };
      const db = ctx.db<typeof schema>();
      const [row] = idn.kind === "auth-user" && idn.userId !== null
        ? await db.select({ prefs: schema.authUsers.prefs, wallpaperImage: schema.authUsers.wallpaperImage })
            .from(schema.authUsers).where(eq(schema.authUsers.id, idn.userId))
        : await db.select().from(schema.settings).where(eq(schema.settings.id, 1));
      let settings: Prefs | null = null;
      if (row?.prefs) {
        try {
          const parsed = prefsSchema.safeParse(JSON.parse(row.prefs) as unknown);
          if (parsed.success) settings = parsed.data;
        } catch { settings = null; }
      }
      return { allowed: true, settings, wallpaperImage: row?.wallpaperImage ?? "" };
    },
  }),
  saveSettings: defineAction({
    description: "保存界面设置到服务端（外观/个性化/壁纸选择/透明度/默认推理/默认回复 bot 等全部），刷新后恢复。",
    request: z.object({ ...sessionField, settings: prefsSchema }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const prefs = JSON.stringify(args.settings);
      if (idn.kind === "auth-user" && idn.userId !== null) {
        await db.update(schema.authUsers).set({ prefs }).where(eq(schema.authUsers.id, idn.userId));
        return okTrue();
      }
      const [row] = await db.select({ id: schema.settings.id })
        .from(schema.settings).where(eq(schema.settings.id, 1));
      if (row) {
        await db.update(schema.settings)
          .set({ prefs, updatedAt: new Date() }).where(eq(schema.settings.id, 1));
      } else {
        await db.insert(schema.settings).values({ id: 1, prefs });
      }
      return okTrue();
    },
  }),
  saveWallpaper: defineAction({
    description: "保存自定义壁纸图片（压缩后的 dataURL）到服务端；传空字符串清除。刷新后恢复。",
    request: z.object({ ...sessionField,
      image: z.string().max(2_000_000, "壁纸图片太大，换一张小一点的").default(""),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      if (args.image && !/^data:image\/(jpeg|png|webp);base64,/.test(args.image)) {
        throw new Error("壁纸图片格式不对，换一张试试");
      }
      const db = ctx.db<typeof schema>();
      if (idn.kind === "auth-user" && idn.userId !== null) {
        await db.update(schema.authUsers).set({ wallpaperImage: args.image })
          .where(eq(schema.authUsers.id, idn.userId));
        return okTrue();
      }
      const [row] = await db.select({ id: schema.settings.id })
        .from(schema.settings).where(eq(schema.settings.id, 1));
      if (row) {
        await db.update(schema.settings)
          .set({ wallpaperImage: args.image, updatedAt: new Date() }).where(eq(schema.settings.id, 1));
      } else {
        await db.insert(schema.settings).values({ id: 1, wallpaperImage: args.image });
      }
      return okTrue();
    },
  }),
  getUsage: defineAction({
    description: "各 bot 剩余额度/已用：能查的厂商走官方余额接口（DeepSeek/Kimi/OpenRouter/硅基流动，OpenAI 需管理员 Key 查费用），余额为 0 或上次调用被厂商明确报欠费（如智谱 1113）标余额不足，查不到标无法查询并给本地 token 统计。服务端缓存 10 分钟，force=true 立即重新查询。",
    request: z.object({ ...sessionField, force: z.boolean().default(false) }),
    response: z.object({
      allowed: z.boolean(),
      items: z.array(z.object({
        memberId: z.number(),
        status: z.enum(["ok", "insufficient", "unavailable", "unconfigured", "local"]),
        headline: z.string(), detail: z.array(z.string()),
        percent: z.number().nullable(), updatedAt: z.string(),
        rechargeUrl: z.string().nullable(), rechargeLabel: z.string(),
      })),
    }),
    async handler(ctx, args): Promise<{ allowed: boolean; items: UsageInfo[] }> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      // 余额只给全功能身份；只读身份明确 allowed:false + 空清单，不抛错刷 500
      if (!idn.canConfig) return { allowed: false, items: [] };
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [rawMemberRows, usageRows] = await Promise.all([
        db.select().from(schema.members).where(eq(schema.members.ownerKey, idn.scope))
          .orderBy(asc(schema.members.sortOrder), asc(schema.members.id)),
        db.select().from(schema.memberUsage),
      ]);
      // 用池 Key 的 bot 余额按池 Key 查（聚合服务查聚合账户余额）；
      // 查不到余额的厂商仍标无法查询不标灰，只有明确欠费才标余额不足
      const memberRows = await resolveMembers(ctx, idn.scope, rawMemberRows);
      const localById = new Map(usageRows.map((u) => [u.memberId, u]));
      const bots = memberRows.filter((m) => m.kind !== "owner" || m.agentType === "chat");
      const items = await Promise.all(bots.map(async (m): Promise<UsageInfo> => {
        const now = new Date().toISOString();
        if (!botConfigured(m)) {
          // 没配齐也给官网续费入口（host 认得出来时），方便先去充值/拿 Key
          const b = parseBase(m.endpoint);
          return {
            memberId: m.id, status: "unconfigured", headline: "未配置",
            detail: [`还没配置好（${missingText(m)}），配好后才能查额度`],
            percent: null, updatedAt: now,
            ...rechargeFields("error" in b ? "" : b.host),
          };
        }
        if (m.agentType === "work") {
          return {
            memberId: m.id, status: "unavailable", headline: "无法查询",
            detail: ["工作 agent 的额度在 CLI 自己的账号里，这里查不到"],
            percent: null, updatedAt: now, rechargeUrl: null, rechargeLabel: "",
          };
        }
        if (m.accessType === "local") {
          return {
            memberId: m.id, status: "local", headline: "本地",
            detail: ["本地 Ollama 运行，不扣厂商额度", ...localUsageDetail(localById.get(m.id))],
            percent: null, updatedAt: now, rechargeUrl: null, rechargeLabel: "",
          };
        }
        const cacheKey = `${m.id}|${m.endpoint}|${m.keyProvider}|${m.apiKey.length}`;
        const cached = usageCache.get(cacheKey);
        let info: UsageInfo;
        if (!args.force && cached && Date.now() - cached.at < USAGE_CACHE_MS) {
          info = cached.info;
        } else {
          const inFlight = usageInFlight.get(cacheKey);
          if (inFlight) {
            info = await inFlight;
          } else {
            const task = fetchVendorUsage(m, localById.get(m.id))
              .then((fresh) => { usageCache.set(cacheKey, { at: Date.now(), info: fresh }); return fresh; })
              .finally(() => usageInFlight.delete(cacheKey));
            usageInFlight.set(cacheKey, task);
            info = await task;
          }
        }
        // 查不到余额的厂商（智谱等）：上次调用被明确报余额不足/欠费就标「余额不足」，
        // 不再只显示无法查询；状态字段上线前的旧失败消息也回填一次
        if (info.status === "unavailable") {
          let insufficient = m.quotaState === "insufficient";
          if (!insufficient) {
            const [last] = await db.select({ content: schema.messages.content, createdAt: schema.messages.createdAt })
              .from(schema.messages)
              .where(and(eq(schema.messages.ownerKey, idn.scope), eq(schema.messages.senderId, m.id)))
              .orderBy(desc(schema.messages.id)).limit(1);
            if (last && last.content.startsWith("⚠️") && INSUFFICIENT_RE.test(last.content)) {
              insufficient = true;
              await db.update(schema.members)
                .set({ quotaState: "insufficient", quotaStateAt: last.createdAt })
                .where(eq(schema.members.id, m.id)).catch(() => undefined);
            }
          }
          if (insufficient) {
            return {
              ...info, status: "insufficient" as const, headline: "余额不足",
              detail: ["余额不足：上次调用被厂商明确报欠费，充值后再聊", ...info.detail],
            };
          }
        }
        return info;
      }));
      return { allowed: true, items };
    },
  }),
  getMessages: defineAction({
    description: "分页读取某个单聊或房间的消息：默认最近 50 条，传 beforeId（当前最早一条的 id）加载更早的一页，传 aroundId 取该消息前后一页（搜索/历史跳转定位），hasMore 表示还有更早的。",
    request: z.object({ ...sessionField,
      conversationId: z.number().int().nullable().default(null),
      roomId: z.number().int().nullable().default(null),
      beforeId: z.number().int().nullable().default(null),
      aroundId: z.number().int().nullable().default(null),
      limit: z.number().int().min(1).max(100).default(50),
    }),
    response: messagePageResponse,
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      await prepareWorkspace(ctx, idn);
      if (idn.kind === "guest") return { messages: [], hasMore: false };
      const db = ctx.db<typeof schema>();
      // 只能读自己工作区的单聊/房间；只读协作者只能读自己建的单聊
      if (args.conversationId !== null) {
        const [conv] = await db.select().from(schema.conversations)
          .where(and(eq(schema.conversations.id, args.conversationId), eq(schema.conversations.ownerKey, idn.scope)));
        if (!conv || !canReadConversation(idn, conv)) return { messages: [], hasMore: false };
      } else if (args.roomId !== null) {
        const [room] = await db.select({ id: schema.rooms.id }).from(schema.rooms)
          .where(and(eq(schema.rooms.id, args.roomId), eq(schema.rooms.ownerKey, idn.scope)));
        if (!room) return { messages: [], hasMore: false };
      }
      return loadMessagePage(ctx, args, args.beforeId, args.limit, args.aroundId);
    },
  }),
  searchMessages: defineAction({
    description: "全局搜索全部单聊与房间的消息（内容与发送者名，最新在前），返回命中片段与所属单聊/房间 id，点结果可跳到原消息定位。",
    request: z.object({ ...sessionField,
      query: z.string().trim().min(1, "先输入要搜的内容").max(60),
      limit: z.number().int().min(1).max(60).default(50),
    }),
    response: z.object({
      items: z.array(z.object({
        id: z.number(), senderName: z.string(),
        kind: z.enum(["user", "member", "system", "task"]),
        snippet: z.string(),
        conversationId: z.number().nullable(), roomId: z.number().nullable(),
        createdAt: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      // LIKE 通配符转义：用户搜 %/_ 就按字面搜
      const pattern = `%${args.query.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      // 搜索范围：全功能身份搜工作区全部；只读协作者房间 + 自己单聊
      const scope = idn.kind === "guest"
        ? sql`1 = 0`
        : idn.canConfig
          ? sql`${schema.messages.ownerKey} = ${idn.scope}`
          : sql`${schema.messages.ownerKey} = ${idn.scope}
              AND (${schema.messages.roomId} IS NOT NULL
                OR ${schema.messages.conversationId} IN (
                  SELECT id FROM conversations WHERE created_by = ${idn.key}))`;
      const rows = await db.select().from(schema.messages)
        .where(sql`(${schema.messages.content} LIKE ${pattern} ESCAPE '\\'
          OR ${schema.messages.senderName} LIKE ${pattern} ESCAPE '\\')
          AND ${scope}
          AND NOT (${schema.messages.kind} = 'system' AND (
            ${schema.messages.content} LIKE '%已加入（%'
            OR ${schema.messages.content} LIKE '%已移出团队。'
            OR ${schema.messages.content} LIKE '%的单聊已开始%'))`)
        .orderBy(desc(schema.messages.id)).limit(args.limit);
      const q = args.query.toLowerCase();
      const items = rows.map((m) => {
        const idx = m.content.toLowerCase().indexOf(q);
        let snippet: string;
        if (idx < 0) {
          snippet = m.content.slice(0, 90).replace(/\s+/g, " ");
        } else {
          const start = Math.max(0, idx - 30);
          const end = Math.min(m.content.length, idx + args.query.length + 50);
          snippet = `${start > 0 ? "…" : ""}${m.content.slice(start, end).replace(/\s+/g, " ")}${end < m.content.length ? "…" : ""}`;
        }
        return {
          id: m.id, senderName: m.senderName, kind: m.kind, snippet,
          conversationId: m.conversationId, roomId: m.roomId,
          createdAt: m.createdAt.toISOString(),
        };
      });
      return { items };
    },
  }),
  getRoomHistory: defineAction({
    description: "房间聊天记录索引：按日期（调用方时区）分组返回每天消息数、首条消息 id 与预览，点某天可跳到当天第一条定位。",
    request: z.object({ ...sessionField,
      roomId: z.number().int(),
      timeZone: z.string().max(64).default("Asia/Shanghai"),
    }),
    response: z.object({
      total: z.number(),
      days: z.array(z.object({
        date: z.string(), count: z.number(),
        firstMessageId: z.number(), lastMessageId: z.number(),
        firstTime: z.string(), lastTime: z.string(),
        previewSender: z.string(), preview: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      let tz = args.timeZone;
      try { new Intl.DateTimeFormat("en-CA", { timeZone: tz }); } catch { tz = "Asia/Shanghai"; }
      const dateFmt = new Intl.DateTimeFormat("en-CA", {
        timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      });
      const timeFmt = new Intl.DateTimeFormat("zh-CN", {
        timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false,
      });
      const [room] = await db.select({ id: schema.rooms.id }).from(schema.rooms)
        .where(and(eq(schema.rooms.id, args.roomId), eq(schema.rooms.ownerKey, idn.scope)));
      if (!room) return { total: 0, days: [] };
      const rows = await db.select({
        id: schema.messages.id, senderName: schema.messages.senderName,
        kind: schema.messages.kind, createdAt: schema.messages.createdAt,
        preview: sql<string>`substr(${schema.messages.content}, 1, 90)`,
      }).from(schema.messages)
        .where(eq(schema.messages.roomId, args.roomId))
        .orderBy(asc(schema.messages.id));
      type Day = {
        date: string; count: number; firstMessageId: number; lastMessageId: number;
        firstTime: string; lastTime: string; previewSender: string; preview: string;
      };
      const byDate = new Map<string, Day>();
      let total = 0;
      for (const m of rows) {
        // 与消息流一致：加入/移出系统消息不计入记录
        if (m.kind === "system" && (/ 已加入（/.test(m.preview) || / 已移出团队。$/.test(m.preview.trim()))) continue;
        total += 1;
        const date = dateFmt.format(m.createdAt);
        const time = timeFmt.format(m.createdAt);
        const day = byDate.get(date);
        if (!day) {
          byDate.set(date, {
            date, count: 1, firstMessageId: m.id, lastMessageId: m.id,
            firstTime: time, lastTime: time,
            previewSender: m.senderName,
            preview: m.preview.replace(/\s+/g, " ").trim(),
          });
        } else {
          day.count += 1;
          day.lastMessageId = m.id;
          day.lastTime = time;
          // 预览优先当天第一条真人/bot 发言，系统提示不占位
          if ((day.previewSender === "系统") && m.kind !== "system") {
            day.previewSender = m.senderName;
            day.preview = m.preview.replace(/\s+/g, " ").trim();
          }
        }
      }
      return { total, days: [...byDate.values()].sort((a, b) => b.date.localeCompare(a.date)) };
    },
  }),
  storageStats: defineAction({
    description: "存储用量统计：消息/会话/房间/bot 条数、附件个数、对象存储（头像+附件图）文件数与总字节。",
    request: z.object({ ...sessionField }),
    response: z.object({
      allowed: z.boolean(),
      messages: z.number(), conversations: z.number(), rooms: z.number(), members: z.number(),
      attachments: z.number(), blobFiles: z.number(), blobBytes: z.number(),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      // 存储统计只给全功能身份真实计数；只读身份明确 allowed:false
      if (!idn.canConfig) {
        return { allowed: false, messages: 0, conversations: 0, rooms: 0, members: 0, attachments: 0, blobFiles: 0, blobBytes: 0 };
      }
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const countScoped = async (rows: Promise<{ n: number }[]>) => Number((await rows)[0]?.n ?? 0);
      const [messages, conversations, rooms, members] = await Promise.all([
        countScoped(db.select({ n: count() }).from(schema.messages)
          .where(eq(schema.messages.ownerKey, idn.scope))),
        countScoped(db.select({ n: count() }).from(schema.conversations)
          .where(eq(schema.conversations.ownerKey, idn.scope))),
        countScoped(db.select({ n: count() }).from(schema.rooms)
          .where(eq(schema.rooms.ownerKey, idn.scope))),
        countScoped(db.select({ n: count() }).from(schema.members)
          .where(eq(schema.members.ownerKey, idn.scope))),
      ]);
      const attRows = await db.select({ attachments: schema.messages.attachments })
        .from(schema.messages)
        .where(and(eq(schema.messages.ownerKey, idn.scope), ne(schema.messages.attachments, "[]")));
      const attachments = attRows.reduce((sum, r) => sum + parseAttachments(r.attachments).length, 0);
      if (idn.kind === "auth-user") {
        // 注册用户只统计自己附件文件，不暴露全局对象存储
        const keys = attachmentBlobKeys(attRows);
        const heads = await Promise.all(keys.map((k) => ctx.blobs.head(k).catch(() => null)));
        return {
          allowed: true, messages, conversations, rooms, members, attachments,
          blobFiles: keys.length,
          blobBytes: heads.reduce((sum, h) => sum + (h ? h.sizeBytes || h.size || 0 : 0), 0),
        };
      }
      const blobs = await ctx.blobs.list().catch(() => []);
      return {
        allowed: true,
        messages, conversations, rooms, members, attachments,
        blobFiles: blobs.length,
        blobBytes: blobs.reduce((sum, b) => sum + (b.sizeBytes || b.size || 0), 0),
      };
    },
  }),
  exportChats: defineAction({
    description: "导出全部聊天记录（bot 名单不含 Key、房间、单聊会话、全部消息与附件清单）为 JSON 结构，客户端下载成文件备份/归档。",
    request: z.object({ ...sessionField }),
    response: z.object({
      allowed: z.boolean(), error: z.string(),
      exportedAt: z.string(),
      members: z.array(z.object({ id: z.number(), name: z.string(), model: z.string() })),
      rooms: z.array(roomSchema),
      conversations: z.array(conversationSchema),
      messages: z.array(z.object({
        id: z.number(), senderName: z.string(), kind: z.string(), content: z.string(),
        conversationId: z.number().nullable(), roomId: z.number().nullable(), createdAt: z.string(),
        attachments: z.array(z.object({ name: z.string(), mime: z.string(), size: z.number(), kind: z.string() })),
      })),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) {
        return {
          allowed: false, error: OWNER_ONLY_ERROR, exportedAt: new Date().toISOString(),
          members: [], rooms: [], conversations: [], messages: [],
        };
      }
      const meta = await loadMeta(ctx, idn);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.messages)
        .where(eq(schema.messages.ownerKey, idn.scope)).orderBy(asc(schema.messages.id));
      return {
        allowed: true, error: "",
        exportedAt: new Date().toISOString(),
        members: meta.members.map((m) => ({ id: m.id, name: m.name, model: m.model })),
        rooms: meta.rooms,
        conversations: meta.conversations,
        messages: rows.map((m) => ({
          id: m.id, senderName: m.senderName, kind: m.kind, content: m.content,
          conversationId: m.conversationId, roomId: m.roomId, createdAt: m.createdAt.toISOString(),
          attachments: parseAttachments(m.attachments).map((a) => ({
            name: a.name, mime: a.mime, size: a.size, kind: a.kind,
          })),
        })),
      };
    },
  }),
  pruneOldMessages: defineAction({
    description: "归档清理：删除指定天数之前的旧消息（每个单聊/房间最近 50 条无论多旧都保留），附件文件一并删除，返回删除条数。",
    request: z.object({ ...sessionField, days: z.number().int().min(7).max(3650).default(90) }),
    response: z.object({ ok: z.boolean(), error: z.string(), deleted: z.number() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return { ok: false, error: OWNER_ONLY_ERROR, deleted: 0 };
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const cutoff = Date.now() - args.days * 24 * 60 * 60 * 1000;
      // 每个会话/房间最近 50 条是保留集，其余且早于截止时间的才删。
      // JS 分组而非窗口函数原始 SQL：SQLite/Postgres 两套部署同逻辑。
      const allRows = await db.select({
        id: schema.messages.id, attachments: schema.messages.attachments,
        conversationId: schema.messages.conversationId, roomId: schema.messages.roomId,
        createdAt: schema.messages.createdAt,
      }).from(schema.messages)
        .where(eq(schema.messages.ownerKey, idn.scope))
        .orderBy(desc(schema.messages.id));
      const keepPerGroup = new Map<string, number>();
      const candidates: { id: number; attachments: string }[] = [];
      for (const row of allRows) {
        const group = row.conversationId !== null ? `c:${row.conversationId}`
          : row.roomId !== null ? `r:${row.roomId}` : "none";
        const seen = (keepPerGroup.get(group) ?? 0) + 1;
        keepPerGroup.set(group, seen);
        if (seen > 50 && row.createdAt.getTime() < cutoff) candidates.push(row);
      }
      if (candidates.length === 0) return { ok: true, error: "", deleted: 0 };
      const ids = candidates.map((c) => c.id);
      for (let i = 0; i < ids.length; i += 200) {
        await db.delete(schema.messages).where(inArray(schema.messages.id, ids.slice(i, i + 200)));
      }
      await deleteBlobs(ctx, attachmentBlobKeys(candidates));
      ctx.invalidateQueries();
      return { ok: true, error: "", deleted: ids.length };
    },
  }),
  sendMessage: defineAction({
    description: "发送消息（主人或协作者，协作者消息署名协作者本人）（可带图片/文本附件）：单聊由该 bot 回复，房间里 @ 谁谁回复（只限房内成员）、@所有bot 时房内已配置 bot 按房间成员顺序依次回复（未配置跳过并系统提示）、没 @ 时由所选 bot 回复；可指定模型与思考强度，服务端真实调用聊天 AI。",
    request: z.object({ ...sessionField,
      content: z.string().trim().max(4000, "消息太长（最多 4000 字）").default(""),
      conversationId: z.number().int().nullable().default(null),
      roomId: z.number().int().nullable().default(null),
      targetMemberId: z.number().int().nullable().default(null),
      modelOverride: z.string().trim().max(200, "模型名太长").default(""),
      reasoningEffort: z.enum(["off", "low", "medium", "high"]).default("off"),
      attachments: z.array(z.object({
        name: z.string().trim().min(1).max(200),
        mime: z.string().trim().max(100).default(""),
        size: z.number().int().min(0).max(20_000_000).default(0),
        kind: z.enum(["image", "text"]),
        imageBase64: z.string().max(9_000_000, "图片太大，换一张小一点的").default(""),
        // 480px 缩略图（客户端生成），消息列表先显示它，省流量也快
        thumbBase64: z.string().max(600_000).default(""),
        text: z.string().max(30_000, "文本文件太大").default(""),
      })).max(4, "一次最多带 4 个附件").default([]),
    }), response: sendMessageResponse,
    async handler(ctx, args): Promise<z.infer<typeof sendMessageResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (idn.kind === "guest") throw new Error(LOGIN_REQUIRED_ERROR);
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const rawMemberRows = await db.select().from(schema.members)
        .where(eq(schema.members.ownerKey, idn.scope))
        .orderBy(asc(schema.members.sortOrder), asc(schema.members.id));
      const memberRows = await resolveMembers(ctx, idn.scope, rawMemberRows);
      const owner = memberRows.find((m) => m.kind === "owner");
      let conv: typeof schema.conversations.$inferSelect | undefined;
      if (args.conversationId) {
        [conv] = await db.select().from(schema.conversations).where(and(eq(schema.conversations.id, args.conversationId), eq(schema.conversations.ownerKey, idn.scope)));
        if (!conv || !canReadConversation(idn, conv)) throw new Error("会话不存在");
      }
      // 房间：没传 roomId 时落到首个房间（旧客户端兼容）；传了就必须存在
      let room: RoomRow | undefined;
      if (!conv) {
        const roomRows = await loadRooms(ctx, idn);
        room = args.roomId ? roomRows.find((r) => r.id === args.roomId) : roomRows[0];
        if (!room) throw new Error("房间不存在");
      }
      const roomMemberIds = room ? parseMemberIds(room.memberIds) : [];
      if (!args.content && args.attachments.length === 0) throw new Error("先写点内容或添加附件再发送");
      // 附件落存：图片字节进 blob（消息里只存 key），文本内容随消息存供上下文引用
      const stored: StoredAttachment[] = [];
      for (const a of args.attachments as IncomingAttachment[]) {
        if (a.kind === "image") {
          if (!a.imageBase64) throw new Error(`图片「${a.name}」读取失败，重新添加试试`);
          if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(a.mime)) {
            throw new Error(`图片「${a.name}」格式不支持，换 jpg/png/webp 试试`);
          }
          const decode = (b64: string) => decodeBase64(b64, `图片「${a.name}」`);
          const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
          const key = `attachment/${stamp}`;
          await ctx.blobs.put(key, decode(a.imageBase64), { contentType: a.mime });
          let thumbBlobKey: string | undefined;
          if (a.thumbBase64) {
            thumbBlobKey = `attachment/${stamp}-thumb`;
            await ctx.blobs.put(thumbBlobKey, decode(a.thumbBase64), { contentType: "image/jpeg" })
              .catch(() => { thumbBlobKey = undefined; });
          }
          stored.push({ name: a.name, mime: a.mime, size: a.size, kind: "image", blobKey: key, thumbBlobKey });
        } else {
          // 文本附件只存上下文真正会用到的前 12000 字，不在库里囤全文
          stored.push({ name: a.name, mime: a.mime, size: a.size, kind: "text", text: a.text.slice(0, 12000) });
        }
      }
      const images = (args.attachments as IncomingAttachment[])
        .filter((a) => a.kind === "image" && a.imageBase64)
        .map((a) => ({ mime: a.mime, imageBase64: a.imageBase64 }));
      const ownerCaller = idn.canConfig;
      // 全功能协作者与主人同权，但发言署名仍是本人，不冒充主人
      const isCollaborator = idn.kind === "muse-collaborator";
      const speakerName = isCollaborator ? (idn.name ?? "协作者") : await loadUserName(ctx, idn);
      const respondOpts = (botId: number) => ({
        // 模型覆盖只作用于所选 bot（单聊即该 bot），@ 到的其他成员用各自配置
        modelOverride: !conv && args.targetMemberId && botId !== args.targetMemberId ? "" : args.modelOverride,
        effort: args.reasoningEffort, images, roomId: room?.id ?? null,
        speakerName, allowLocal: ownerCaller,
      });
      const [userMsg] = await db.insert(schema.messages).values({
        ownerKey: idn.scope,
        // 协作者消息如实署名协作者，不挂主人 member id、不冒充主人
        senderId: isCollaborator ? null : owner?.id ?? null, senderName: speakerName, kind: "user",
        content: args.content, attachments: JSON.stringify(stored),
        conversationId: args.conversationId, roomId: room?.id ?? null,
      }).returning();
      if (!userMsg) throw new Error("消息发送失败，请重试");
      ctx.invalidateQueries();

      const pendingLocal: PendingLocalReply[] = [];
      if (conv) {
        const bot = memberRows.find((m) => m.id === conv.memberId);
        const history = await recentHistory(ctx, eq(schema.messages.conversationId, conv.id));
        if (bot) {
          const pending = await botRespond(ctx, idn, bot, history, conv.id, respondOpts(bot.id));
          if (pending) pendingLocal.push(pending);
        }
        await db.update(schema.conversations).set({
          updatedAt: new Date(),
          title: conv.title || (args.content || stored[0]?.name || "").slice(0, 24),
        }).where(eq(schema.conversations.id, conv.id));
        ctx.invalidateQueries(); return { ok: true, pendingLocal };
      }

      // 房间：@ 到的房内成员依次回复（名字长的优先匹配，避免前缀误伤）；没 @ 时所选房内 bot 回复。
      // 未配置好的 bot 不能在房间里回复：@ 他（或他是默认回复 bot）时系统提示先去配置，不假装回复。
      const isBotRow = (m: MemberRow) => m.kind !== "owner" || m.agentType === "chat";
      const inRoom = memberRows.filter((m) => isBotRow(m) && roomMemberIds.includes(m.id));
      // 同一位置名字长的优先：@DeepSeekPro 只触发 DeepSeekPro，不连带 DeepSeek
      const pickMentioned = (pool: MemberRow[]) => {
        const matches: { m: MemberRow; start: number; end: number }[] = [];
        for (const m of pool) {
          const needle = `@${m.name}`;
          let idx = args.content.indexOf(needle);
          while (idx >= 0) {
            matches.push({ m, start: idx, end: idx + needle.length });
            idx = args.content.indexOf(needle, idx + 1);
          }
        }
        matches.sort((a, b) => a.start - b.start || b.end - a.end);
        const picked: MemberRow[] = [];
        let coveredUntil = -1;
        for (const hit of matches) {
          if (hit.start < coveredUntil) continue;
          coveredUntil = hit.end;
          if (!picked.some((x) => x.id === hit.m.id)) picked.push(hit.m);
          if (picked.length >= 4) break;
        }
        return picked;
      };
      const mentioned = pickMentioned(inRoom);
      // @所有bot：房内全部 bot（按房间成员顺序），已配置的依次回复、未配置跳过并提示；
      // 与单独 @ 某位同时出现时以 @所有bot 为准（反正全员都回）
      const mentionAll = args.content.includes("@所有bot");
      const roomOrdered = roomMemberIds
        .map((id) => inRoom.find((m) => m.id === id))
        .filter((m): m is MemberRow => !!m);
      // @ 了不在房间里的 bot：说明原因（未配置不能加入 / 已配置但没进房），不让默认 bot 冒充回复
      const mentionedOutside = !mentionAll && mentioned.length === 0
        ? pickMentioned(memberRows.filter((m) => isBotRow(m) && !roomMemberIds.includes(m.id)))
        : [];
      const history = room
        ? await recentHistory(ctx, eq(schema.messages.roomId, room.id))
        : [];
      if (room) {
        await db.update(schema.rooms).set({ updatedAt: new Date() }).where(eq(schema.rooms.id, room.id));
      }
      const systemNote = async (content: string) => {
        await db.insert(schema.messages).values({
          ownerKey: idn.scope, senderName: "系统", kind: "system", roomId: room?.id ?? null, content,
        });
      };
      const unconfiguredNote = (bot: MemberRow) => ownerCaller
        ? `@${bot.name} 还没配置好（${missingText(bot)}），暂时不能在房间里回复。点左侧他的编辑先去配置，配好后再 @ 他。`
        : `@${bot.name} 还没配置好，暂时不能在房间里回复。等主人配好后再 @ 他。`;
      if (mentionAll) {
        // 依次回复：逐个 await，前一位落消息后下一位才开始，顺序与房间成员顺序一致；
        // 未配置的跳过，最后一条系统提示汇总跳过了谁，不逐个刷屏
        const skipped: string[] = [];
        for (const bot of roomOrdered) {
          if (botConfigured(bot)) {
            const pending = await botRespond(ctx, idn, bot, history, null, respondOpts(bot.id));
            if (pending) pendingLocal.push(pending);
          } else skipped.push(bot.name);
        }
        if (roomOrdered.length === 0) {
          await systemNote(idn.canUse
            ? "这个房间还没有 bot。点房间行右侧的编辑，把配置好的 bot 加进来再 @所有bot。"
            : "这个房间还没有 bot。等主人把配置好的 bot 加进来再 @所有bot。");
        } else if (skipped.length > 0) {
          await systemNote(skipped.length === roomOrdered.length
            ? `房内 bot 都还没配置好（${skipped.join("、")}），@所有bot 暂时没人能回复。配好后再 @。`
            : `未配置的 bot 已跳过：${skipped.join("、")}。配好后 @所有bot 会一起回复。`);
        }
      } else if (mentioned.length > 0) {
        for (const bot of mentioned) {
          if (botConfigured(bot)) {
            const pending = await botRespond(ctx, idn, bot, history, null, respondOpts(bot.id));
            if (pending) pendingLocal.push(pending);
          }
          else await systemNote(unconfiguredNote(bot));
        }
      } else if (mentionedOutside.length > 0) {
        for (const bot of mentionedOutside) {
          await systemNote(botConfigured(bot)
            ? idn.canUse
              ? `@${bot.name} 不在这个房间里。点房间行右侧的编辑，把他加进来再 @ 他。`
              : `@${bot.name} 不在这个房间里。等主人把他加进来再 @ 他。`
            : ownerCaller
              ? `@${bot.name} 还没配置好（${missingText(bot)}），不能加入房间。点左侧他的编辑先去配置，配好后再把他加进来。`
              : `@${bot.name} 还没配置好，不能加入房间。等主人配好后再 @ 他。`);
        }
      } else if (inRoom.length === 0) {
        await systemNote(ownerCaller
          ? "这个房间还没有 bot。点房间行右侧的编辑，把配置好的 bot 加进来再 @ 他；没配置好的先点左侧他的编辑去配置。"
          : idn.canUse
            ? "这个房间还没有 bot。点房间行右侧的编辑，把配置好的 bot 加进来再 @ 他。"
            : "这个房间还没有 bot。等主人把配置好的 bot 加进来再 @ 他。");
      } else {
        // 默认回复优先已配置的：所选 bot 未配置时换房内已配置的，没人已配置才提示所选 bot 差什么
        const selected = inRoom.find((m) => m.id === args.targetMemberId);
        const target = (selected && botConfigured(selected) ? selected : undefined)
          ?? inRoom.find((m) => botConfigured(m))
          ?? selected
          ?? inRoom[0];
        if (target && botConfigured(target)) {
          const pending = await botRespond(ctx, idn, target, history, null, respondOpts(target.id));
          if (pending) pendingLocal.push(pending);
        } else if (target) {
          await systemNote(unconfiguredNote(target));
        }
      }
      ctx.invalidateQueries(); return { ok: true, pendingLocal };
    },
  }),
  postLocalReply: defineAction({
    description: "浏览器直连本机 Ollama 拿到回复后写回消息流：只接受已配置为本地 Ollama（localhost）的 bot，且会话/房间与该 bot 对应。",
    request: z.object({ ...sessionField,
      memberId: z.number().int(),
      conversationId: z.number().int().nullable().default(null),
      roomId: z.number().int().nullable().default(null),
      content: z.string().trim().min(1).max(8000),
      promptTokens: z.number().int().min(0).max(10_000_000).default(0),
      completionTokens: z.number().int().min(0).max(10_000_000).default(0),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [member] = await db.select().from(schema.members).where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope)));
      if (!member) throw new Error("成员不存在");
      const base = parseBase(member.endpoint);
      if (member.agentType !== "chat" || member.accessType !== "local" || "error" in base || !base.loopback) {
        throw new Error("只有本地 Ollama（localhost）的 bot 能走浏览器直连写回");
      }
      if (args.conversationId) {
        const [conv] = await db.select().from(schema.conversations)
          .where(and(eq(schema.conversations.id, args.conversationId), eq(schema.conversations.ownerKey, idn.scope)));
        if (!conv || conv.memberId !== member.id) throw new Error("会话与该 bot 不对应");
      } else if (args.roomId) {
        const roomRows = await loadRooms(ctx, idn);
        const room = roomRows.find((r) => r.id === args.roomId);
        if (!room || !parseMemberIds(room.memberIds).includes(member.id)) {
          throw new Error("房间不存在或该 bot 不在房间里");
        }
      } else {
        throw new Error("缺少会话或房间");
      }
      await db.insert(schema.messages).values({
        ownerKey: idn.scope,
        senderId: member.id, senderName: member.name, kind: "member", content: args.content,
        conversationId: args.conversationId, roomId: args.conversationId ? null : args.roomId,
      });
      const total = args.promptTokens + args.completionTokens;
      if (total > 0) {
        await db.insert(schema.memberUsage).values({
          memberId: member.id, promptTokens: args.promptTokens,
          completionTokens: args.completionTokens, totalTokens: total, calls: 1, updatedAt: new Date(),
        }).onConflictDoUpdate({
          target: schema.memberUsage.memberId,
          set: {
            promptTokens: sql`${schema.memberUsage.promptTokens} + ${args.promptTokens}`,
            completionTokens: sql`${schema.memberUsage.completionTokens} + ${args.completionTokens}`,
            totalTokens: sql`${schema.memberUsage.totalTokens} + ${total}`,
            calls: sql`${schema.memberUsage.calls} + 1`,
            updatedAt: new Date(),
          },
        }).catch(() => undefined);
        clearUsageCache(member.id);
      }
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  testConnection: defineAction({
    description: "测试聊天 AI 连接：用填好的 baseURL + 模型 + Key（留空则用已保存的；keyProvider 非空则用 Key 池里该服务商的 Key，只发往官方地址）发一条极短消息验证通不通，返回人话结果，不保存配置。",
    request: z.object({ ...sessionField,
      memberId: z.number().int().nullable().default(null),
      endpoint: z.string().trim().max(500, "baseURL 太长").default(""),
      model: z.string().trim().max(200, "模型名太长").default(""),
      apiKey: z.string().trim().max(500, "API Key 太长，检查是不是粘多了").default(""),
      keyProvider: z.string().trim().max(32).default(""),
      accessType: z.enum(["vendor", "local", "manual"]).default("vendor"),
    }),
    response: z.object({ ok: z.boolean(), message: z.string(), latencyMs: z.number().nullable() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return { ok: false, message: OWNER_ONLY_ERROR, latencyMs: null };
      await prepareWorkspace(ctx, idn);
      let apiKey = args.apiKey;
      // 已保存的 bot 行 + 本次测试是否测的就是已保存配置（同源）：是才同步余额状态
      let savedRow: MemberRow | undefined;
      let sameOrigin = false;
      if (args.memberId) {
        const db = ctx.db<typeof schema>();
        [savedRow] = await db.select().from(schema.members).where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope)));
        try {
          sameOrigin = !!savedRow?.endpoint
            && new URL(args.endpoint).origin === new URL(savedRow.endpoint).origin;
        } catch { sameOrigin = false; }
      }
      if (!apiKey && args.keyProvider) {
        // 用 Key 池：只发往该服务商官方地址，池里没填就如实提示
        const provider = providerById(args.keyProvider);
        if (!provider) return { ok: false, message: "服务商不对，重新选预设再测试", latencyMs: null };
        if (!poolKeyAllowedFor(args.keyProvider, args.endpoint)) {
          return { ok: false, message: `Key 池里 ${provider.name} 的 Key 只发往官方地址；baseURL 改回官方，或改用单独填写 Key`, latencyMs: null };
        }
        apiKey = (await loadPoolKeys(ctx, idn.scope)).get(args.keyProvider)?.key ?? "";
        if (!apiKey) return { ok: false, message: `Key 池里还没填 ${provider.name} 的 Key，先在设置里填一次`, latencyMs: null };
      } else if (!apiKey && args.memberId && !savedRow?.keyProvider) {
        const row = savedRow;
        // 已存 Key 只发往它保存时对应的 endpoint（同源）；换了地址必须重新填 Key，
        // 避免把已存 Key 发到任意第三方服务器。
        if (row?.apiKey && !sameOrigin) {
          return { ok: false, message: "baseURL 与已保存的不一致，已存 API Key 不会发往新地址；请重新填 Key 再测试", latencyMs: null };
        }
        apiKey = sameOrigin ? row?.apiKey ?? "" : "";
      }
      if (!args.endpoint) return { ok: false, message: "先填 baseURL（选预设会自动填）", latencyMs: null };
      if (!args.model) return { ok: false, message: "先填模型名（选预设会自动填）", latencyMs: null };
      if (!apiKey && args.accessType !== "local") return { ok: false, message: "先填 API Key 再测试", latencyMs: null };
      const started = Date.now();
      const result = await callChatAI(
        { endpoint: args.endpoint, model: args.model, apiKey, accessType: args.accessType },
        [{ role: "user", content: "只回复两个字：收到" }],
        25000,
      );
      const latencyMs = Date.now() - started;
      // 测的是已保存配置：余额不足记下、测通清除，左栏/底栏标灰与实际一致
      if (savedRow && sameOrigin) {
        if (result.ok && savedRow.quotaState === "insufficient") await setQuotaStateForBot(ctx, savedRow, false);
        else if (!result.ok && result.insufficient) await setQuotaStateForBot(ctx, savedRow, true);
      }
      return result.ok
        ? { ok: true, message: `通了，模型「${args.model}」回复：${result.text.slice(0, 60)}`, latencyMs }
        : { ok: false, message: result.error, latencyMs };
    },
  }),
  listModels: defineAction({
    description: "向厂商官网实时拉取模型列表：服务端 GET {baseURL}/models，模型名绝不手写。传 memberId 用已保存配置（聊天输入栏下拉，用池 Key 的 bot 服务端自动取池 Key）；编辑 bot 时传表单里的 endpoint + apiKey，或 keyProvider 用 Key 池该服务商的 Key（只发往官方地址）。30 分钟缓存，拉不到返回人话原因。",
    request: z.object({ ...sessionField,
      memberId: z.number().int().nullable().default(null),
      endpoint: z.string().trim().max(500, "baseURL 太长").default(""),
      apiKey: z.string().trim().max(500, "API Key 太长，检查是不是粘多了").default(""),
      keyProvider: z.string().trim().max(32).default(""),
      accessType: z.enum(["vendor", "local", "manual"]).default("vendor"),
    }),
    response: z.object({ ok: z.boolean(), models: z.array(z.string()), message: z.string() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      // 只读身份只能按已保存配置拉聊天下拉的模型列表，不能带任意 endpoint/Key/池服务商让服务端代发请求
      if (!idn.canConfig && (args.endpoint || args.apiKey || args.keyProvider || !args.memberId)) {
        return { ok: false, models: [], message: "只读身份不能用自定义 baseURL 拉模型列表" };
      }
      const member = args.memberId
        ? (await db.select().from(schema.members).where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope))))[0]
        : undefined;
      if (args.memberId && !member) return { ok: false, models: [], message: "成员不存在" };
      if (!args.endpoint && member && member.agentType !== "chat") {
        return { ok: false, models: [], message: member.agentType === "work" ? "工作 agent 没有模型列表，模型由 CLI 自己决定" : "手动成员没有模型列表" };
      }
      // 本地 Ollama 模型列表在主人电脑上：只读身份只看到当前已选模型，不代连
      if (!idn.canConfig && member?.accessType === "local") {
        return { ok: true, models: member.model ? [member.model] : [], message: "" };
      }
      const endpoint = args.endpoint || member?.endpoint || "";
      const accessType = args.endpoint ? args.accessType : member?.accessType ?? args.accessType;
      if (!endpoint.trim()) return { ok: false, models: [], message: "先填 baseURL，再拉取模型" };
      let apiKey = args.apiKey;
      if (!apiKey && args.keyProvider) {
        const provider = providerById(args.keyProvider);
        if (!provider) return { ok: false, models: [], message: "服务商不对，重新选预设再拉取" };
        if (!poolKeyAllowedFor(args.keyProvider, endpoint)) {
          return { ok: false, models: [], message: `Key 池里 ${provider.name} 的 Key 只发往官方地址；baseURL 改回官方，或改用单独填写 Key` };
        }
        apiKey = (await loadPoolKeys(ctx, idn.scope)).get(args.keyProvider)?.key ?? "";
        if (!apiKey) return { ok: false, models: [], message: `Key 池里还没填 ${provider.name} 的 Key，先在设置里填一次` };
      }
      // 已保存配置（输入栏下拉/编辑已配置 bot）：用池的 bot 服务端注入池 Key；
      // 编辑表单明确改成单独填写（带 endpoint、无 keyProvider）时不借旧池 Key
      const resolvedMember = member ? await resolveMember(ctx, idn.scope, member) : undefined;
      if (!apiKey && resolvedMember?.apiKey
        && !(args.endpoint && member?.keyProvider && !args.keyProvider)) {
        const member = resolvedMember;
        // 已存 Key 只发往它保存时对应的 endpoint（同源），与 testConnection 同一保护
        let sameOrigin = false;
        try {
          sameOrigin = !!member.endpoint
            && new URL(endpoint).origin === new URL(member.endpoint).origin;
        } catch { sameOrigin = false; }
        if (!sameOrigin) {
          return { ok: false, models: [], message: "baseURL 与已保存的不一致，已存 API Key 不会发往新地址；请重新填 Key 再拉取" };
        }
        apiKey = member.apiKey;
      }
      if (!apiKey && accessType !== "local") {
        return { ok: false, models: [], message: "先填 API Key，再拉取模型" };
      }
      // 缓存键：已保存配置按 bot；表单未保存的按 Key 指纹隔离，不同 Key 不串列表
      const fingerprint = apiKey
        ? [...apiKey].reduce((h, ch) => ((h * 31 + ch.charCodeAt(0)) >>> 0), 7).toString(36)
        : "nokey";
      const cacheId = member && !args.apiKey ? String(member.id) : `form-${fingerprint}`;
      const result = await fetchModels({ cacheId, endpoint, apiKey });
      return result.ok
        ? { ok: true, models: result.models, message: "" }
        : { ok: false, models: [], message: result.error };
    },
  }),
  getKeyPool: defineAction({
    description: "读取 Key 池状态：每个服务商是否已填 Key、几个 bot 在用、更新时间。只回状态，Key 明文永不下发。主人与 use 协作者共用同一池，注册用户按账号隔离，只读身份无权查看（allowed:false）。",
    request: z.object({ ...sessionField }),
    response: z.object({
      allowed: z.boolean(),
      items: z.array(z.object({
        providerId: z.string(), hasKey: z.boolean(), usable: z.boolean(),
        botCount: z.number(), updatedAt: z.string().nullable(),
      })),
    }),
    async handler(ctx, args): Promise<{ allowed: boolean; items: { providerId: string; hasKey: boolean; usable: boolean; botCount: number; updatedAt: string | null }[] }> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return { allowed: false, items: [] };
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [poolRows, memberRows] = await Promise.all([
        db.select().from(schema.providerKeys).where(eq(schema.providerKeys.ownerKey, idn.scope)),
        db.select({ keyProvider: schema.members.keyProvider }).from(schema.members)
          .where(eq(schema.members.ownerKey, idn.scope)),
      ]);
      const items = await Promise.all(PROVIDERS.map(async (provider) => {
        const row = poolRows.find((r) => r.providerId === provider.id);
        return {
          providerId: provider.id,
          hasKey: !!row,
          // 密文解不开（主密钥变了）如实标不可用，界面提示重填，不假装已填好
          usable: row ? (await decryptPoolKey(ctx, row.keyCipher)).length > 0 : false,
          botCount: memberRows.filter((m) => m.keyProvider === provider.id).length,
          updatedAt: row ? row.updatedAt.toISOString() : null,
        };
      }));
      return { allowed: true, items };
    },
  }),
  saveProviderKey: defineAction({
    description: "把某服务商的 API Key 存入 Key 池（AES-GCM 加密存服务端、永不回显）：之后建该服务商 bot（或聚合服务 OpenRouter/硅基流动的多模型 bot）自动带出，不用每个 bot 单独填。主人与 use 协作者共用同一池，注册用户按账号隔离。",
    request: z.object({ ...sessionField,
      providerId: z.string().trim().min(1).max(32),
      apiKey: z.string().trim().min(1, "先填 API Key").max(500, "API Key 太长，检查是不是粘多了"),
    }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      const provider = providerById(args.providerId);
      if (!provider) return { ok: false, error: "服务商不对" };
      const db = ctx.db<typeof schema>();
      const now = new Date();
      const keyCipher = await encryptPoolKey(ctx, args.apiKey);
      await db.insert(schema.providerKeys).values({
        ownerKey: idn.scope, providerId: provider.id, endpoint: provider.endpoint,
        keyCipher, createdAt: now, updatedAt: now,
      }).onConflictDoUpdate({
        target: [schema.providerKeys.ownerKey, schema.providerKeys.providerId],
        set: { endpoint: provider.endpoint, keyCipher, updatedAt: now },
      });
      await invalidatePoolMembers(ctx, idn.scope, provider.id);
      ctx.invalidateQueries();
      return okTrue();
    },
  }),
  deleteProviderKey: defineAction({
    description: "删除 Key 池里某服务商的 Key：用它的 bot 随即变为未配置（差 API Key），重新填入池后自动恢复。主人与 use 协作者共用同一池，注册用户按账号隔离。",
    request: z.object({ ...sessionField, providerId: z.string().trim().min(1).max(32) }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      if (!providerById(args.providerId)) return { ok: false, error: "服务商不对" };
      const db = ctx.db<typeof schema>();
      await db.delete(schema.providerKeys).where(and(
        eq(schema.providerKeys.ownerKey, idn.scope),
        eq(schema.providerKeys.providerId, args.providerId)));
      await invalidatePoolMembers(ctx, idn.scope, args.providerId);
      ctx.invalidateQueries();
      return okTrue();
    },
  }),
  saveMember: defineAction({
    description: "新增或修改成员及接入配置：聊天 AI（厂商 API/本地 Ollama）或工作 agent（CLI 命令/工作目录/机器）。API Key 只存服务端、不回显；keyProvider 非空时改用 Key 池里该服务商的 Key（bot 不复制一份，池里换 Key 全员生效），本地 Ollama 无 Key 不受影响。",
    request: z.object({ ...sessionField,
      id: z.number().int().nullable().default(null),
      name: z.string().trim().min(1, "成员名称不能为空").max(50, "名称太长（最多 50 字）"),
      role: z.string().trim().max(50, "角色太长（最多 50 字）").default(""),
      description: z.string().trim().max(200, "说明太长（最多 200 字）").default(""),
      agentType: z.enum(["chat", "work", "manual"]),
      accessType: z.enum(["vendor", "local", "manual"]),
      connectionStatus: z.enum(["connected", "pending", "manual"]),
      endpoint: z.string().trim().max(500, "baseURL 太长").default(""),
      model: z.string().trim().max(200, "模型名太长").default(""),
      apiKey: z.string().trim().max(500, "API Key 太长，检查是不是粘多了").default(""),
      clearApiKey: z.boolean().default(false),
      // Key 来源服务商 id：'' = 单独填写 apiKey；非空 = 用 Key 池（见 getKeyPool）
      keyProvider: z.string().trim().max(32).default(""),
      command: z.string().trim().max(500, "启动命令太长").default(""),
      workdir: z.string().trim().max(500, "工作目录太长").default(""),
      machine: z.enum(["local", "server", ""]).default(""),
      accessNote: z.string().trim().max(1000, "接入说明太长（最多 1000 字）").default(""),
      personaPreset: z.string().trim().max(32).default(""),
      speakingStyle: z.string().trim().max(32).default(""),
      personaCustom: z.string().trim().max(500, "性格自定义太长（最多 500 字）").default(""),
      workDuties: z.string().trim().max(500, "工作职责太长（最多 500 字）").default(""),
      workStyle: z.string().trim().max(32).default(""),
      workCustom: z.string().trim().max(500, "工作补充太长（最多 500 字）").default(""),
      usagePercent: z.number().int().min(0).max(100).nullable().default(null),
      // 头像标识：emoji 本体、品牌图标 key「brand:<预设id>」，或聊天 bot 的 AI 虚拟形象「persona:<id>」
      avatarEmoji: z.string().trim().max(64, "头像标识太长").default(""),
      avatarColor: z.string().trim().max(32, "头像底色不对").default(""),
      avatarImageBase64: z.string().max(600000, "头像图片太大，换一张小一点的").default(""),
      avatarImageMime: z.enum(["image/jpeg", "image/png", "image/webp"]).default("image/jpeg"),
      clearAvatarImage: z.boolean().default(false),
    }),
    response: z.object({ id: z.number(), ok: z.boolean(), error: z.string() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return { id: -1, ok: false, error: OWNER_ONLY_ERROR };
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const existingRow = args.id
        ? (await db.select().from(schema.members).where(and(eq(schema.members.id, args.id), eq(schema.members.ownerKey, idn.scope))))[0]
        : undefined;
      if (args.id && !existingRow) throw new Error("成员不存在");
      // 换了 baseURL 源且没填新 Key：旧 Key 不带去新地址，直接清掉（与 testConnection 同源保护一致）
      let originChanged = false;
      if (existingRow?.endpoint && args.endpoint) {
        try { originChanged = new URL(existingRow.endpoint).origin !== new URL(args.endpoint).origin; }
        catch { originChanged = existingRow.endpoint !== args.endpoint; }
      }
      // Key 来源：只有厂商聊天 AI 能用池；本地 Ollama/工作 agent/手动一律不用池
      const keyProvider = args.agentType === "chat" && args.accessType === "vendor"
        ? args.keyProvider.trim() : "";
      if (keyProvider && !providerById(keyProvider)) {
        throw new Error("服务商不对，重新选预设再保存");
      }
      if (keyProvider && args.endpoint && !poolKeyAllowedFor(keyProvider, args.endpoint)) {
        throw new Error(`Key 池里 ${providerById(keyProvider)?.name ?? ""} 的 Key 只用于官方地址；baseURL 改回官方，或改用单独填写 Key`);
      }
      const poolHasKey = keyProvider
        ? (await loadPoolKeys(ctx, idn.scope)).has(keyProvider) : false;
      const dropKey = args.clearApiKey || (originChanged && !args.apiKey);
      const effectiveKey = keyProvider
        ? (poolHasKey ? "pool" : "")
        : dropKey ? "" : args.apiKey || (existingRow?.keyProvider ? "" : existingRow?.apiKey || "");
      const configured = chatConfigured({
        agentType: args.agentType, accessType: args.accessType,
        endpoint: args.endpoint, model: args.model, apiKey: effectiveKey,
      });
      const derivedStatus = args.agentType === "chat"
        ? (configured ? "connected" as const : "pending" as const)
        : args.agentType === "manual" ? "manual" as const : "pending" as const;
      const values = {
        name: args.name, role: args.role, description: args.description,
        agentType: args.agentType, accessType: args.accessType,
        connectionStatus: derivedStatus,
        presence: configured ? "online" as const : "standby" as const,
        endpoint: args.endpoint, model: args.model, keyProvider,
        command: args.command, workdir: args.workdir, machine: args.machine,
        accessNote: args.accessNote, usagePercent: args.usagePercent,
        personaPreset: args.personaPreset, speakingStyle: args.speakingStyle,
        personaCustom: args.personaCustom,
        workDuties: args.workDuties, workStyle: args.workStyle, workCustom: args.workCustom,
        avatarEmoji: args.avatarEmoji, avatarColor: args.avatarColor,
      };
      if (args.id) {
        // 用池时清掉单独存的 Key（只认池里那一份）；切回单独填写则按表单 Key 走
        const keyPatch = keyProvider ? { apiKey: "" }
          : dropKey ? { apiKey: "" } : args.apiKey ? { apiKey: args.apiKey } : {};
        // 换了 Key/地址/Key 来源：旧的余额不足标记作废，新配置重新判定
        const quotaPatch = (dropKey || args.apiKey || originChanged
          || keyProvider !== (existingRow?.keyProvider ?? ""))
          ? { quotaState: "", quotaStateAt: null } : {};
        const avatarPatch = args.clearAvatarImage ? { avatarBlobKey: "" }
          : args.avatarImageBase64 ? { avatarBlobKey: await storeAvatar(ctx, args.id, args.avatarImageBase64, args.avatarImageMime) } : {};
        await db.update(schema.members).set({ ...values, ...keyPatch, ...quotaPatch, ...avatarPatch }).where(and(eq(schema.members.id, args.id), eq(schema.members.ownerKey, idn.scope)));
        // 换了头像/清了头像：旧头像文件删掉不留孤儿；配置变了模型列表缓存失效
        if (existingRow?.avatarBlobKey && "avatarBlobKey" in avatarPatch) {
          await deleteBlobs(ctx, [existingRow.avatarBlobKey]);
        }
        for (const k of [...modelsCache.keys()]) if (k.startsWith(`${args.id}|`)) modelsCache.delete(k);
        clearUsageCache(args.id);
        ctx.invalidateQueries(); return { id: args.id, ok: true, error: "" };
      }
      const [top] = await db.select({ sortOrder: schema.members.sortOrder })
        .from(schema.members).where(eq(schema.members.ownerKey, idn.scope))
        .orderBy(desc(schema.members.sortOrder)).limit(1);
      const sortOrder = (top?.sortOrder ?? 0) + 1;
      const [row] = await db.insert(schema.members)
        .values({ ...values, ownerKey: idn.scope, apiKey: keyProvider ? "" : args.apiKey, kind: "member", sortOrder }).returning();
      if (!row) throw new Error("成员创建失败，请重试");
      if (args.avatarImageBase64) {
        const key = await storeAvatar(ctx, row.id, args.avatarImageBase64, args.avatarImageMime);
        await db.update(schema.members).set({ avatarBlobKey: key }).where(eq(schema.members.id, row.id));
      }
      // 接入/加入 bot 不再往群聊发系统消息（没什么用）；历史这类消息客户端也隐藏
      ctx.invalidateQueries(); return { id: row.id, ok: true, error: "" };
    },
  }),
  deleteMember: defineAction({
    description: "删除一个 bot（含已配置的）：连同其单聊会话与消息一并删，并从所有房间移出。",
    request: z.object({ ...sessionField, id: z.number().int() }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [member] = await db.select().from(schema.members).where(and(eq(schema.members.id, args.id), eq(schema.members.ownerKey, idn.scope)));
      if (!member) throw new Error("成员不存在");
      if (member.kind === "owner" && member.agentType !== "chat") {
        throw new Error("主人不能删除");
      }
      const convs = await db.select({ id: schema.conversations.id })
        .from(schema.conversations).where(eq(schema.conversations.memberId, args.id));
      const blobKeys: string[] = member.avatarBlobKey ? [member.avatarBlobKey] : [];
      for (const conv of convs) {
        const attRows = await db.select({ attachments: schema.messages.attachments })
          .from(schema.messages)
          .where(and(eq(schema.messages.conversationId, conv.id), ne(schema.messages.attachments, "[]")));
        blobKeys.push(...attachmentBlobKeys(attRows));
        await db.delete(schema.messages).where(eq(schema.messages.conversationId, conv.id));
        await db.delete(schema.conversations).where(eq(schema.conversations.id, conv.id));
      }
      await db.update(schema.tasks).set({ assigneeId: null }).where(eq(schema.tasks.assigneeId, args.id));
      await db.delete(schema.memberUsage).where(eq(schema.memberUsage.memberId, args.id));
      clearUsageCache(args.id);
      for (const k of [...modelsCache.keys()]) if (k.startsWith(`${args.id}|`)) modelsCache.delete(k);
      await db.delete(schema.members).where(and(eq(schema.members.id, args.id), eq(schema.members.ownerKey, idn.scope)));
      await deleteBlobs(ctx, blobKeys);
      // 同步移出所有房间
      const roomRows = await db.select().from(schema.rooms)
        .where(eq(schema.rooms.ownerKey, idn.scope))
        .orderBy(asc(schema.rooms.sortOrder), asc(schema.rooms.id));
      for (const room of roomRows) {
        const ids = parseMemberIds(room.memberIds);
        if (ids.includes(args.id)) {
          await db.update(schema.rooms)
            .set({ memberIds: JSON.stringify(ids.filter((id) => id !== args.id)), updatedAt: new Date() })
            .where(eq(schema.rooms.id, room.id));
        }
      }
      // 移出 bot 同样不再往群聊发系统消息
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  createConversation: defineAction({
    description: "新建与某个 bot 的单聊会话；该 bot 已有空白单聊（无真实消息）时直接复用，不重复新建。",
    request: z.object({ ...sessionField,
      memberId: z.number().int(),
      title: z.string().trim().max(100, "会话名称太长（最多 100 字）").default(""),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (idn.kind === "guest") throw new Error(LOGIN_REQUIRED_ERROR);
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const [bot] = await db.select().from(schema.members).where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope)));
      if (!bot) throw new Error("成员不存在");
      if (bot.kind === "owner" && bot.agentType !== "chat") throw new Error("主人不能单聊，选一个 bot");
      // 多次单击 bot / 落地页发送都不堆积空会话：已有空白单聊就进那个
      // （旧「单聊已开始」系统提示不算真实消息）；带标题时把标题补到它身上。
      // 空白判定走 SQL：该 bot 的会话里没有 user/member 消息的，按最近更新取一个。
      const blankRows = await db.all<{ id: number; title: string }>(sql`
        SELECT c.id AS id, c.title AS title FROM conversations c
        WHERE c.member_id = ${bot.id} AND c.owner_key = ${idn.scope} AND c.created_by = ${idn.key}
          AND NOT EXISTS (
            SELECT 1 FROM messages m
            WHERE m.conversation_id = c.id AND m.kind IN ('user', 'member')
          )
        ORDER BY c.updated_at DESC LIMIT 1`);
      const blank = blankRows[0];
      if (blank) {
        if (args.title && args.title !== blank.title) {
          await db.update(schema.conversations)
            .set({ title: args.title, updatedAt: new Date() })
            .where(eq(schema.conversations.id, blank.id));
          ctx.invalidateQueries();
        }
        return { id: blank.id };
      }
      const [row] = await db.insert(schema.conversations)
        .values({ ownerKey: idn.scope, memberId: bot.id, title: args.title, createdBy: idn.key }).returning();
      if (!row) throw new Error("会话创建失败，请重试");
      ctx.invalidateQueries(); return { id: row.id };
    },
  }),
  renameConversation: defineAction({
    description: "重命名与 bot 的单聊会话（全功能身份可改工作区全部单聊）。",
    request: z.object({ ...sessionField,
      id: z.number().int(),
      title: z.string().trim().min(1, "会话名称不能为空").max(100, "会话名称太长（最多 100 字）"),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return useOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [conv] = await db.select()
        .from(schema.conversations).where(and(eq(schema.conversations.id, args.id), eq(schema.conversations.ownerKey, idn.scope)));
      if (!conv || !canReadConversation(idn, conv)) throw new Error("会话不存在");
      await db.update(schema.conversations).set({ title: args.title, updatedAt: new Date() }).where(and(eq(schema.conversations.id, args.id), eq(schema.conversations.ownerKey, idn.scope)));
      ctx.invalidateQueries(); return okTrue();
    },
  }),

  createRoom: defineAction({
    description: "新建房间（多人群聊，主人或协作者）：起名并选择参与的 bot 成员（未配置好的 bot 不能加入，会被拒绝并说明差什么），房间里 @ 谁谁回复、@所有bot 全员依次回复。",
    request: z.object({ ...sessionField,
      name: z.string().trim().min(1, "房间名称不能为空").max(50, "房间名称太长（最多 50 字）"),
      memberIds: z.array(z.number().int()).max(50).default([]),
    }),
    response: z.object({ id: z.number(), ok: z.boolean(), error: z.string() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return { id: -1, ok: false, error: USE_ONLY_ERROR };
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const { validIds, names } = await validBotIds(ctx, args.memberIds, idn);
      const [roomCount] = await db.select({ n: count() }).from(schema.rooms)
        .where(eq(schema.rooms.ownerKey, idn.scope));
      const [row] = await db.insert(schema.rooms).values({
        ownerKey: idn.scope,
        name: args.name, memberIds: JSON.stringify(validIds), sortOrder: Number(roomCount?.n ?? 0),
      }).returning();
      if (!row) throw new Error("房间创建失败，请重试");
      await db.insert(schema.messages).values({
        ownerKey: idn.scope, senderName: "系统", kind: "system", roomId: row.id,
        content: names.length
          ? `房间「${args.name}」已建好，成员：${names.join("、")}。@ 谁，谁回复。`
          : `房间「${args.name}」已建好，还没有 bot，点房间编辑把配置好的 bot 加进来（未配置的不能加入）。`,
      });
      ctx.invalidateQueries(); return { id: row.id, ok: true, error: "" };
    },
  }),
  updateRoom: defineAction({
    description: "修改房间（主人或协作者）：改名、增删参与的 bot 成员（未配置好的 bot 不能新加入；已在房间里变未配置的可以保留或移出）。带 expectedVersion（打开编辑时的房间名+成员指纹）时期间别人改过会拒绝并提示刷新，不覆盖对方改动。",
    request: z.object({ ...sessionField,
      id: z.number().int(),
      name: z.string().trim().min(1, "房间名称不能为空").max(50, "房间名称太长（最多 50 字）"),
      memberIds: z.array(z.number().int()).max(50).default([]),
      expectedVersion: z.string().max(500).default(""),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return useOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [room] = await db.select().from(schema.rooms).where(and(eq(schema.rooms.id, args.id), eq(schema.rooms.ownerKey, idn.scope)));
      if (!room) throw new Error("房间不存在");
      // 版本只看房间名+成员（聊天会刷 updatedAt，不能拿它当版本，否则聊一句就误报冲突）
      if (args.expectedVersion
        && args.expectedVersion !== `${room.name}\u0000${parseMemberIds(room.memberIds).join(",")}`) {
        ctx.invalidateQueries();
        return { ok: false, error: "这个房间刚被其他人改过，已刷新到最新，重新打开编辑再改" };
      }
      const { validIds } = await validBotIds(ctx, args.memberIds, idn, parseMemberIds(room.memberIds));
      await db.update(schema.rooms).set({
        name: args.name, memberIds: JSON.stringify(validIds), updatedAt: new Date(),
      }).where(and(eq(schema.rooms.id, args.id), eq(schema.rooms.ownerKey, idn.scope)));
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  deleteRoom: defineAction({
    description: "删除房间及其消息（可以删到一个不剩，房间按需新建）。",
    request: z.object({ ...sessionField, id: z.number().int() }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [room] = await db.select({ id: schema.rooms.id })
        .from(schema.rooms).where(and(eq(schema.rooms.id, args.id), eq(schema.rooms.ownerKey, idn.scope)));
      if (!room) throw new Error("房间不存在");
      const attRows = await db.select({ attachments: schema.messages.attachments })
        .from(schema.messages)
        .where(and(eq(schema.messages.roomId, args.id), ne(schema.messages.attachments, "[]")));
      await db.delete(schema.messages).where(eq(schema.messages.roomId, args.id));
      await db.delete(schema.rooms).where(and(eq(schema.rooms.id, args.id), eq(schema.rooms.ownerKey, idn.scope)));
      await deleteBlobs(ctx, attachmentBlobKeys(attRows));
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  reorderMembers: defineAction({
    description: "按给定顺序重排 bot 列表（管理模式排序，主人或协作者）。带 baseVersion 时期间别人改过顺序/归属会拒绝并提示刷新，不覆盖对方改动。",
    request: z.object({ ...sessionField,
      ids: z.array(z.number().int()).min(1).max(100),
      baseVersion: z.string().max(4000).default(""),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return useOnly();
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const layoutRows = await db.select({
        id: schema.members.id, sortOrder: schema.members.sortOrder, folderId: schema.members.folderId,
      }).from(schema.members).where(eq(schema.members.ownerKey, idn.scope));
      if (args.baseVersion && args.baseVersion !== layoutVersion(layoutRows)) {
        ctx.invalidateQueries();
        return { ok: false, error: STALE_LAYOUT_ERROR };
      }
      const rows = layoutRows;
      const known = new Set(rows.map((m) => m.id));
      const listed = [...new Set(args.ids)].filter((id) => known.has(id));
      const ordered = [...listed, ...rows.map((m) => m.id).filter((id) => !listed.includes(id))];
      // 一批更新一次提交，不逐条往返
      const updates = ordered.map((id, i) =>
        db.update(schema.members).set({ sortOrder: i }).where(eq(schema.members.id, id)));
      const [first, ...rest] = updates;
      if (first) await db.batch([first, ...rest]);
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  createFolder: defineAction({
    description: "新建 bot 文件夹（分类 bot 用，主人或协作者），建好后把 bot 拖进去或在管理里移动归属。",
    request: z.object({ ...sessionField,
      name: z.string().trim().min(1, "文件夹名称不能为空").max(30, "文件夹名称太长（最多 30 字）"),
    }),
    response: z.object({ id: z.number(), ok: z.boolean(), error: z.string() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return { id: -1, ok: false, error: USE_ONLY_ERROR };
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const [top] = await db.select({ sortOrder: schema.folders.sortOrder })
        .from(schema.folders).where(eq(schema.folders.ownerKey, idn.scope))
        .orderBy(desc(schema.folders.sortOrder)).limit(1);
      const [row] = await db.insert(schema.folders)
        .values({ ownerKey: idn.scope, name: args.name, sortOrder: (top?.sortOrder ?? -1) + 1, collapsed: false })
        .returning();
      if (!row) throw new Error("文件夹创建失败，请重试");
      ctx.invalidateQueries(); return { id: row.id, ok: true, error: "" };
    },
  }),
  renameFolder: defineAction({
    description: "重命名 bot 文件夹（主人或协作者）。带 expectedName 时期间别人改过名会拒绝并提示刷新。",
    request: z.object({ ...sessionField,
      id: z.number().int(),
      name: z.string().trim().min(1, "文件夹名称不能为空").max(30, "文件夹名称太长（最多 30 字）"),
      expectedName: z.string().max(30).default(""),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return useOnly();
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const [folder] = await db.select()
        .from(schema.folders).where(and(eq(schema.folders.id, args.id), eq(schema.folders.ownerKey, idn.scope)));
      if (!folder) throw new Error("文件夹不存在");
      if (args.expectedName && args.expectedName !== folder.name) {
        ctx.invalidateQueries();
        return { ok: false, error: "这个文件夹刚被其他人改过名，已刷新到最新，再改一次" };
      }
      await db.update(schema.folders).set({ name: args.name }).where(and(eq(schema.folders.id, args.id), eq(schema.folders.ownerKey, idn.scope)));
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  deleteFolder: defineAction({
    description: "删除 bot 文件夹：里面的 bot 回到未分类平铺，不删 bot 本身。",
    request: z.object({ ...sessionField, id: z.number().int() }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const [folder] = await db.select({ id: schema.folders.id })
        .from(schema.folders).where(and(eq(schema.folders.id, args.id), eq(schema.folders.ownerKey, idn.scope)));
      if (!folder) throw new Error("文件夹不存在");
      await db.update(schema.members).set({ folderId: null })
        .where(and(eq(schema.members.ownerKey, idn.scope), eq(schema.members.folderId, args.id)));
      await db.delete(schema.folders).where(and(eq(schema.folders.id, args.id), eq(schema.folders.ownerKey, idn.scope)));
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  setFolderCollapsed: defineAction({
    description: "折叠/展开 bot 文件夹，状态持久保存（展开态与收起图标栏同步）。",
    request: z.object({ ...sessionField, id: z.number().int(), collapsed: z.boolean() }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const [folder] = await db.select({ id: schema.folders.id })
        .from(schema.folders).where(and(eq(schema.folders.id, args.id), eq(schema.folders.ownerKey, idn.scope)));
      if (!folder) throw new Error("文件夹不存在");
      await db.update(schema.folders).set({ collapsed: args.collapsed })
        .where(and(eq(schema.folders.id, args.id), eq(schema.folders.ownerKey, idn.scope)));
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  moveMemberToFolder: defineAction({
    description: "把 bot 移入某个文件夹分类（拖动进出文件夹，主人或协作者），folderId 传 null 移回未分类；不影响排序、房间与单聊。带 baseVersion 时期间别人改过顺序/归属会拒绝并提示刷新。",
    request: z.object({ ...sessionField,
      memberId: z.number().int(),
      folderId: z.number().int().nullable().default(null),
      baseVersion: z.string().max(4000).default(""),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return useOnly();
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      if (args.baseVersion) {
        const layoutRows = await db.select({
          id: schema.members.id, sortOrder: schema.members.sortOrder, folderId: schema.members.folderId,
        }).from(schema.members).where(eq(schema.members.ownerKey, idn.scope));
        if (args.baseVersion !== layoutVersion(layoutRows)) {
          ctx.invalidateQueries();
          return { ok: false, error: STALE_LAYOUT_ERROR };
        }
      }
      const [member] = await db.select({ id: schema.members.id })
        .from(schema.members).where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope)));
      if (!member) throw new Error("成员不存在");
      if (args.folderId !== null) {
        const [folder] = await db.select({ id: schema.folders.id })
          .from(schema.folders).where(and(eq(schema.folders.id, args.folderId), eq(schema.folders.ownerKey, idn.scope)));
        if (!folder) throw new Error("文件夹不存在");
      }
      await db.update(schema.members).set({ folderId: args.folderId })
        .where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope)));
      // 移入时展开目标文件夹，看得见 bot 进去了
      if (args.folderId !== null) {
        await db.update(schema.folders).set({ collapsed: false })
          .where(and(eq(schema.folders.id, args.folderId), eq(schema.folders.ownerKey, idn.scope)));
      }
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  setPersonaAvatar: defineAction({
    description: "给聊天 bot 选 AI 虚拟形象头像（主人或协作者）：只换头像标识为 persona:<id> 并清掉上传头像，不改任何接入配置/性格设定。personaId 必须是内置 15 张形象之一。",
    request: z.object({ ...sessionField,
      memberId: z.number().int(),
      personaId: z.string().trim().max(32),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canUse) return useOnly();
      const PERSONA_IDS = ["deepseek", "kimi", "glm", "gpt", "wenxin", "qwen", "doubao",
        "minimax", "grok", "gemini", "claude", "mimo", "longcat", "mistral", "muse"];
      if (!PERSONA_IDS.includes(args.personaId)) {
        return { ok: false, error: "这个虚拟形象不存在，换一张选" };
      }
      await prepareWorkspace(ctx, idn); const db = ctx.db<typeof schema>();
      const [member] = await db.select().from(schema.members)
        .where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope)));
      if (!member) throw new Error("成员不存在");
      if (member.agentType !== "chat") {
        return { ok: false, error: "虚拟形象只给聊天 bot，工作 agent 不用" };
      }
      // 只读身份不能清掉上传的头像：该 bot 用上传头像时全功能身份才能换虚拟形象
      if (member.avatarBlobKey && !idn.canConfig) {
        return { ok: false, error: "这个 bot 用的是上传的头像，只读身份不能换成虚拟形象" };
      }
      await db.update(schema.members)
        .set({ avatarEmoji: `persona:${args.personaId}`, avatarBlobKey: "" })
        .where(and(eq(schema.members.id, args.memberId), eq(schema.members.ownerKey, idn.scope)));
      if (member.avatarBlobKey) await deleteBlobs(ctx, [member.avatarBlobKey]);
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  clearAllChats: defineAction({
    description: "清空所有聊天记录（房间与单聊消息、单聊会话），保留 bot 与房间。",
    request: z.object({ ...sessionField }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const attRows = await db.select({ attachments: schema.messages.attachments })
        .from(schema.messages)
        .where(and(eq(schema.messages.ownerKey, idn.scope), ne(schema.messages.attachments, "[]")));
      await db.delete(schema.messages).where(eq(schema.messages.ownerKey, idn.scope));
      await db.delete(schema.conversations).where(eq(schema.conversations.ownerKey, idn.scope));
      await deleteBlobs(ctx, attachmentBlobKeys(attRows));
      ctx.invalidateQueries(); return okTrue();
    },
  }),
  deleteConversation: defineAction({
    description: "删除与 bot 的单聊会话及其消息。",
    request: z.object({ ...sessionField, id: z.number().int() }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.canConfig) return ownerOnly();
      await prepareWorkspace(ctx, idn);
      const db = ctx.db<typeof schema>();
      const [conv] = await db.select({ id: schema.conversations.id })
        .from(schema.conversations).where(and(eq(schema.conversations.id, args.id), eq(schema.conversations.ownerKey, idn.scope)));
      if (!conv) throw new Error("会话不存在");
      const attRows = await db.select({ attachments: schema.messages.attachments })
        .from(schema.messages)
        .where(and(eq(schema.messages.conversationId, args.id), ne(schema.messages.attachments, "[]")));
      await db.delete(schema.messages).where(eq(schema.messages.conversationId, args.id));
      await db.delete(schema.conversations).where(and(eq(schema.conversations.id, args.id), eq(schema.conversations.ownerKey, idn.scope)));
      await deleteBlobs(ctx, attachmentBlobKeys(attRows));
      ctx.invalidateQueries(); return okTrue();
    },
  }),

  /* ---------- 注册登录 / 邀请码管理 ---------- */
  authStatus: defineAction({
    description: "当前登录状态：Muse 空间内凭运行时可信身份跳过登录（muse-owner/muse-collaborator）；独立部署无 Muse 身份时凭会话 token 判定，未登录返回 guest 需走登录页。",
    request: z.object({ ...sessionField }),
    response: z.object({
      mode: z.enum(["muse-owner", "muse-collaborator", "auth-user", "guest"]),
      needsLogin: z.boolean(), isAdmin: z.boolean(),
      username: z.string().nullable(), displayName: z.string().nullable(),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      return {
        mode: idn.kind, needsLogin: idn.kind === "guest", isAdmin: idn.isAdmin,
        username: idn.username, displayName: idn.name,
      };
    },
  }),
  authRegister: defineAction({
    description: "凭邀请码注册账号（不开放公开注册）：邀请码一次性、可过期、只存哈希校验；注册成功直接登录并返回会话 token（独立部署由服务端写入 HttpOnly cookie）。",
    request: z.object({ ...sessionField,
      username: z.string().trim().min(3, "用户名至少 3 位").max(32, "用户名太长（最多 32 位）"),
      displayName: z.string().trim().max(32, "昵称太长（最多 32 字）").default(""),
      password: z.string().min(8, "密码至少 8 位").max(128, "密码太长"),
      inviteCode: z.string().trim().min(4, "请填写邀请码").max(64, "邀请码不对"),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string(), sessionToken: z.string(),
      username: z.string(), role: z.enum(["admin", "member", ""]),
    }),
    async handler(ctx, args) {
      const fail = (error: string) => ({ ok: false, error, sessionToken: "", username: "", role: "" as const });
      const username = args.username.toLowerCase();
      if (!/^[a-z0-9_.-]+$/.test(username)) return fail("用户名只能用小写字母、数字和 _ . -");
      // 注册限流：同用户名 1 小时最多试 10 次，防爆破邀请码
      if (!(await bumpAttempt(ctx, `register:${username}`, 10, 3600 * 1000))) {
        return fail("尝试太频繁，1 小时后再试");
      }
      const codeHash = await sha256Hex(normalizeInviteCode(args.inviteCode));
      if (!(await bumpAttempt(ctx, `invite:${codeHash.slice(0, 16)}`, 30, 3600 * 1000))) {
        return fail("尝试太频繁，1 小时后再试");
      }
      const db = ctx.db<typeof schema>();
      const [invite] = await db.select().from(schema.inviteCodes)
        .where(eq(schema.inviteCodes.codeHash, codeHash));
      if (!invite || invite.revoked) return fail("邀请码无效或已被撤销，向管理员要一个新的");
      if (invite.expiresAt && invite.expiresAt.getTime() <= Date.now()) {
        return fail("邀请码已过期，向管理员要一个新的");
      }
      if (invite.usedCount >= invite.maxUses) return fail("邀请码已被使用，向管理员要一个新的");
      const [existing] = await db.select({ id: schema.authUsers.id }).from(schema.authUsers)
        .where(eq(schema.authUsers.username, username));
      if (existing) return fail("这个用户名已被占用，换一个");
      // 先原子占用邀请码名额（并发注册同一码只有一个成功），再建账号
      const claimed = await db.update(schema.inviteCodes)
        .set({ usedCount: invite.usedCount + 1, usedBy: username })
        .where(and(eq(schema.inviteCodes.id, invite.id),
          eq(schema.inviteCodes.usedCount, invite.usedCount),
          eq(schema.inviteCodes.revoked, false)))
        .returning({ id: schema.inviteCodes.id });
      if (claimed.length === 0) return fail("邀请码已被使用，向管理员要一个新的");
      let userId: number;
      try {
        const [user] = await db.insert(schema.authUsers).values({
          username, displayName: args.displayName || username,
          passwordHash: await hashPassword(args.password), role: invite.role,
          lastLoginAt: new Date(),
        }).returning({ id: schema.authUsers.id });
        if (!user) throw new Error("insert failed");
        userId = user.id;
      } catch {
        // 建号失败把邀请码名额退回，不白烧朋友的码
        await db.update(schema.inviteCodes)
          .set({ usedCount: invite.usedCount, usedBy: invite.usedBy })
          .where(eq(schema.inviteCodes.id, invite.id)).catch(() => undefined);
        return fail("注册失败（用户名可能刚被占用），换一个再试");
      }
      const sessionToken = await createSession(ctx, userId);
      // 新用户是空工作区：不种默认 bot/房间，用户自己按需添加
      return { ok: true, error: "", sessionToken, username, role: invite.role };
    },
  }),
  authLogin: defineAction({
    description: "账号密码登录（独立部署）：密码 PBKDF2 哈希校验，连续失败锁定 15 分钟；成功返回会话 token（独立部署由服务端写入 HttpOnly cookie）。",
    request: z.object({ ...sessionField,
      username: z.string().trim().min(1, "先填用户名").max(32),
      password: z.string().min(1, "先填密码").max(128),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string(), sessionToken: z.string(),
      username: z.string(), role: z.enum(["admin", "member", ""]),
    }),
    async handler(ctx, args) {
      const fail = (error: string) => ({ ok: false, error, sessionToken: "", username: "", role: "" as const });
      const username = args.username.toLowerCase();
      if (!(await bumpAttempt(ctx, `login:${username}`, 20, 15 * 60 * 1000))) {
        return fail("尝试太频繁，15 分钟后再试");
      }
      const db = ctx.db<typeof schema>();
      const [user] = await db.select().from(schema.authUsers)
        .where(eq(schema.authUsers.username, username));
      // 用户不存在也走一遍哈希校验，响应时间不泄漏账号是否存在
      const okPassword = await verifyPassword(
        args.password, user?.passwordHash ?? `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${"00".repeat(16)}$${"00".repeat(32)}`);
      if (!user || !okPassword) {
        if (user) {
          const failed = user.failedCount + 1;
          await db.update(schema.authUsers).set({
            failedCount: failed,
            lockedUntil: failed >= 8 ? new Date(Date.now() + 15 * 60 * 1000) : user.lockedUntil,
          }).where(eq(schema.authUsers.id, user.id)).catch(() => undefined);
        }
        return fail("用户名或密码不对");
      }
      if (user.disabled) return fail("这个账号已被管理员停用，联系管理员");
      if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
        return fail("连续输错太多次，15 分钟后再试");
      }
      await db.update(schema.authUsers)
        .set({ failedCount: 0, lockedUntil: null, lastLoginAt: new Date() })
        .where(eq(schema.authUsers.id, user.id)).catch(() => undefined);
      const sessionToken = await createSession(ctx, user.id);
      return { ok: true, error: "", sessionToken, username: user.username, role: user.role };
    },
  }),
  authLogout: defineAction({
    description: "退出登录：注销当前会话 token，之后该 token 立即失效。",
    request: z.object({ ...sessionField }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      if (args.sessionToken) {
        const db = ctx.db<typeof schema>();
        await db.delete(schema.authSessions)
          .where(eq(schema.authSessions.tokenHash, await sha256Hex(args.sessionToken)))
          .catch(() => undefined);
      }
      return okTrue();
    },
  }),
  authChangePassword: defineAction({
    description: "修改自己的登录密码（需当前密码），改完其他设备的会话全部注销。",
    request: z.object({ ...sessionField,
      currentPassword: z.string().min(1, "先填当前密码").max(128),
      newPassword: z.string().min(8, "新密码至少 8 位").max(128, "新密码太长"),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (idn.kind !== "auth-user" || idn.userId === null) {
        return { ok: false, error: "只有注册账号能改密码（Muse 空间内无需密码）" };
      }
      const db = ctx.db<typeof schema>();
      const [user] = await db.select().from(schema.authUsers)
        .where(eq(schema.authUsers.id, idn.userId));
      if (!user || !(await verifyPassword(args.currentPassword, user.passwordHash))) {
        return { ok: false, error: "当前密码不对" };
      }
      await db.update(schema.authUsers)
        .set({ passwordHash: await hashPassword(args.newPassword), failedCount: 0, lockedUntil: null })
        .where(eq(schema.authUsers.id, user.id));
      const keepHash = await sha256Hex(args.sessionToken);
      await db.delete(schema.authSessions)
        .where(and(eq(schema.authSessions.userId, user.id), ne(schema.authSessions.tokenHash, keepHash)));
      return okTrue();
    },
  }),
  adminCreateInviteCodes: defineAction({
    description: "管理员生成邀请码（Muse 主人/use 协作者或注册管理员）：明文只在这一次返回里出现，库里只存哈希；默认一次性、30 天过期，朋友凭码注册。",
    request: z.object({ ...sessionField,
      count: z.number().int().min(1).max(20).default(1),
      label: z.string().trim().max(50).default(""),
      role: z.enum(["admin", "member"]).default("member"),
      expiresInDays: z.number().int().min(1).max(365).default(30),
    }),
    response: z.object({
      ok: z.boolean(), error: z.string(),
      codes: z.array(z.object({ code: z.string(), role: z.enum(["admin", "member"]), expiresAt: z.string() })),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.isAdmin) return { ok: false, error: ADMIN_ONLY_ERROR, codes: [] };
      const db = ctx.db<typeof schema>();
      const expiresAt = new Date(Date.now() + args.expiresInDays * 24 * 3600 * 1000);
      const codes: { code: string; role: "admin" | "member"; expiresAt: string }[] = [];
      for (let i = 0; i < args.count; i++) {
        const code = generateInviteCode();
        await db.insert(schema.inviteCodes).values({
          codeHash: await sha256Hex(normalizeInviteCode(code)),
          label: args.label, role: args.role, maxUses: 1,
          expiresAt, createdBy: idn.username ?? (idn.kind === "muse-collaborator" ? `collaborator:${idn.name ?? "协作者"}` : "muse-owner"),
        });
        codes.push({ code, role: args.role, expiresAt: expiresAt.toISOString() });
      }
      ctx.invalidateQueries();
      return { ok: true, error: "", codes };
    },
  }),
  adminListInviteCodes: defineAction({
    description: "管理员查看邀请码清单（只回元数据：备注/角色/已用/过期/撤销状态，永不回明文或哈希）。",
    request: z.object({ ...sessionField }),
    response: z.object({
      ok: z.boolean(), error: z.string(),
      invites: z.array(z.object({
        id: z.number(), label: z.string(), role: z.enum(["admin", "member"]),
        usedCount: z.number(), maxUses: z.number(), usedBy: z.string(),
        expiresAt: z.string().nullable(), revoked: z.boolean(),
        createdBy: z.string(), createdAt: z.string(),
      })),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.isAdmin) return { ok: false, error: ADMIN_ONLY_ERROR, invites: [] };
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.inviteCodes)
        .orderBy(desc(schema.inviteCodes.id)).limit(100);
      return {
        ok: true, error: "",
        invites: rows.map((r) => ({
          id: r.id, label: r.label, role: r.role, usedCount: r.usedCount,
          maxUses: r.maxUses, usedBy: r.usedBy,
          expiresAt: r.expiresAt?.toISOString() ?? null, revoked: r.revoked,
          createdBy: r.createdBy, createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),
  adminRevokeInviteCode: defineAction({
    description: "管理员撤销一个未使用的邀请码，撤销后凭该码不能再注册。",
    request: z.object({ ...sessionField, id: z.number().int() }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.isAdmin) return { ok: false, error: ADMIN_ONLY_ERROR };
      const db = ctx.db<typeof schema>();
      await db.update(schema.inviteCodes).set({ revoked: true })
        .where(eq(schema.inviteCodes.id, args.id));
      ctx.invalidateQueries();
      return okTrue();
    },
  }),
  adminListUsers: defineAction({
    description: "管理员查看注册用户清单（用户名/昵称/角色/停用状态/注册与最近登录时间，不含密码哈希）。",
    request: z.object({ ...sessionField }),
    response: z.object({
      ok: z.boolean(), error: z.string(),
      users: z.array(z.object({
        id: z.number(), username: z.string(), displayName: z.string(),
        role: z.enum(["admin", "member"]), disabled: z.boolean(),
        createdAt: z.string(), lastLoginAt: z.string().nullable(),
      })),
    }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.isAdmin) return { ok: false, error: ADMIN_ONLY_ERROR, users: [] };
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.authUsers).orderBy(asc(schema.authUsers.id)).limit(200);
      return {
        ok: true, error: "",
        users: rows.map((u) => ({
          id: u.id, username: u.username, displayName: u.displayName, role: u.role,
          disabled: u.disabled, createdAt: u.createdAt.toISOString(),
          lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
        })),
      };
    },
  }),
  adminSetUserDisabled: defineAction({
    description: "管理员停用/恢复注册用户；停用时该用户全部会话立即注销。不能停用自己。",
    request: z.object({ ...sessionField, userId: z.number().int(), disabled: z.boolean() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.isAdmin) return { ok: false, error: ADMIN_ONLY_ERROR };
      if (idn.userId !== null && idn.userId === args.userId) {
        return { ok: false, error: "不能停用自己" };
      }
      const db = ctx.db<typeof schema>();
      await db.update(schema.authUsers).set({ disabled: args.disabled })
        .where(eq(schema.authUsers.id, args.userId));
      if (args.disabled) {
        await db.delete(schema.authSessions).where(eq(schema.authSessions.userId, args.userId));
      }
      ctx.invalidateQueries();
      return okTrue();
    },
  }),
  adminResetUserPassword: defineAction({
    description: "管理员重置注册用户的密码（朋友忘密码时），重置后该用户全部会话注销，需用新密码重新登录。",
    request: z.object({ ...sessionField,
      userId: z.number().int(),
      newPassword: z.string().min(8, "新密码至少 8 位").max(128, "新密码太长"),
    }), response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.isAdmin) return { ok: false, error: ADMIN_ONLY_ERROR };
      const db = ctx.db<typeof schema>();
      await db.update(schema.authUsers).set({
        passwordHash: await hashPassword(args.newPassword), failedCount: 0, lockedUntil: null,
      }).where(eq(schema.authUsers.id, args.userId));
      await db.delete(schema.authSessions).where(eq(schema.authSessions.userId, args.userId));
      ctx.invalidateQueries();
      return okTrue();
    },
  }),
  adminDeleteUser: defineAction({
    description: "管理员删除注册用户账号及其全部私人工作区数据（bot/房间/单聊/消息/附件/会话），不可恢复；不能删自己，也不能删管理员账号。",
    request: z.object({ ...sessionField, userId: z.number().int() }),
    response: okResponse,
    async handler(ctx, args): Promise<z.infer<typeof okResponse>> {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      if (!idn.isAdmin) return { ok: false, error: ADMIN_ONLY_ERROR };
      if (idn.userId !== null && idn.userId === args.userId) {
        return { ok: false, error: "不能删除自己" };
      }
      const db = ctx.db<typeof schema>();
      const [user] = await db.select().from(schema.authUsers)
        .where(eq(schema.authUsers.id, args.userId));
      if (!user) return { ok: false, error: "这个账号不存在（可能已删）" };
      if (user.role === "admin") {
        return { ok: false, error: "不能删除管理员账号，先停用" };
      }
      const scope = `user:${user.id}`;
      // 先收集要删的 blob（消息附件 + bot 头像），行删完再删文件，不留孤儿
      const [memberRows, messageRows] = await Promise.all([
        db.select().from(schema.members).where(eq(schema.members.ownerKey, scope)),
        db.select({ attachments: schema.messages.attachments }).from(schema.messages)
          .where(eq(schema.messages.ownerKey, scope)),
      ]);
      const memberIds = memberRows.map((m) => m.id);
      const blobKeys = [
        ...messageRows.flatMap((m) => attachmentBlobKeys([m])),
        ...memberRows.map((m) => m.avatarBlobKey).filter(Boolean),
      ];
      await db.delete(schema.messages).where(eq(schema.messages.ownerKey, scope));
      await db.delete(schema.conversations).where(eq(schema.conversations.ownerKey, scope));
      await db.delete(schema.rooms).where(eq(schema.rooms.ownerKey, scope));
      await db.delete(schema.folders).where(eq(schema.folders.ownerKey, scope));
      if (memberIds.length > 0) {
        await db.update(schema.tasks).set({ assigneeId: null })
          .where(inArray(schema.tasks.assigneeId, memberIds));
        await db.delete(schema.memberUsage)
          .where(inArray(schema.memberUsage.memberId, memberIds));
      }
      await db.delete(schema.members).where(eq(schema.members.ownerKey, scope));
      await db.delete(schema.providerKeys).where(eq(schema.providerKeys.ownerKey, scope));
      await db.delete(schema.authSessions).where(eq(schema.authSessions.userId, user.id));
      await db.delete(schema.authUsers).where(eq(schema.authUsers.id, user.id));
      await deleteBlobs(ctx, blobKeys);
      ctx.invalidateQueries();
      return okTrue();
    },
  }),
  seedInviteCodeHashes: defineAction({
    description: "首次部署种子：邀请码表为空时写入预生成邀请码的 SHA-256 哈希（明文不进代码/仓库，由管理员线下保管）；表非空时不做任何事。",
    request: z.object({ ...sessionField,
      hashes: z.array(z.string().regex(/^[a-f0-9]{64}$/)).min(1).max(10),
      adminHashCount: z.number().int().min(0).max(10).default(0),
      label: z.string().trim().max(50).default("首批邀请码"),
      expiresInDays: z.number().int().min(1).max(365).default(90),
    }),
    response: z.object({ ok: z.boolean(), seeded: z.number() }),
    async handler(ctx, args) {
      const idn = await resolveIdentity(ctx, args.sessionToken);
      // 只给管理员（Muse 主人/use 协作者/注册管理员）：独立部署首批码走服务端环境变量
      // 种子（standalone 启动时注入哈希），未登录访客绝不能自种 admin 码接管
      if (!idn.isAdmin) return { ok: false, seeded: 0 };
      const db = ctx.db<typeof schema>();
      const [existing] = await db.select({ n: count() }).from(schema.inviteCodes);
      if (Number(existing?.n ?? 0) > 0) return { ok: true, seeded: 0 };
      const expiresAt = new Date(Date.now() + args.expiresInDays * 24 * 3600 * 1000);
      let seeded = 0;
      for (const [i, hash] of args.hashes.entries()) {
        await db.insert(schema.inviteCodes).values({
          codeHash: hash, label: args.label,
          role: i < args.adminHashCount ? "admin" : "member",
          maxUses: 1, expiresAt, createdBy: "seed",
        }).onConflictDoNothing();
        seeded += 1;
      }
      return { ok: true, seeded };
    },
  }),
} satisfies ActionsModule;
