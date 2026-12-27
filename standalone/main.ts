// TOMO 独立部署服务端（AUTH_MODE=account）。
// - 静态文件：client/dist（standalone/build.mjs 构建）
// - POST /actions {action, args} -> {data} / {error}，与 Muse 空间同协议；
//   请求/响应走 actions.ts 里同一套 zod schema 校验
// - 身份：没有 Muse 可信身份，viewer 恒空；只认服务端签发的会话 token，
//   登录/注册成功写入 HttpOnly cookie（tomo_session），前端 localStorage 兜底
// - 数据库：Postgres（DATABASE_URL=postgres://…，drizzle bun-sql）；
//   本地冒烟可用 DATABASE_URL=sqlite:./tomo.db（构建时 TOMO_STANDALONE_DB=sqlite）
// - 附件/头像 blob：文件系统 BLOB_DIR，getUrl 返回 /blobs/<key>
// - 首批邀请码：TOMO_INVITE_CODE_HASHES 只放 SHA-256 哈希（明文不进代码/仓库），
//   格式 hash 或 hash:admin:90 / hash:member:7（角色:有效天数），逗号分隔；
//   邀请码表为空时才种子，之后重启不重复写。
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, normalize } from "node:path";
import { Actions } from "../server/src/actions";
import type { Ctx } from "./sdk-shim";

const PORT = Number(process.env.PORT || 3000);
const AUTH_MODE = process.env.AUTH_MODE || "account";
const DATABASE_URL = process.env.DATABASE_URL || "";
const BLOB_DIR = process.env.BLOB_DIR || join(process.cwd(), "blobs");
const CLIENT_DIST = process.env.CLIENT_DIST || join(process.cwd(), "client", "dist");
const COOKIE_NAME = "tomo_session";
const SESSION_MAX_AGE = 30 * 24 * 3600;

if (AUTH_MODE !== "account") {
  console.error(`AUTH_MODE=${AUTH_MODE} 不支持：独立部署固定 account（注册登录+邀请码）`);
  process.exit(1);
}
if (!DATABASE_URL) {
  console.error("缺少 DATABASE_URL（postgres://user:pass@host:5432/db）");
  process.exit(1);
}

/* ---------- 数据库 ---------- */
const isSqlite = DATABASE_URL.startsWith("sqlite:");
let rawDb: any;
if (isSqlite) {
  const { Database } = await import("bun:sqlite");
  const { drizzle } = await import("drizzle-orm/bun-sqlite");
  rawDb = drizzle(new Database(DATABASE_URL.slice("sqlite:".length)));
} else {
  const { drizzle } = await import("drizzle-orm/bun-sql");
  rawDb = drizzle(DATABASE_URL);
}

/** 给 pg 版 db 补齐 actions.ts 用到的 sqlite 风格方法（all/batch）。 */
const db: any = new Proxy(rawDb, {
  get(target, prop, receiver) {
    if (prop === "all" && typeof target.all !== "function") {
      return async (query: unknown) => {
        const rows = await target.execute(query);
        return Array.isArray(rows) ? rows : [];
      };
    }
    if (prop === "batch" && typeof target.batch !== "function") {
      return async (queries: unknown[]) => {
        if (typeof target.transaction === "function") {
          await target.transaction(async (tx: any) => {
            for (const q of queries) await tx.execute(q);
          });
        } else {
          for (const q of queries) await q;
        }
      };
    }
    const value = Reflect.get(target, prop, receiver);
    return typeof value === "function" ? value.bind(target) : value;
  },
});

const PG_DDL = `
CREATE TABLE IF NOT EXISTS settings (
  id integer PRIMARY KEY, goal text NOT NULL DEFAULT '',
  prefs text NOT NULL DEFAULT '', wallpaper_image text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS members (
  id serial PRIMARY KEY, owner_key text NOT NULL DEFAULT 'owner',
  name text NOT NULL, role text NOT NULL DEFAULT '', description text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'member', agent_type text NOT NULL DEFAULT 'chat',
  access_type text NOT NULL DEFAULT 'manual', connection_status text NOT NULL DEFAULT 'pending',
  presence text NOT NULL DEFAULT 'standby', endpoint text NOT NULL DEFAULT '',
  model text NOT NULL DEFAULT '', api_key text NOT NULL DEFAULT '', key_provider text NOT NULL DEFAULT '',
  command text NOT NULL DEFAULT '', workdir text NOT NULL DEFAULT '',
  machine text NOT NULL DEFAULT '', access_note text NOT NULL DEFAULT '',
  persona_preset text NOT NULL DEFAULT '', speaking_style text NOT NULL DEFAULT '',
  persona_custom text NOT NULL DEFAULT '', work_duties text NOT NULL DEFAULT '',
  work_style text NOT NULL DEFAULT '', work_custom text NOT NULL DEFAULT '',
  usage_percent integer, quota_state text NOT NULL DEFAULT '', quota_state_at timestamptz,
  folder_id integer, avatar_emoji text NOT NULL DEFAULT '', avatar_color text NOT NULL DEFAULT '',
  avatar_blob_key text NOT NULL DEFAULT '', sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS members_owner_key_idx ON members (owner_key);
CREATE TABLE IF NOT EXISTS projects (
  id serial PRIMARY KEY, name text NOT NULL, machine_name text NOT NULL DEFAULT '',
  location text NOT NULL DEFAULT 'local', path text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS tasks (
  id serial PRIMARY KEY, title text NOT NULL, description text NOT NULL DEFAULT '',
  assignee_id integer, project_id integer, status text NOT NULL DEFAULT 'pending',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS member_usage (
  member_id integer PRIMARY KEY, prompt_tokens integer NOT NULL DEFAULT 0,
  completion_tokens integer NOT NULL DEFAULT 0, total_tokens integer NOT NULL DEFAULT 0,
  calls integer NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS folders (
  id serial PRIMARY KEY, owner_key text NOT NULL DEFAULT 'owner', name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0, collapsed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS rooms (
  id serial PRIMARY KEY, owner_key text NOT NULL DEFAULT 'owner',
  name text NOT NULL DEFAULT '', member_ids text NOT NULL DEFAULT '[]',
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS rooms_owner_key_idx ON rooms (owner_key);
CREATE TABLE IF NOT EXISTS conversations (
  id serial PRIMARY KEY, owner_key text NOT NULL DEFAULT 'owner',
  member_id integer NOT NULL, title text NOT NULL DEFAULT '',
  created_by text NOT NULL DEFAULT 'owner',
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS conversations_member_updated_idx ON conversations (member_id, updated_at);
CREATE TABLE IF NOT EXISTS messages (
  id serial PRIMARY KEY, owner_key text NOT NULL DEFAULT 'owner',
  sender_id integer, sender_name text NOT NULL DEFAULT '',
  kind text NOT NULL DEFAULT 'member', content text NOT NULL,
  attachments text NOT NULL DEFAULT '[]', task_id integer,
  conversation_id integer, room_id integer,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS messages_conversation_id_idx ON messages (conversation_id, id);
CREATE INDEX IF NOT EXISTS messages_room_id_idx ON messages (room_id, id);
CREATE INDEX IF NOT EXISTS messages_created_at_idx ON messages (created_at);
CREATE INDEX IF NOT EXISTS messages_owner_key_idx ON messages (owner_key);
CREATE TABLE IF NOT EXISTS auth_users (
  id serial PRIMARY KEY, username text NOT NULL, display_name text NOT NULL DEFAULT '',
  password_hash text NOT NULL, role text NOT NULL DEFAULT 'member',
  disabled boolean NOT NULL DEFAULT false, failed_count integer NOT NULL DEFAULT 0,
  locked_until timestamptz, prefs text NOT NULL DEFAULT '',
  wallpaper_image text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(), last_login_at timestamptz);
CREATE UNIQUE INDEX IF NOT EXISTS auth_users_username_uidx ON auth_users (username);
CREATE TABLE IF NOT EXISTS invite_codes (
  id serial PRIMARY KEY, code_hash text NOT NULL, label text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'member', max_uses integer NOT NULL DEFAULT 1,
  used_count integer NOT NULL DEFAULT 0, used_by text NOT NULL DEFAULT '',
  expires_at timestamptz, revoked boolean NOT NULL DEFAULT false,
  created_by text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS invite_codes_hash_uidx ON invite_codes (code_hash);
CREATE TABLE IF NOT EXISTS auth_sessions (
  id serial PRIMARY KEY, user_id integer NOT NULL, token_hash text NOT NULL,
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS auth_sessions_token_idx ON auth_sessions (token_hash);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions (user_id);
CREATE TABLE IF NOT EXISTS auth_attempts (
  id serial PRIMARY KEY, key text NOT NULL, count integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS auth_attempts_key_uidx ON auth_attempts (key);
ALTER TABLE members ADD COLUMN IF NOT EXISTS key_provider text NOT NULL DEFAULT '';
CREATE TABLE IF NOT EXISTS provider_keys (
  id serial PRIMARY KEY, owner_key text NOT NULL DEFAULT 'owner',
  provider_id text NOT NULL, endpoint text NOT NULL DEFAULT '',
  key_cipher text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX IF NOT EXISTS provider_keys_owner_provider_uidx ON provider_keys (owner_key, provider_id);
CREATE TABLE IF NOT EXISTS key_vault (
  id integer PRIMARY KEY, master_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now());
`;

async function initDatabase(): Promise<void> {
  if (!isSqlite) {
    for (const stmt of PG_DDL.split(";").map((s) => s.trim()).filter(Boolean)) {
      await rawDb.execute(stmt);
    }
  }
  await seedInviteHashes();
}

/** 首批邀请码哈希种子：表空才写；明文永不出现在这里。 */
async function seedInviteHashes(): Promise<void> {
  const raw = (process.env.TOMO_INVITE_CODE_HASHES || "").trim();
  if (!raw) return;
  const entries = raw.split(",").map((s) => s.trim()).filter(Boolean).map((entry) => {
    const [hash = "", role = "member", days = "90"] = entry.split(":");
    return {
      hash: hash.toLowerCase(),
      role: role === "admin" ? "admin" : "member",
      days: Math.min(365, Math.max(1, Number(days) || 90)),
    };
  }).filter((e) => /^[a-f0-9]{64}$/.test(e.hash));
  if (entries.length === 0) return;
  // 直接走 SQL，避免 sqlite 冒烟构建里 pg schema 与驱动不一致
  const { sql } = await import("drizzle-orm");
  const countRows = await db.all(sql`SELECT count(*) AS n FROM invite_codes`);
  if (Number(countRows[0]?.n ?? 0) > 0) return;
  for (const e of entries) {
    const expiresAt = new Date(Date.now() + e.days * 24 * 3600 * 1000);
    if (isSqlite) {
      await db.run(sql`INSERT INTO invite_codes
        (code_hash, label, role, max_uses, used_count, used_by, expires_at, revoked, created_by, created_at)
        VALUES (${e.hash}, '首批邀请码', ${e.role}, 1, 0, '', ${expiresAt.getTime()}, 0, 'seed', ${Date.now()})
        ON CONFLICT(code_hash) DO NOTHING`);
    } else {
      await db.execute(sql`INSERT INTO invite_codes
        (code_hash, label, role, max_uses, used_count, used_by, expires_at, revoked, created_by)
        VALUES (${e.hash}, '首批邀请码', ${e.role}, 1, 0, '', ${expiresAt}, false, 'seed')
        ON CONFLICT (code_hash) DO NOTHING`);
    }
  }
  console.log(`invite seed: ${entries.length} hash(es) inserted`);
}

/* ---------- blob 文件存储 ---------- */
function blobPath(key: string): string {
  const safe = normalize(key).replace(/^(\.\.[/\\])+/, "").replace(/^\//, "");
  if (!safe || safe.includes("..")) throw new Error("bad blob key");
  return join(BLOB_DIR, safe);
}
const blobs: Ctx["blobs"] = {
  async put(key, bytes, opts) {
    const path = blobPath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    await writeFile(`${path}.meta.json`, JSON.stringify({ contentType: opts?.contentType || "application/octet-stream" }));
  },
  async getUrl(key) {
    await stat(blobPath(key)); // 不存在则抛错，上层回退默认头像
    // 相对路径：根路径部署和 /tomo/ 子路径（nginx 反代）都能解析
    return `blobs/${key.split("/").map(encodeURIComponent).join("/")}`;
  },
  async delete(key) {
    await rm(blobPath(key), { force: true });
    await rm(`${blobPath(key)}.meta.json`, { force: true });
  },
  async head(key) {
    try {
      const s = await stat(blobPath(key));
      let contentType = "application/octet-stream";
      try {
        contentType = JSON.parse(await readFile(`${blobPath(key)}.meta.json`, "utf8")).contentType || contentType;
      } catch { /* 无 meta 用默认 */ }
      return { sizeBytes: s.size, size: s.size, contentType };
    } catch { return null; }
  },
  async list() {
    const out: { sizeBytes: number; size: number; contentType: string }[] = [];
    async function walk(dir: string): Promise<void> {
      let names: string[] = [];
      try { names = await readdir(dir); } catch { return; }
      for (const name of names) {
        const path = join(dir, name);
        const s = await stat(path).catch(() => null);
        if (!s) continue;
        if (s.isDirectory()) await walk(path);
        else if (!name.endsWith(".meta.json")) out.push({ sizeBytes: s.size, size: s.size, contentType: "" });
      }
    }
    await walk(BLOB_DIR);
    return out;
  },
};

function makeCtx(): Ctx {
  return {
    viewer: undefined,
    db: () => db,
    blobs,
    invalidateQueries: () => { /* 独立部署靠客户端轮询刷新 */ },
    keyEncryptionSecret: process.env.TOMO_KEY_ENCRYPTION_SECRET || undefined,
  };
}

/* ---------- HTTP ---------- */
function parseCookies(req: Request): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (req.headers.get("cookie") || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function sessionCookie(token: string, req: Request): string {
  const secure = new URL(req.url).protocol === "https:"
    || req.headers.get("x-forwarded-proto") === "https";
  return token
    ? `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_MAX_AGE}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`
    : `${COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".webp": "image/webp",
  ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json",
  ".woff2": "font/woff2", ".ico": "image/x-icon",
};

async function handleAction(req: Request): Promise<Response> {
  let payload: { action?: string; args?: Record<string, unknown> };
  try {
    payload = await req.json();
  } catch {
    return Response.json({ error: "请求格式不对" }, { status: 400 });
  }
  const name = payload.action || "";
  const def = (Actions as Record<string, any>)[name];
  if (!def) return Response.json({ error: `未知操作 ${name}` }, { status: 404 });
  const args: Record<string, unknown> = { ...(payload.args ?? {}) };
  // HttpOnly cookie 里的会话优先注入；前端传参不能自称身份，
  // token 本身仍由服务端查哈希校验。
  const cookieToken = parseCookies(req)[COOKIE_NAME];
  if (cookieToken && !args.sessionToken) args.sessionToken = cookieToken;

  const parsed = def.request.safeParse(args);
  if (!parsed.success) {
    const first = parsed.error.issues?.[0];
    return Response.json(
      { error: first?.message || "参数不对，检查后重试" }, { status: 400 });
  }
  try {
    const data = await def.handler(makeCtx(), parsed.data);
    const checked = def.response.safeParse(data);
    const out = checked.success ? checked.data : data;
    const headers: Record<string, string> = {};
    if ((name === "authLogin" || name === "authRegister") && out?.ok && out?.sessionToken) {
      headers["set-cookie"] = sessionCookie(out.sessionToken, req);
    }
    if (name === "authLogout") headers["set-cookie"] = sessionCookie("", req);
    return Response.json({ data: out }, { headers });
  } catch (e) {
    const message = e instanceof Error ? e.message : "服务器出错，稍后再试";
    console.error(`action ${name} failed:`, e);
    return Response.json({ error: message }, { status: 500 });
  }
}

async function serveStatic(pathname: string): Promise<Response> {
  const rel = pathname === "/" ? "index.html" : pathname.replace(/^\//, "");
  const path = normalize(join(CLIENT_DIST, rel));
  if (!path.startsWith(normalize(CLIENT_DIST))) return new Response("not found", { status: 404 });
  const file = Bun.file(path);
  if (await file.exists()) {
    const ext = path.slice(path.lastIndexOf("."));
    return new Response(file, {
      headers: {
        "content-type": MIME[ext] || "application/octet-stream",
        "cache-control": rel === "index.html" ? "no-cache" : "public, max-age=31536000, immutable",
      },
    });
  }
  // SPA 兜底
  const index = Bun.file(join(CLIENT_DIST, "index.html"));
  if (await index.exists()) {
    return new Response(index, { headers: { "content-type": MIME[".html"], "cache-control": "no-cache" } });
  }
  return new Response("TOMO client not built", { status: 404 });
}

/** cookie 会话 -> 工作区 scope；无效/过期/停用返回 null。 */
async function sessionScope(req: Request): Promise<string | null> {
  const token = parseCookies(req)[COOKIE_NAME];
  if (!token) return null;
  try {
    const { sql } = await import("drizzle-orm");
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const tokenHash = [...new Uint8Array(digest)]
      .map((b) => b.toString(16).padStart(2, "0")).join("");
    const rows = await db.all(sql`
      SELECT u.id AS id, u.disabled AS disabled, s.expires_at AS expires_at
      FROM auth_sessions s JOIN auth_users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash} LIMIT 1`);
    const row = rows[0];
    if (!row || row.disabled === true || row.disabled === 1) return null;
    const expires = row.expires_at instanceof Date
      ? row.expires_at.getTime() : Number(row.expires_at);
    if (!Number.isFinite(expires) || expires <= Date.now()) return null;
    return `user:${row.id}`;
  } catch { return null; }
}

/** blob key 是否属于该工作区：成员头像或该 scope 消息的附件。 */
async function blobBelongsToScope(key: string, scope: string): Promise<boolean> {
  try {
    const { sql } = await import("drizzle-orm");
    const avatar = await db.all(sql`
      SELECT id FROM members WHERE owner_key = ${scope} AND avatar_blob_key = ${key} LIMIT 1`);
    if (avatar.length > 0) return true;
    const pattern = `%${key.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const att = await db.all(sql`
      SELECT id FROM messages WHERE owner_key = ${scope}
        AND attachments LIKE ${pattern} ESCAPE '\\' LIMIT 1`);
    return att.length > 0;
  } catch { return false; }
}

await mkdir(BLOB_DIR, { recursive: true });
await initDatabase();

Bun.serve({
  port: PORT,
  hostname: "0.0.0.0",
  // 聊天调用可能等厂商回复几十秒
  idleTimeout: 240,
  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === "/healthz") return Response.json({ ok: true, authMode: AUTH_MODE });
    if (url.pathname === "/actions" && req.method === "POST") return handleAction(req);
    if (url.pathname.startsWith("/blobs/")) {
      const key = url.pathname.slice("/blobs/".length).split("/").map(decodeURIComponent).join("/");
      // 头像/附件是账号私有数据：必须登录，且 key 须属于该账号工作区
      const scope = await sessionScope(req);
      if (!scope || !(await blobBelongsToScope(key, scope))) {
        return new Response("not found", { status: 404 });
      }
      const head = await blobs.head(key);
      if (!head) return new Response("not found", { status: 404 });
      return new Response(Bun.file(blobPath(key)), {
        headers: { "content-type": head.contentType, "cache-control": "private, max-age=86400" },
      });
    }
    if (req.method !== "GET") return new Response("method not allowed", { status: 405 });
    return serveStatic(url.pathname);
  },
});

console.log(`TOMO standalone listening on :${PORT} (AUTH_MODE=${AUTH_MODE}, db=${isSqlite ? "sqlite" : "postgres"})`);
