import { Fragment, memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type TouchEvent as ReactTouchEvent } from "react";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowUp, Check, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, ClipboardPaste, Copy, ExternalLink, Eye, EyeOff, FileText, Folder, FolderInput, FolderOpen, FolderPlus, GripVertical, Hash, History, ImagePlus, Lightbulb, Loader2,
  MessageSquare, PanelLeft, PanelRight, Paperclip, Pencil, PlugZap, Plus, RefreshCw, Search, Settings, SquarePen, Trash2, Users, X, XCircle,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, setSessionToken, type ApiResponse } from "./api";
import { useSpaceViewer } from "@hatch/space-sdk/client";
import { Markdown } from "./markdown";
import { ImageLightbox, previewImage } from "./image-lightbox";
import { DesktopTitleBar } from "./desktop-shell";
import { AsciiOcean } from "./ascii-ocean";
import deepseekIcon from "./assets/icons/deepseek-color.svg";
import openaiIcon from "./assets/icons/openai.svg";
import claudeIcon from "./assets/icons/claude-color.svg";
import geminiIcon from "./assets/icons/gemini-color.svg";
import kimiIcon from "./assets/icons/kimi-color.svg";
import qwenIcon from "./assets/icons/qwen-color.svg";
import chatglmIcon from "./assets/icons/chatglm-color.svg";
import minimaxIcon from "./assets/icons/minimax-color.svg";
import grokIcon from "./assets/icons/grok.svg";
import ollamaIcon from "./assets/icons/ollama.svg";
import codexIcon from "./assets/icons/codex-color.svg";
import traeIcon from "./assets/icons/trae-color.svg";
import workbuddyIcon from "./assets/icons/workbuddy-color.svg";
import opencodeIcon from "./assets/icons/opencode.svg";
import openclawIcon from "./assets/icons/openclaw-color.svg";
import hermesIcon from "./assets/icons/hermesagent.svg";
import piIcon from "./assets/icons/pi.svg";
import antigravityIcon from "./assets/icons/antigravity-color.svg";
import copilotIcon from "./assets/icons/githubcopilot.svg";
import codebuddyIcon from "./assets/icons/codebuddy-color.svg";
import zhipuIcon from "./assets/icons/zhipu-color.svg";
import wenxinIcon from "./assets/icons/wenxin-color.svg";
import doubaoIcon from "./assets/icons/doubao-color.svg";
import mimoIcon from "./assets/icons/xiaomimimo.svg";
import longcatIcon from "./assets/icons/longcat-color.svg";
import mistralIcon from "./assets/icons/mistral-color.svg";
import museIcon from "./assets/icons/muse-color.svg";
import openrouterIcon from "./assets/icons/openrouter-color.svg";
import siliconflowIcon from "./assets/icons/siliconcloud-color.svg";
import {
  personaDeepseek, personaKimi, personaGlm, personaGpt, personaWenxin,
  personaQwen, personaDoubao, personaMinimax, personaGrok, personaGemini,
  personaClaude, personaMimo, personaLongcat, personaMistral, personaMuse,
} from "./assets/avatars/personas";

/* AI 虚拟形象（仅聊天 bot）：15 张用户确认的形象图，构建时压到 512px 入 assets。
 * 头像标识存 avatarEmoji 的「persona:<id>」；虚拟形象只在右侧头像按钮里由用户
 * 选择、选中才换 bot 头像，左侧预设列表与预设默认头像保持官方品牌图标不自动换，
 * 工作 agent 不用虚拟形象。 */
const PERSONA_AVATARS: { id: string; name: string; src: string }[] = [
  { id: "deepseek", name: "DeepSeek", src: personaDeepseek },
  { id: "kimi", name: "Kimi", src: personaKimi },
  { id: "glm", name: "GLM", src: personaGlm },
  { id: "gpt", name: "GPT", src: personaGpt },
  { id: "wenxin", name: "文心", src: personaWenxin },
  { id: "qwen", name: "Qwen", src: personaQwen },
  { id: "doubao", name: "豆包", src: personaDoubao },
  { id: "minimax", name: "MiniMax", src: personaMinimax },
  { id: "grok", name: "Grok", src: personaGrok },
  { id: "gemini", name: "Gemini", src: personaGemini },
  { id: "claude", name: "Claude", src: personaClaude },
  { id: "mimo", name: "MiMo", src: personaMimo },
  { id: "longcat", name: "LongCat", src: personaLongcat },
  { id: "mistral", name: "Mistral", src: personaMistral },
  { id: "muse", name: "Muse", src: personaMuse },
];
const PERSONA_BY_ID: Record<string, { id: string; name: string; src: string }> =
  Object.fromEntries(PERSONA_AVATARS.map((p) => [p.id, p]));
/* 聊天预设 id → 对应虚拟形象 id（仅用于切到工作 agent 时把已选形象换回品牌图标，
 * 不做默认映射：预设默认头像不自动换虚拟形象） */
const PRESET_PERSONA: Record<string, string> = {
  deepseek: "deepseek", openai: "gpt", claude: "claude", gemini: "gemini",
  kimi: "kimi", qwen: "qwen", glm: "glm", minimax: "minimax", grok: "grok",
  wenxin: "wenxin", doubao: "doubao", mimo: "mimo", longcat: "longcat",
  mistral: "mistral", muse: "muse",
};
/** 聊天 bot 当前该显示的虚拟形象：只认用户在选择器里明确选的 persona:<id>；
 * 品牌默认头像、手动 emoji、上传图、工作 agent 都不走这里。 */
function resolvePersona(m: Member): string | null {
  if (m.agentType !== "chat") return null;
  if (!m.avatarEmoji.startsWith("persona:")) return null;
  const id = m.avatarEmoji.slice(8);
  return PERSONA_BY_ID[id] ? id : null;
}
const PersonaMark = memo(function PersonaMark({ id, size = 34 }: { id: string; size?: number }) {
  const persona = PERSONA_BY_ID[id];
  if (!persona) return null;
  return (
    <span className="inline-flex flex-none items-center justify-center overflow-hidden bg-white select-none"
      style={{
        width: size, height: size, minWidth: size, minHeight: size,
        maxWidth: size, maxHeight: size, aspectRatio: "1 / 1", flex: "0 0 auto",
        borderRadius: Math.max(4, Math.round(size * 0.28)),
        boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)",
      }} aria-hidden="true">
      <img src={persona.src} alt="" draggable={false} loading="lazy" decoding="async"
        width={size} height={size} className="block h-full w-full object-cover object-center" />
    </span>
  );
});


const FIELDS = actionFields<typeof Actions>();
type State = ApiResponse<typeof api, "getState">;
type Member = State["members"][number];
type BotFolder = State["folders"][number];
type Msg = ApiResponse<typeof api, "getMessages">["messages"][number];

/* localStorage 落盘防抖：滑杆/拖宽度/输入栏配置连续变化时只写最后一次，
 * 不在每一帧同步写存储卡主线程。 */
const persistTimers = new Map<string, number>();
function schedulePersist(key: string, value: string) {
  const old = persistTimers.get(key);
  if (old !== undefined) window.clearTimeout(old);
  persistTimers.set(key, window.setTimeout(() => {
    persistTimers.delete(key);
    try { localStorage.setItem(key, value); } catch { /* 存不下就仅本次生效 */ }
  }, 300));
}

/* 本地缓存最近会话：元数据 + 上次打开页签的最近一页消息存 localStorage，
 * 下次打开先用缓存秒开渲染、后台再拉最新（initialDataUpdatedAt=0 立即过期）。
 * 头像/附件的 blob URL 可能过期，缓存前剥掉，拉到新数据后自动补上。 */
const META_CACHE_KEY = "ai-team-cache-meta";
const MSG_CACHE_KEY = "ai-team-cache-messages";
function readMetaCache(): State | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(META_CACHE_KEY) ?? "null") as State | null;
    if (!v || !Array.isArray(v.members) || !Array.isArray(v.rooms) || !Array.isArray(v.conversations)) return undefined;
    // 旧缓存没有 folders/folderId，补默认值秒开，后台拉到新数据再覆盖
    return {
      ...v,
      viewer: { isOwner: false, canUse: false, name: null, mode: "guest" as const, username: null, isAdmin: false },
      folders: Array.isArray(v.folders) ? v.folders : [],
      members: v.members.map((m) => ({
        ...m, folderId: m.folderId ?? null,
        personaPreset: m.personaPreset ?? "", speakingStyle: m.speakingStyle ?? "",
        personaCustom: m.personaCustom ?? "", workDuties: m.workDuties ?? "",
        workStyle: m.workStyle ?? "", workCustom: m.workCustom ?? "",
        keyProvider: m.keyProvider ?? "",
        configured: m.configured ?? m.connectionStatus === "connected",
        missing: Array.isArray(m.missing) ? m.missing : [],
      })),
    };
  } catch { return undefined; }
}
function writeMetaCache(meta: State) {
  schedulePersist(META_CACHE_KEY, JSON.stringify({
    ...meta,
    viewer: { isOwner: false, canUse: false, name: null, mode: "guest" as const, username: null, isAdmin: false },
    // 配置字段不落本地缓存（endpoint/命令/目录/说明/Key 存在标记），秒开靠 configured/missing
    members: meta.members.map((m) => ({
      ...m, avatarUrl: null, endpoint: "", command: "", workdir: "",
      machine: "" as const, accessNote: "", hasApiKey: false, keyProvider: "", usagePercent: null,
      personaPreset: "", speakingStyle: "", personaCustom: "",
      workDuties: "", workStyle: "", workCustom: "",
    })),
  }));
}
type MsgCache = { tab: string; messages: Msg[]; hasMore: boolean };
function readMsgCache(tab: string): { pages: { messages: Msg[]; hasMore: boolean }[]; pageParams: (number | null)[] } | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(MSG_CACHE_KEY) ?? "null") as MsgCache | null;
    if (!v || v.tab !== tab || !Array.isArray(v.messages)) return undefined;
    return { pages: [{ messages: v.messages, hasMore: !!v.hasMore }], pageParams: [null] };
  } catch { return undefined; }
}
function writeMsgCache(tab: string, page: { messages: Msg[]; hasMore: boolean }) {
  schedulePersist(MSG_CACHE_KEY, JSON.stringify({
    tab, hasMore: page.hasMore,
    messages: page.messages.map((m) => ({
      ...m,
      attachments: m.attachments.map((a) => ({ ...a, imageUrl: null, thumbUrl: null })),
    })),
  } satisfies MsgCache));
}
type Conversation = State["conversations"][number];
type Room = State["rooms"][number];
// "none" = 暂时没有打开的页签（全关/首次进入的过渡态，随即默认展开第一个 bot 的聊天；
// 没有 bot 时才停在空状态）
type Tab = `room:${number}` | `conv:${number}` | `landing:${number}` | "none";
type Theme = "dark" | "light";
type Appearance = Theme | "system";
const THEME_KEY = "ai-team-theme";
const SETTINGS_KEY = "ai-team-settings";
/* 状态栏/安全区跟随主题：同步 meta theme-color（浏览器/PWA 顶栏），并通知
 * 安卓壳注入的 window.TomoAndroid.setTheme(isDark) 刷状态栏底色与图标明暗
 * （深色主题深色栏+浅色图标，浅色主题浅色栏+深色图标）；壳不存在
 * （普通浏览器/Muse 空间）时容错跳过。颜色与 theme.css 的 --bg 一致。
 * index.html 预绘制阶段已先同步一次，这里覆盖挂载确认与每次主题切换。 */
function syncThemeChrome(next: Theme) {
  try {
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.name = "theme-color";
      document.head.appendChild(meta);
    }
    meta.content = next === "dark" ? "#08090c" : "#f3f3f3";
  } catch { /* meta 写不进不影响界面 */ }
  try {
    const shell = (window as unknown as {
      TomoAndroid?: { setTheme?: (isDark: boolean) => void };
    }).TomoAndroid;
    shell?.setTheme?.(next === "dark");
  } catch { /* 壳未注入或调用失败不影响网页 */ }
}
// 自定义壁纸图片（压缩后的 dataURL）单独存，避免撑大 settings JSON
const WALLPAPER_IMG_KEY = "ai-team-wallpaper-img";
type WallpaperId = "none" | "ocean" | "dusk" | "forest" | "amber" | "rose" | "graphite" | "custom";
type AccentId = "neutral" | "ocean" | "violet";
type AppSettings = {
  appearance: Appearance;
  defaultEffort: Effort;
  defaultBotId: number | null;
  sidebarDefault: "expanded" | "collapsed";
  sendKey: "enter" | "ctrl-enter";
  fontSize: 13 | 14 | 16;
  // 个性化
  wallpaper: WallpaperId;
  wallpaperOpacity: number; // 10–100
  wallpaperBlur: number; // 0–24 px
  sidebarOpacity: number; // 40–100，<100 时侧边栏毛玻璃
  accent: AccentId;
  density: "cozy" | "compact";
  bubbleRadius: "small" | "medium" | "large";
  uiScale: 90 | 100 | 110 | 125; // 界面缩放 %
  userName: string; // 落地页问候里的名字，默认空白（不预填任何人的名字）；空 = 问候不带名字
  // 布局状态也存服务端，刷新/换设备不丢（旧 prefs 没有这些字段时用默认）
  leftWidth: number; rightWidth: number;
  botsSectionOpen: boolean; roomSectionOpen: boolean;
};
const DEFAULT_SETTINGS: AppSettings = {
  appearance: "system", defaultEffort: "off", defaultBotId: null,
  sidebarDefault: "expanded", sendKey: "enter", fontSize: 14,
  wallpaper: "none", wallpaperOpacity: 70, wallpaperBlur: 0,
  sidebarOpacity: 100, accent: "neutral", density: "cozy", bubbleRadius: "medium", uiScale: 100,
  userName: "", leftWidth: 288, rightWidth: 300, botsSectionOpen: true, roomSectionOpen: true,
};
/** 把本地/服务端读到的设置逐项校验成完整 AppSettings，坏值回退默认。 */
function normalizeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  if (!raw) return { ...DEFAULT_SETTINGS };
  const num = (v: unknown, lo: number, hi: number, dflt: number) =>
    typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : dflt;
  return {
    appearance: raw.appearance === "dark" || raw.appearance === "light" ? raw.appearance : "system",
    defaultEffort: ["off", "low", "medium", "high"].includes(raw.defaultEffort ?? "") ? raw.defaultEffort as Effort : "off",
    defaultBotId: typeof raw.defaultBotId === "number" ? raw.defaultBotId : null,
    sidebarDefault: raw.sidebarDefault === "collapsed" ? "collapsed" : "expanded",
    sendKey: raw.sendKey === "ctrl-enter" ? "ctrl-enter" : "enter",
    fontSize: raw.fontSize === 13 || raw.fontSize === 16 ? raw.fontSize : 14,
    wallpaper: ["ocean", "dusk", "forest", "amber", "rose", "graphite", "custom"].includes(raw.wallpaper ?? "")
      ? raw.wallpaper as WallpaperId : "none",
    wallpaperOpacity: num(raw.wallpaperOpacity, 10, 100, 70),
    wallpaperBlur: num(raw.wallpaperBlur, 0, 24, 0),
    sidebarOpacity: num(raw.sidebarOpacity, 40, 100, 100),
    accent: raw.accent === "ocean" || raw.accent === "violet" ? raw.accent : "neutral",
    density: raw.density === "compact" ? "compact" : "cozy",
    bubbleRadius: raw.bubbleRadius === "small" || raw.bubbleRadius === "large" ? raw.bubbleRadius : "medium",
    uiScale: raw.uiScale === 90 || raw.uiScale === 110 || raw.uiScale === 125 ? raw.uiScale : 100,
    userName: typeof raw.userName === "string" ? raw.userName.slice(0, 16) : "",
    leftWidth: num(raw.leftWidth, 220, 420, 288),
    rightWidth: num(raw.rightWidth, 240, 440, 300),
    botsSectionOpen: raw.botsSectionOpen !== false,
    roomSectionOpen: raw.roomSectionOpen !== false,
  };
}
/* 设置以服务端为准持久保存（settings 表）；localStorage 只作首屏秒开缓存与旧数据迁移来源，
 * 沙箱 iframe 里 localStorage 被清/换源也不会丢设置。 */
function loadSettings(): AppSettings {
  const fallback = { ...DEFAULT_SETTINGS };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "null") as Partial<AppSettings> | null;
    if (!raw) {
      const t = localStorage.getItem(THEME_KEY);
      if (t === "dark" || t === "light") fallback.appearance = t;
      if (localStorage.getItem("ai-team-left-collapsed") === "1") fallback.sidebarDefault = "collapsed";
      return fallback;
    }
    return normalizeSettings(raw);
  } catch { return fallback; }
}
function hasLocalSettings(): boolean {
  try { return localStorage.getItem(SETTINGS_KEY) !== null; } catch { return false; }
}

/* 落地页问候：标题按时段 + 通用句随机轮换，小字随 bot 名变。
 * 每次进来（刷新/切 bot/回到落地页）换一条，且不与上一次连续重复：
 * 上次抽中的下标存 localStorage，下次抽取时避开。标题池顺序固定
 * （通用 12 条在前、时段 3 条在后，各时段条数一致），避开下标即避开原文。 */
function greetingPools(userName: string, botName: string): { titles: string[]; subtitles: string[] } {
  // 没填名字就用无名版问候，不预填任何人的名字；条数与带名版一致（下标避重逻辑不变）
  const u = userName.trim();
  const pre = u ? `${u}，` : "";
  const suf = u ? `，${u}` : "";
  const b = botName;
  const hour = new Date().getHours();
  const period = hour >= 5 && hour < 9 ? [`${pre}早上好`, `早${suf}`, `${pre}新的一天`]
    : hour >= 9 && hour < 12 ? [`${pre}上午好`, u ? `上午好${suf}` : "上午好，开始吧", `${pre}上午想做点什么`]
    : hour >= 12 && hour < 14 ? [`${pre}中午好`, u ? `中午好${suf}` : "中午好，慢慢来", `${pre}歇一会儿再聊`]
    : hour >= 14 && hour < 18 ? [`${pre}下午好`, u ? `下午好${suf}` : "下午好，继续", `${pre}下午推进哪一件`]
    : hour >= 18 && hour < 23 ? [`${pre}晚上好`, u ? `晚上好${suf}` : "晚上好，慢慢聊", `${pre}今晚聊点什么`]
    : [`${pre}还没睡`, `夜深了${suf}`, `${pre}这么晚还有事`];
  return {
    titles: [
      "今天聊点什么？",
      `${pre}今天要干什么活`,
      `${pre}想聊点什么`,
      `来了${suf}`,
      `${pre}从哪儿开始`,
      "今天想推进什么？",
      `${pre}有事尽管说`,
      `${pre}今天有什么想法`,
      "有什么要处理的？",
      `${pre}坐，慢慢说`,
      "今天先做哪一件？",
      `${pre}我在这儿`,
      ...period,
    ],
    subtitles: [
      `一个想法、半句话、一段粘贴——剩下交给 ${b}`,
      `不用想清楚再开口，${b} 跟着你的思路走`,
      `把问题丢过来，${b} 陪你拆开看`,
      `一句话也行，一大段也行，${b} 都接得住`,
      `先说个开头，剩下的和 ${b} 一起想`,
      `想到哪说到哪，${b} 帮你理出头绪`,
      "代码、文字、乱糟糟的想法——都往这儿放",
      `不用组织语言，${b} 听得懂`,
      `今天的活，交给 ${b} 一起干`,
      `有个念头就说出来，${b} 帮你往下推`,
      `贴过来就行，${b} 先看一遍`,
      `慢慢说，${b} 在听`,
      `问题越具体，${b} 答得越准；不具体也没关系`,
      "先聊起来，答案在路上",
    ],
  };
}
type GreetingPick = { titleIdx: number; subIdx: number };
const GREETING_KEY = "ai-team-last-greeting";
const GREETING_TITLE_COUNT = 15; // 与 greetingPools 标题池条数一致（通用 12 + 时段 3）
const GREETING_SUB_COUNT = 14;
/** 在 [0,count) 里随机抽一个不等于 avoid 的下标（avoid 无效时任意抽）。 */
function pickIndexAvoiding(count: number, avoid: number): number {
  if (count <= 1) return 0;
  let idx = Math.floor(Math.random() * count);
  if (idx === avoid) idx = (idx + 1 + Math.floor(Math.random() * (count - 1))) % count;
  return idx;
}
function storeGreetingPick(pick: GreetingPick) {
  try { localStorage.setItem(GREETING_KEY, JSON.stringify(pick)); } catch { /* 存不下就只保证本次内不重复 */ }
}
/** 首次进入抽一条，避开上次打开时那条。 */
function initialGreetingPick(): GreetingPick {
  let last: Partial<GreetingPick> = {};
  try { last = JSON.parse(localStorage.getItem(GREETING_KEY) ?? "{}") as Partial<GreetingPick>; } catch { /* 坏值当没有 */ }
  const pick = {
    titleIdx: pickIndexAvoiding(GREETING_TITLE_COUNT, typeof last.titleIdx === "number" ? last.titleIdx : -1),
    subIdx: pickIndexAvoiding(GREETING_SUB_COUNT, typeof last.subIdx === "number" ? last.subIdx : -1),
  };
  storeGreetingPick(pick);
  return pick;
}
/** 切 bot / 回到落地页时换一条，避开当前这条。 */
function nextGreetingPick(cur: GreetingPick): GreetingPick {
  const pick = {
    titleIdx: pickIndexAvoiding(GREETING_TITLE_COUNT, cur.titleIdx),
    subIdx: pickIndexAvoiding(GREETING_SUB_COUNT, cur.subIdx),
  };
  storeGreetingPick(pick);
  return pick;
}

/* 预设壁纸：纯 CSS 渐变（深海蓝/暮紫/森绿/暖阳/粉霞/石墨），双主题各一套，
 * 铺在整个窗口底层，聊天区直接透出，侧边栏调透明度时成毛玻璃。 */
const WALLPAPER_PRESETS: { id: Exclude<WallpaperId, "none" | "custom">; name: string; dark: string; light: string }[] = [
  { id: "ocean", name: "深海",
    dark: "radial-gradient(120% 90% at 85% -10%, rgba(56,150,210,0.55) 0%, transparent 55%), linear-gradient(165deg, #03101d 0%, #07293f 52%, #0a3a56 100%)",
    light: "radial-gradient(120% 90% at 85% -10%, rgba(125,190,240,0.85) 0%, transparent 55%), linear-gradient(165deg, #eef6fd 0%, #cfe7f8 55%, #a9d2f0 100%)" },
  { id: "dusk", name: "暮紫",
    dark: "radial-gradient(120% 90% at 15% -10%, rgba(167,139,250,0.5) 0%, transparent 55%), linear-gradient(165deg, #12081f 0%, #241040 52%, #3b1d63 100%)",
    light: "radial-gradient(120% 90% at 15% -10%, rgba(196,181,253,0.9) 0%, transparent 55%), linear-gradient(165deg, #f4efff 0%, #e2d4fb 55%, #c9aef5 100%)" },
  { id: "forest", name: "森绿",
    dark: "radial-gradient(120% 90% at 85% -10%, rgba(52,199,123,0.42) 0%, transparent 55%), linear-gradient(165deg, #04150d 0%, #0a2e1c 52%, #11452c 100%)",
    light: "radial-gradient(120% 90% at 85% -10%, rgba(134,239,172,0.85) 0%, transparent 55%), linear-gradient(165deg, #ecf7ee 0%, #cdeed6 55%, #a5dcb4 100%)" },
  { id: "amber", name: "暖阳",
    dark: "radial-gradient(120% 90% at 50% -15%, rgba(245,158,11,0.45) 0%, transparent 55%), linear-gradient(165deg, #1a0f02 0%, #3a2205 52%, #5c3608 100%)",
    light: "radial-gradient(120% 90% at 50% -15%, rgba(252,211,77,0.9) 0%, transparent 55%), linear-gradient(165deg, #fdf3e3 0%, #fbe3ba 55%, #f6cd8a 100%)" },
  { id: "rose", name: "粉霞",
    dark: "radial-gradient(120% 90% at 15% -10%, rgba(244,114,182,0.42) 0%, transparent 55%), linear-gradient(165deg, #1c0714 0%, #3d0f2a 52%, #5c1740 100%)",
    light: "radial-gradient(120% 90% at 15% -10%, rgba(249,168,212,0.85) 0%, transparent 55%), linear-gradient(165deg, #fdf0f5 0%, #fbd9e6 55%, #f6b8d0 100%)" },
  { id: "graphite", name: "石墨",
    dark: "radial-gradient(120% 90% at 85% -10%, rgba(161,161,170,0.35) 0%, transparent 55%), linear-gradient(165deg, #0a0a0c 0%, #17181d 52%, #23242b 100%)",
    light: "radial-gradient(120% 90% at 85% -10%, rgba(212,212,216,0.9) 0%, transparent 55%), linear-gradient(165deg, #f4f4f5 0%, #e4e4e7 55%, #d4d4d8 100%)" },
];
/* 强调色：中性（默认黑白灰）/ 深海蓝 / 紫。覆盖 --accent 与主按钮色，
 * 发送键、保存按钮、勾选圆圈、光标、用户气泡底色随之变。 */
const ACCENT_VARS: Record<Exclude<AccentId, "neutral">, Record<Theme, Record<string, string>>> = {
  ocean: {
    dark: { "--accent": "#4aa3df", "--accent-soft": "rgba(74,163,223,0.16)", "--btn-bg": "#1d6fb8", "--btn-hover": "#2583d4", "--btn-text": "#ffffff" },
    light: { "--accent": "#0a4d8c", "--accent-soft": "rgba(10,77,140,0.1)", "--btn-bg": "#0a4d8c", "--btn-hover": "#0d5fae", "--btn-text": "#ffffff" },
  },
  violet: {
    dark: { "--accent": "#a78bfa", "--accent-soft": "rgba(167,139,250,0.16)", "--btn-bg": "#7c3aed", "--btn-hover": "#8b4ff5", "--btn-text": "#ffffff" },
    light: { "--accent": "#7c3aed", "--accent-soft": "rgba(124,58,237,0.1)", "--btn-bg": "#7c3aed", "--btn-hover": "#6d28d9", "--btn-text": "#ffffff" },
  },
};

const AVATAR_COLORS = ["#334155", "#134e4a", "#713f12", "#4c1d95", "#831843", "#0c4a6e", "#14532d", "#7c2d12", "#1e3a8a", "#581c87"];
// 能当 bot 用的成员：非主人，或主人位已被配成聊天 AI（如 moby）——后者同样进房间/单聊/模型列表
const isBot = (m: Member) => m.kind !== "owner" || m.agentType === "chat";
/* bot 是否配置好（与服务端同一判定）：聊天 AI 缺 baseURL/模型/Key（本地 Ollama 可无 Key）、
 * 工作 agent 缺启动命令、手动成员没有接入方式，都算未配置——未配置不能加入房间/群聊。 */
// 服务端判定（只读身份拿不到配置字段，界面只看 configured/missing）
const missingConfig = (m: Member): string[] => m.missing ?? [];
const botConfigured = (m: Member) => m.configured === true;
const missingText = (m: Member) =>
  m.agentType === "manual" ? "手动成员没有接入 AI"
  : missingConfig(m).length > 0 ? `差：${missingConfig(m).join("、")}` : "还没配置好";

/* 本地 Ollama 浏览器直连：localhost 指空间服务器、服务端够不到用户电脑，
 * 改由浏览器直接 fetch 本机 Ollama（拉模型/测试/聊天都走这条），无需 Key。 */
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);
function localBase(endpoint: string): string | null {
  try {
    const u = new URL(endpoint.trim());
    if (!LOOPBACK_HOSTS.has(u.hostname.toLowerCase())) return null;
    let path = u.pathname.replace(/\/+$/, "");
    if (path.endsWith("/chat/completions")) path = path.slice(0, -"/chat/completions".length);
    return `${u.origin}${path}`;
  } catch { return null; }
}
const isLocalLoopback = (endpoint: string) => localBase(endpoint) !== null;
const LOCAL_GUIDANCE =
  "浏览器也连不上你电脑的 Ollama。先确认 Ollama 已启动；还不行就设置 OLLAMA_ORIGINS=*（局域网访问再加 OLLAMA_HOST=0.0.0.0）后重启 Ollama，或把 baseURL 换成电脑局域网 IP:11434/v1、内网穿透的 https 地址。";
async function localFetch(endpoint: string, suffix: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const base = localBase(endpoint);
  if (!base) throw new Error("不是本机地址");
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    // targetAddressSpace 声明访问回环地址，满足 Chrome 私有网络访问预检
    return await fetch(`${base}${suffix}`, {
      ...init, signal: controller.signal, targetAddressSpace: "loopback",
    } as RequestInit);
  } finally { window.clearTimeout(timer); }
}
async function browserFetchModels(endpoint: string): Promise<string[]> {
  const res = await localFetch(endpoint, "/models", { method: "GET" }, 6000);
  if (!res.ok) throw new Error(`Ollama 返回 ${res.status}`);
  const parsed = await res.json() as { data?: { id?: unknown }[] };
  const models = (parsed.data ?? [])
    .map((x) => (typeof x.id === "string" ? x.id : ""))
    .filter(Boolean);
  if (models.length === 0) throw new Error("本机 Ollama 还没拉过模型，先 ollama pull 一个");
  return [...new Set(models)].slice(0, 200);
}
type LocalTurn = { role: "system" | "user" | "assistant"; content: string };
async function browserChat(
  endpoint: string, model: string, turns: LocalTurn[],
): Promise<{ text: string; promptTokens: number; completionTokens: number }> {
  const res = await localFetch(endpoint, "/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, messages: turns, stream: false }),
  }, 180000);
  const bodyText = await res.text().catch(() => "");
  if (!res.ok) throw new Error(`Ollama 返回 ${res.status}${bodyText ? `：${bodyText.slice(0, 120)}` : ""}`);
  const parsed = JSON.parse(bodyText) as {
    choices?: { message?: { content?: string } }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  const text = (parsed.choices?.[0]?.message?.content ?? "")
    .replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!text) throw new Error("本机模型返回了空回复，换个模型试试");
  return {
    text: text.slice(0, 8000),
    promptTokens: parsed.usage?.prompt_tokens ?? 0,
    completionTokens: parsed.usage?.completion_tokens ?? 0,
  };
}
const connLabel = (m: Member) => m.connectionStatus === "connected" ? "已接入" : m.connectionStatus === "manual" ? "手动" : "待接入";
const accessLabel = (m: Member) =>
  m.agentType === "work" ? (m.command || "CLI agent") :
  m.agentType === "chat" ? (m.accessType === "vendor" ? "厂商 API" : m.accessType === "local" ? "本地 Ollama" : "手动无接口") : "手动";

/** 服务端校验原文偶尔是英文（如 Avatar emoji: Must be 8 characters or fewer），转成人话中文再显示。 */
function localizeError(e: unknown): string {
  const raw = e instanceof Error ? e.message : "";
  if (!raw) return "操作失败，请重试";
  const fieldNames: Record<string, string> = {
    "Avatar emoji": "头像", "Avatar color": "头像底色", Name: "名称", Role: "角色",
    Description: "说明", Endpoint: "baseURL", Model: "模型名", "Api key": "API Key",
    Command: "启动命令", Workdir: "工作目录", "Access note": "接入说明", Title: "名称", Content: "消息",
  };
  return raw.split("\n").map((line) => {
    const m = line.match(/^([^:]+): Must be (\d+) characters or fewer\.?$/);
    if (m) return `${fieldNames[m[1] ?? ""] ?? "内容"}太长（最多 ${m[2]} 字）`;
    if (/is required\.?$/.test(line)) return "有必填项没填，检查一下标红的地方";
    return line;
  }).join("；");
}

function relTime(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "刚刚";
  if (min < 60) return `${min}m`;
  const h = Math.floor(min / 60);
  return h < 24 ? `${h}h` : `${Math.floor(h / 24)}d`;
}

/* 全局搜索结果片段：命中词标出来（大小写不敏感，多处都标） */
function highlightSnippet(text: string, query: string): ReactNode {
  const q = query.trim();
  if (!q) return text;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: ReactNode[] = [];
  let i = 0;
  for (;;) {
    const idx = lower.indexOf(needle, i);
    if (idx < 0) { parts.push(text.slice(i)); break; }
    if (idx > i) parts.push(text.slice(i, idx));
    parts.push(<mark key={idx} className="search-mark">{text.slice(idx, idx + q.length)}</mark>);
    i = idx + q.length;
  }
  return parts;
}

/* 房间历史日期标签：今天/昨天/M月d日 周X（跨年带年份） */
function dayLabel(date: string): string {
  const [y = 1970, m = 1, d = 1] = date.split("-").map(Number);
  const day = new Date(y, m - 1, d);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
  if (diff === 0) return "今天";
  if (diff === 1) return "昨天";
  const week = "日一二三四五六"[day.getDay()] ?? "";
  return `${y !== today.getFullYear() ? `${y}年` : ""}${m}月${d}日 周${week}`;
}
function msgDateTime(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const sameDay = d.toDateString() === today.toDateString();
  const time = d.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
  return sameDay ? time : `${d.getMonth() + 1}月${d.getDate()}日 ${time}`;
}

/* 头像固定像素盒：外层尺寸只由 size 决定（min/max/aspect 全锁、flex 不伸缩），
 * 内层 overflow-hidden 圆角裁剪，上传图 absolute 铺满 + object-cover 居中裁，
 * 任意原图比例都不会撑动布局，切换 bot 不跳版。在线点绝对定位不占位。 */
/* memo：轮询/打字整页重渲染时头像不跟着重画（member 对象靠 React Query
 * structural sharing 保持引用稳定，没变就不重渲染） */
/* dimmed = 明确余额不足/欠费：头像灰化降透明、状态点变灰（左栏与底栏用）。
 * 无法查询（无余额接口，如通义积分制）≠不可用：能接通就不灰、状态点保持绿。 */
const Avatar = memo(function Avatar({ member, size = 36, showDot = true, dimmed = false }: { member?: Member; size?: number; showDot?: boolean; dimmed?: boolean }) {
  const color = member?.avatarColor || (member ? AVATAR_COLORS[member.id % AVATAR_COLORS.length] : "#3f3f46");
  const persona = member && !member.avatarUrl ? resolvePersona(member) : null;
  const brand = member && !member.avatarUrl && !persona ? resolveBrand(member) : null;
  const dot = Math.min(12, Math.max(6, Math.round(size * 0.28)));
  return (
    <span className="relative inline-block flex-none select-none"
      style={{
        width: size, height: size, minWidth: size, minHeight: size,
        maxWidth: size, maxHeight: size, aspectRatio: "1 / 1", flex: "0 0 auto",
      }} aria-hidden="true">
      <span className="absolute inset-0 flex items-center justify-center overflow-hidden font-semibold whitespace-nowrap text-white"
        style={{
          borderRadius: Math.max(4, Math.round(size * 0.28)),
          filter: dimmed ? "grayscale(1)" : undefined, opacity: dimmed ? 0.45 : undefined,
          background: brand || persona ? "transparent" : color, letterSpacing: "-0.02em", lineHeight: 1,
          fontSize: size * (member?.avatarEmoji && !brand && !persona ? (member.avatarEmoji.length > 1 ? 0.36 : 0.55) : 0.4),
        }}>
        {member?.avatarUrl
          ? <img src={member.avatarUrl} alt="" width={size} height={size} draggable={false} decoding="async"
              className="absolute inset-0 block h-full w-full object-cover object-center" />
          : persona
            ? <PersonaMark id={persona} size={size} />
            : brand
              ? <BrandMark id={brand} size={size} />
              : member?.avatarEmoji && !member.avatarEmoji.startsWith("brand:") && !member.avatarEmoji.startsWith("persona:")
                ? member.avatarEmoji
                : (member?.name ?? "?").slice(0, 1)}
      </span>
      {member && showDot && (
        <span className="absolute z-10 rounded-full border-[var(--panel)]"
          style={{
            width: dot, height: dot, right: -2, bottom: -2,
            borderWidth: size >= 40 ? 2 : 1.5, borderStyle: "solid",
            background: !dimmed && member.connectionStatus === "connected" ? "#22c55e" : "#52525b", color: "#22c55e",
          }} />
      )}
    </span>
  );
});

/* 房间头像：成员头像原样拼合（不改图像内容，只缩放错位叠放），外盒与 bot 头像同尺寸。
 * 2 个一前一后错位，3 个左右后 + 前中三方向，4 个上下左右四象限，
 * 5+ 前 3 象限 + 第 4 象限显示 +N。拼合小图不带在线点，tile 间用面板色描边分隔。 */
const memberAvatarEq = (a: Member | undefined, b: Member | undefined) =>
  a === b || (!!a && !!b && a.id === b.id && a.name === b.name && a.agentType === b.agentType
    && a.avatarUrl === b.avatarUrl && a.avatarEmoji === b.avatarEmoji
    && a.avatarColor === b.avatarColor && a.connectionStatus === b.connectionStatus);
const RoomAvatar = memo(function RoomAvatar({ members, size = 36 }: { members: Member[]; size?: number }) {
  const box: CSSProperties = {
    width: size, height: size, minWidth: size, minHeight: size,
    maxWidth: size, maxHeight: size, aspectRatio: "1 / 1", flex: "0 0 auto",
  };
  const radius = Math.max(4, Math.round(size * 0.28));
  if (members.length === 0) return (
    <span className="relative inline-flex flex-none items-center justify-center bg-[var(--surface-alt)] text-[var(--faint)]"
      style={{ ...box, borderRadius: radius }} aria-hidden="true">
      <Hash size={Math.round(size * 0.5)} />
    </span>
  );
  if (members.length === 1) return <Avatar member={members[0]} size={size} showDot={false} />;
  type Tile = { m?: Member; label?: string; x: number; y: number; s: number; z: number };
  let tiles: Tile[];
  if (members.length === 2) {
    const s = Math.round(size * 0.72);
    tiles = [
      { m: members[0], x: 0, y: 0, s, z: 1 },
      { m: members[1], x: size - s, y: size - s, s, z: 2 },
    ];
  } else if (members.length === 3) {
    const back = Math.round(size * 0.6);
    const front = Math.round(size * 0.66);
    const backY = Math.round(size * 0.04);
    tiles = [
      { m: members[0], x: 0, y: backY, s: back, z: 1 },
      { m: members[1], x: size - back, y: backY, s: back, z: 1 },
      { m: members[2], x: Math.round((size - front) / 2), y: size - front, s: front, z: 2 },
    ];
  } else {
    const s = Math.round(size * 0.54);
    const o = size - s;
    const pos: [number, number][] = [[0, 0], [o, 0], [0, o], [o, o]];
    tiles = pos.map(([x, y], i) => (i < 3 || members.length === 4
      ? { m: members[i], x, y, s, z: 1 }
      : { label: `+${members.length - 3}`, x, y, s, z: 1 }));
  }
  return (
    <span className="relative inline-block flex-none select-none" style={box} aria-hidden="true">
      {tiles.map((t, i) => (
        <span key={i} className="absolute"
          style={{
            left: t.x, top: t.y, zIndex: t.z,
            borderRadius: Math.max(3, Math.round(t.s * 0.28)),
            boxShadow: "0 0 0 1.5px var(--panel), 0 1px 3px rgba(0,0,0,0.25)",
          }}>
          {t.m
            ? <Avatar member={t.m} size={t.s} showDot={false} />
            : (
              <span className="flex items-center justify-center bg-[var(--surface-alt)] font-semibold whitespace-nowrap text-[var(--dim)]"
                style={{
                  width: t.s, height: t.s, lineHeight: 1,
                  borderRadius: Math.max(3, Math.round(t.s * 0.28)),
                  fontSize: Math.max(9, Math.round(t.s * 0.42)),
                }}>{t.label}</span>
            )}
        </span>
      ))}
    </span>
  );
}, (prev, next) => prev.size === next.size && prev.members.length === next.members.length
  && prev.members.every((m, i) => memberAvatarEq(m, next.members[i])));

/* ---------- 输入栏：附件 / 模型 / 思考强度 ---------- */
type Effort = "off" | "low" | "medium" | "high";
/* Alma 式四档显示（Off/Low/High/Max）；服务端 id 不变，medium=High、high=Max */
const EFFORTS: { id: Effort; en: string }[] = [
  { id: "off", en: "Off" },
  { id: "low", en: "Low" },
  { id: "medium", en: "High" },
  { id: "high", en: "Max" },
];
/* 推理强度滑杆（参考图：Effort 条，Faster→Smarter，填充白→紫渐变，
 * 最高档整条紫色点阵 + 白色滑块）。GPT 式动效：拖动时填充/滑块连续跟手
 * （不跳档、关过渡），松手吸附到最近档并缓动滑过去；点击/方向键/点档名
 * 同样缓动过渡，填充与滑块同速同曲线不脱节。 */
function EffortSlider({ value, onChange }: { value: Effort; onChange: (e: Effort) => void }) {
  const idx = Math.max(0, EFFORTS.findIndex((e) => e.id === value));
  const frac = idx / (EFFORTS.length - 1);
  const [dragFrac, setDragFrac] = useState<number | null>(null);
  const displayFrac = dragFrac ?? frac;
  const displayIdx = Math.round(displayFrac * (EFFORTS.length - 1));
  const fracAt = (clientX: number, el: HTMLElement) => {
    const r = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - r.left) / r.width));
  };
  const settle = (f: number) => {
    const next = EFFORTS[Math.round(f * (EFFORTS.length - 1))];
    setDragFrac(null);
    if (next && next.id !== value) onChange(next.id);
  };
  const step = (d: number) => {
    const next = EFFORTS[Math.min(EFFORTS.length - 1, Math.max(0, idx + d))];
    if (next) onChange(next.id);
  };
  return (
    <div className="px-3.5 pt-3 pb-3">
      <p className="flex items-baseline gap-2">
        <span className="text-[14px] font-semibold text-[var(--text)]">推理</span>
        <span className={`text-[14px] font-bold transition-colors duration-200 ${displayIdx === EFFORTS.length - 1 ? "text-[var(--effort-purple)]" : "text-[var(--dim)]"}`}>
          {EFFORTS[displayIdx]?.en}
        </span>
      </p>
      <div className="flex items-center justify-between pt-2.5 pb-1.5 text-[11px] text-[var(--faint)]" aria-hidden="true">
        <span>Faster</span><span>Smarter</span>
      </div>
      <div role="slider" tabIndex={0} aria-label="推理强度" aria-valuemin={0} aria-valuemax={EFFORTS.length - 1}
        aria-valuenow={displayIdx} aria-valuetext={EFFORTS[displayIdx]?.en}
        data-max={displayIdx === EFFORTS.length - 1 || undefined}
        data-dragging={dragFrac !== null || undefined}
        style={{ "--frac": displayFrac } as CSSProperties}
        onPointerDown={(e) => { e.preventDefault(); e.currentTarget.focus(); e.currentTarget.setPointerCapture(e.pointerId); setDragFrac(fracAt(e.clientX, e.currentTarget)); }}
        onPointerMove={(e) => { if (dragFrac !== null) setDragFrac(fracAt(e.clientX, e.currentTarget)); }}
        onPointerUp={(e) => { if (dragFrac !== null) settle(fracAt(e.clientX, e.currentTarget)); }}
        onPointerCancel={() => setDragFrac(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); step(1); }
          else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); step(-1); }
          else if (e.key === "Home") { e.preventDefault(); step(-idx); }
          else if (e.key === "End") { e.preventDefault(); step(EFFORTS.length - 1 - idx); }
        }}
        className="effort-track">
        <span className="effort-fill" aria-hidden="true" />
        <span className="effort-dots" aria-hidden="true" />
        <span className="effort-thumb" aria-hidden="true" />
      </div>
      <div className="effort-labels grid grid-cols-4 pt-1.5">
        {EFFORTS.map((e, i) => (
          <button key={e.id} type="button" aria-label={`推理 ${e.en}`} aria-pressed={i === displayIdx}
            onPointerDown={(ev) => ev.preventDefault()} onMouseDown={(ev) => ev.preventDefault()} onClick={() => onChange(e.id)}
            className={`focus-ring-inset no-hover-tint min-h-0 rounded-md py-0.5 text-[11px] transition-colors duration-200 ${i === 0 ? "text-left" : i === EFFORTS.length - 1 ? "text-right" : "text-center"} ${i === displayIdx ? (i === EFFORTS.length - 1 ? "font-bold text-[var(--effort-purple)]" : "font-semibold text-[var(--text)]") : "text-[var(--faint)] hover:text-[var(--dim)]"}`}>
            {e.en}
          </button>
        ))}
      </div>
    </div>
  );
}
type DraftAttachment = {
  id: string; name: string; mime: string; size: number;
  kind: "image" | "text"; preview?: string; imageBase64?: string; thumbBase64?: string; text?: string;
};
const fmtSize = (n: number) => n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

const COMMANDS = [
  { cmd: "/成员", desc: "添加 bot" },
];

/* ---------- 预设库：选中自动填名称 / baseURL / 模型 / 品牌色头像，只需再填 Key ---------- */
type Preset = {
  id: string; name: string; agentType: "chat" | "work";
  accessType?: "vendor" | "local"; endpoint?: string; model?: string; command?: string;
  glyph: string; color: string; hint: string;
  // 聚合服务（OpenRouter/硅基流动）：一把 Key 选多家模型，模型只从 /models 拉、不预置默认模型名
  aggregator?: boolean;
};
/* 与右侧 15 张 AI 虚拟形象一一对齐（顺序/名称一致，2026-12-26 用户要求）：
 * DeepSeek/Kimi/GLM/GPT/文心/Qwen/豆包/MiniMax/Grok/Gemini/Claude/MiMo/
 * LongCat/Mistral/Muse，左侧始终官方品牌图标；其后本地 Ollama 与自定义。
 * 新增 6 家 baseURL/默认模型 2026-12-26 核对官方文档：文心百度千帆 v2、
 * 豆包火山方舟、MiMo 小米、LongCat 美团（OpenAI 格式根 /openai + /v1）、
 * Mistral、Muse Meta Model API。 */
const CHAT_PRESETS: Preset[] = [
  { id: "deepseek", name: "DeepSeek", agentType: "chat", accessType: "vendor", endpoint: "https://api.deepseek.com/v1", model: "deepseek-chat", glyph: "DS", color: "#4d6bfe", hint: "深度求索" },
  { id: "kimi", name: "Kimi", agentType: "chat", accessType: "vendor", endpoint: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k", glyph: "K", color: "#16161a", hint: "月之暗面 Moonshot" },
  { id: "glm", name: "GLM", agentType: "chat", accessType: "vendor", endpoint: "https://open.bigmodel.cn/api/paas/v4", model: "glm-4-plus", glyph: "G", color: "#3859ff", hint: "智谱 AI" },
  { id: "openai", name: "GPT", agentType: "chat", accessType: "vendor", endpoint: "https://api.openai.com/v1", model: "gpt-4o-mini", glyph: "◎", color: "#10a37f", hint: "OpenAI" },
  { id: "wenxin", name: "文心", agentType: "chat", accessType: "vendor", endpoint: "https://qianfan.baidubce.com/v2", model: "ernie-4.5-turbo-128k", glyph: "文", color: "#2932e1", hint: "百度千帆 ERNIE" },
  { id: "qwen", name: "Qwen", agentType: "chat", accessType: "vendor", endpoint: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-plus", glyph: "Q", color: "#6c3df4", hint: "阿里云百炼 · 通义千问" },
  { id: "doubao", name: "豆包", agentType: "chat", accessType: "vendor", endpoint: "https://ark.cn-beijing.volces.com/api/v3", model: "doubao-seed-2-2-turbo-261215", glyph: "豆", color: "#3370ff", hint: "字节火山方舟" },
  { id: "minimax", name: "MiniMax", agentType: "chat", accessType: "vendor", endpoint: "https://api.minimaxi.com/v1", model: "MiniMax-M3", glyph: "M", color: "#e73562", hint: "稀宇科技" },
  { id: "grok", name: "Grok", agentType: "chat", accessType: "vendor", endpoint: "https://api.x.ai/v1", model: "grok-4", glyph: "X", color: "#1f2937", hint: "xAI" },
  { id: "gemini", name: "Gemini", agentType: "chat", accessType: "vendor", endpoint: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-2.5-flash", glyph: "✦", color: "#4285f4", hint: "Google" },
  { id: "claude", name: "Claude", agentType: "chat", accessType: "vendor", endpoint: "https://api.anthropic.com/v1", model: "claude-sonnet-4-5", glyph: "✳", color: "#d97757", hint: "Anthropic" },
  { id: "mimo", name: "MiMo", agentType: "chat", accessType: "vendor", endpoint: "https://api.xiaomimimo.com/v1", model: "mimo-v2.6-flash", glyph: "Mi", color: "#ff6900", hint: "小米" },
  { id: "longcat", name: "LongCat", agentType: "chat", accessType: "vendor", endpoint: "https://api.longcat.chat/openai/v1", model: "LongCat-Flash-Chat", glyph: "LC", color: "#b8860b", hint: "美团" },
  { id: "mistral", name: "Mistral", agentType: "chat", accessType: "vendor", endpoint: "https://api.mistral.ai/v1", model: "mistral-large-latest", glyph: "Ms", color: "#ff7000", hint: "Mistral AI" },
  { id: "muse", name: "Muse", agentType: "chat", accessType: "vendor", endpoint: "https://api.meta.ai/v1", model: "muse-spark-1.3", glyph: "Mu", color: "#0082fb", hint: "Meta Model API" },
  { id: "openrouter", name: "OpenRouter", agentType: "chat", accessType: "vendor", endpoint: "https://openrouter.ai/api/v1", model: "", glyph: "OR", color: "#6467f2", hint: "聚合服务 · 一把 Key 用多家模型", aggregator: true },
  { id: "siliconflow", name: "硅基流动", agentType: "chat", accessType: "vendor", endpoint: "https://api.siliconflow.cn/v1", model: "", glyph: "SF", color: "#7c3aed", hint: "聚合服务 · 一把 Key 用多家模型", aggregator: true },
  { id: "ollama", name: "本地 Ollama", agentType: "chat", accessType: "local", endpoint: "http://localhost:11434/v1", model: "qwen3:8b", glyph: "🦙", color: "#26262b", hint: "本机模型，无需 Key" },
  { id: "custom-chat", name: "自定义聊天 AI", agentType: "chat", accessType: "vendor", endpoint: "", model: "", glyph: "🤖", color: "#334155", hint: "自己填 baseURL" },
];
/* 预设改名前建的 bot（OpenAI/通义千问/智谱 GLM）按旧名仍能匹配到预设 */
const PRESET_NAME_ALIASES: Record<string, string> = {
  openai: "openai", "通义千问": "qwen", "智谱 glm": "glm", "智谱": "glm",
  "文心一言": "wenxin", ernie: "wenxin", doubao: "doubao",
  siliconflow: "siliconflow", siliconcloud: "siliconflow",
};
function findPresetByName(name: string): Preset | undefined {
  const key = name.trim().toLowerCase();
  return [...CHAT_PRESETS, ...WORK_PRESET_LIST].find((x) => x.name.toLowerCase() === key)
    ?? [...CHAT_PRESETS, ...WORK_PRESET_LIST].find((x) => x.id === PRESET_NAME_ALIASES[key]);
}
/* Key 池服务商 = 全部厂商聊天预设（含聚合服务），本地 Ollama 无 Key、自定义单独填。
 * 与服务端 PROVIDERS 注册表一一对应（id/官方 endpoint 一致）。 */
const POOL_PROVIDERS: Preset[] = CHAT_PRESETS.filter(
  (x) => x.accessType === "vendor" && x.id !== "custom-chat" && x.endpoint);
const AGGREGATORS: Preset[] = POOL_PROVIDERS.filter((x) => x.aggregator);
const providerByIdClient = (id: string): Preset | undefined =>
  POOL_PROVIDERS.find((x) => x.id === id);
/** endpoint 属于哪个池服务商（按官方 host 认）：改成镜像/自定义地址就不算，池 Key 不外借。 */
function providerForEndpoint(endpoint: string): Preset | undefined {
  try {
    const raw = endpoint.trim();
    if (!raw) return undefined;
    const url = new URL(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`);
    return POOL_PROVIDERS.find((x) => {
      try { return new URL(x.endpoint ?? "").origin === url.origin; } catch { return false; }
    });
  } catch { return undefined; }
}
const WORK_PRESET_LIST: Preset[] = [
  { id: "claude-code", name: "Claude Code", agentType: "work", command: "claude", glyph: "✳", color: "#d97757", hint: "CLI" },
  { id: "codex", name: "Codex", agentType: "work", command: "codex", glyph: "⬡", color: "#10a37f", hint: "OpenAI CLI" },
  { id: "gemini-cli", name: "Gemini CLI", agentType: "work", command: "gemini", glyph: "✦", color: "#4285f4", hint: "Google CLI" },
  { id: "trae", name: "Trae", agentType: "work", command: "trae", glyph: "T", color: "#0ea5a4", hint: "字节" },
  { id: "deepseek-harness", name: "DeepSeek Harness", agentType: "work", command: "", glyph: "DS", color: "#4d6bfe", hint: "填启动命令" },
  { id: "workbuddy", name: "WorkBuddy", agentType: "work", command: "", glyph: "W", color: "#0f766e", hint: "填启动命令" },
  { id: "claude-desktop", name: "Claude Desktop", agentType: "work", command: "", glyph: "✳", color: "#b45309", hint: "桌面应用" },
  { id: "grok-build", name: "Grok Build", agentType: "work", command: "", glyph: "X", color: "#1f2937", hint: "xAI" },
  { id: "opencode", name: "OpenCode", agentType: "work", command: "opencode", glyph: "▣", color: "#334155", hint: "CLI" },
  { id: "openclaw", name: "OpenClaw", agentType: "work", command: "openclaw", glyph: "🦞", color: "#dc2626", hint: "CLI" },
  { id: "hermes", name: "Hermes", agentType: "work", command: "", glyph: "H", color: "#111827", hint: "填启动命令" },
  { id: "pi", name: "Pi", agentType: "work", command: "pi", glyph: "π", color: "#7c3aed", hint: "CLI" },
  { id: "minimax-code", name: "MiniMax Code", agentType: "work", command: "", glyph: "M", color: "#e73562", hint: "填启动命令" },
  { id: "kimi-code", name: "Kimi Code", agentType: "work", command: "", glyph: "K", color: "#16161a", hint: "填启动命令" },
  { id: "antigravity", name: "Antigravity", agentType: "work", command: "", glyph: "A", color: "#2563eb", hint: "Google" },
  { id: "oh-my-pi", name: "Oh My Pi", agentType: "work", command: "", glyph: "π", color: "#9333ea", hint: "填启动命令" },
  { id: "copilot-cli", name: "GitHub Copilot CLI", agentType: "work", command: "copilot", glyph: "◎", color: "#24292f", hint: "GitHub" },
  { id: "codebuddy", name: "CodeBuddy CLI", agentType: "work", command: "", glyph: "C", color: "#0052d9", hint: "腾讯" },
  { id: "zcode", name: "ZCode", agentType: "work", command: "", glyph: "Z", color: "#0f172a", hint: "填启动命令" },
];
function PresetAvatar({ preset, size = 34 }: { preset: Preset; size?: number }) {
  // 左侧预设列表始终官方品牌图标，虚拟形象只在右侧头像选择器里选
  return <BrandMark id={preset.id} size={size} />;
}

/* ---------- 品牌头像：LobeHub Icons（icons.lobehub.com / @lobehub/icons-static-svg）官方图标，构建时拷入 assets，离线可用 ---------- */
const OLD_GLYPHS = new Set(["DS", "◎", "✳", "✦", "K", "Q", "G", "M", "X", "🦙", "⬡", "T", "W", "▣", "🦞", "H", "π", "A", "C", "Z", "🤖", "文", "豆", "Mi", "LC", "Ms", "Mu", "OR", "SF"]);
const HOST_BRAND: Record<string, string> = {
  "api.deepseek.com": "deepseek", "api.openai.com": "openai", "api.anthropic.com": "claude",
  "generativelanguage.googleapis.com": "gemini", "api.moonshot.cn": "kimi",
  "dashscope.aliyuncs.com": "qwen", "open.bigmodel.cn": "glm", "api.minimaxi.com": "minimax",
  "api.x.ai": "grok", "localhost": "ollama",
  "qianfan.baidubce.com": "wenxin", "ark.cn-beijing.volces.com": "doubao",
  "api.xiaomimimo.com": "mimo", "api.longcat.chat": "longcat",
  "api.mistral.ai": "mistral", "api.meta.ai": "muse",
  "openrouter.ai": "openrouter",
  "api.siliconflow.cn": "siliconflow", "api.siliconflow.com": "siliconflow",
};
/** 成员头像对应的品牌：预设存 brand:<id>；旧版字形头像按名称/baseURL 同步到新版；手动 emoji/上传不覆盖。 */
function resolveBrand(m: Member): string | null {
  if (m.avatarEmoji.startsWith("brand:")) return m.avatarEmoji.slice(6);
  if (!OLD_GLYPHS.has(m.avatarEmoji)) return null;
  const byName = findPresetByName(m.name);
  if (byName) return byName.id;
  try { return HOST_BRAND[new URL(m.endpoint).hostname] ?? null; } catch { return null; }
}

const BRAND_ICONS: Record<string, string> = {
  deepseek: deepseekIcon, "deepseek-harness": deepseekIcon,
  openai: openaiIcon, codex: codexIcon,
  claude: claudeIcon, "claude-code": claudeIcon, "claude-desktop": claudeIcon,
  gemini: geminiIcon, "gemini-cli": geminiIcon,
  kimi: kimiIcon, "kimi-code": kimiIcon,
  qwen: qwenIcon, glm: chatglmIcon, zcode: zhipuIcon,
  minimax: minimaxIcon, "minimax-code": minimaxIcon,
  grok: grokIcon, "grok-build": grokIcon,
  ollama: ollamaIcon, trae: traeIcon, workbuddy: workbuddyIcon,
  opencode: opencodeIcon, openclaw: openclawIcon, hermes: hermesIcon,
  pi: piIcon, "oh-my-pi": piIcon, antigravity: antigravityIcon,
  "copilot-cli": copilotIcon, codebuddy: codebuddyIcon,
  wenxin: wenxinIcon, doubao: doubaoIcon, mimo: mimoIcon,
  longcat: longcatIcon, mistral: mistralIcon, muse: museIcon,
  openrouter: openrouterIcon, siliconflow: siliconflowIcon,
};

const BrandMark = memo(function BrandMark({ id, size = 34 }: { id: string; size?: number }) {
  const src = BRAND_ICONS[id];
  return (
    <span className="inline-flex flex-none items-center justify-center overflow-hidden bg-white select-none"
      style={{
        width: size, height: size, minWidth: size, minHeight: size,
        maxWidth: size, maxHeight: size, aspectRatio: "1 / 1", flex: "0 0 auto",
        borderRadius: Math.max(4, Math.round(size * 0.28)),
        boxShadow: "inset 0 0 0 1px rgba(0,0,0,0.08)",
      }} aria-hidden="true">
      {src
        ? <img src={src} alt="" draggable={false} loading="lazy" decoding="async" width={Math.round(size * 0.74)} height={Math.round(size * 0.74)}
            className="block flex-none object-contain object-center"
            style={{ width: size * 0.74, height: size * 0.74 }} />
        : <span className="leading-none font-semibold whitespace-nowrap text-slate-600" style={{ fontSize: size * 0.42 }}>AI</span>}
    </span>
  );
});

const TEXT_EXTS = [".txt", ".md", ".json", ".csv", ".log", ".py", ".js", ".ts", ".tsx", ".jsx", ".java", ".html", ".css", ".xml", ".yml", ".yaml", ".toml", ".sh", ".sql", ".c", ".cpp", ".h", ".go", ".rs", ".ini", ".env.example"];
function isTextFile(file: File): boolean {
  return file.type.startsWith("text/") || file.type === "application/json"
    || TEXT_EXTS.some((ext) => file.name.toLowerCase().endsWith(ext));
}
/** 图片附件处理：小图原样，大图压到最长边 1280 的 JPEG 控制请求与存储体积；
 * 另外生成 480px 缩略图随消息存，消息列表先显示小图、点开看原图。 */
function processImage(file: File): Promise<{ mime: string; dataUrl: string; base64: string; thumbBase64: string }> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const encode = (maxSide: number, quality: number): string => {
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const g = canvas.getContext("2d");
        if (!g) return "";
        g.fillStyle = "#ffffff";
        g.fillRect(0, 0, canvas.width, canvas.height);
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/jpeg", quality);
      };
      const thumbBase64 = Math.max(img.width, img.height) > 480
        ? (encode(480, 0.75).split(",")[1] ?? "") : "";
      const keepOriginal = file.size <= 900 * 1024 && Math.max(img.width, img.height) <= 1600
        && ["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type);
      if (keepOriginal) {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = String(reader.result ?? "");
          URL.revokeObjectURL(url);
          resolve({ mime: file.type, dataUrl, base64: dataUrl.split(",")[1] ?? "", thumbBase64 });
        };
        reader.onerror = () => { URL.revokeObjectURL(url); reject(new Error("read")); };
        reader.readAsDataURL(file);
        return;
      }
      const dataUrl = encode(1280, 0.85);
      URL.revokeObjectURL(url);
      if (!dataUrl) { reject(new Error("canvas")); return; }
      resolve({ mime: "image/jpeg", dataUrl, base64: dataUrl.split(",")[1] ?? "", thumbBase64 });
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("load")); };
    img.src = url;
  });
}

/* @提及高亮（房间里 @谁 谁回复，提及在气泡里标出来） */
function renderRich(content: string, memberNames: string[]) {
  return content.split(/(@[^\s@]+)/g).map((part, i) => {
    const hit = part.startsWith("@") && memberNames.some((n) => part === `@${n}` || part.startsWith(`@${n}`));
    return hit
      ? <span key={i} className="rounded-md bg-[var(--surface-alt)] px-1 py-0.5 font-medium text-[var(--text)]">{part}</span>
      : <span key={i}>{part}</span>;
  });
}

type BubbleAttachment = { name: string; size: number; kind: "image" | "text"; src?: string; fullSrc?: string };

/* 复制文本：优先 Clipboard API，沙箱 iframe 里被拒时退回临时 textarea 的老办法
 * （聊天区已禁选，兜底靠程序化 select，不受禁选影响）。 */
async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch { return false; }
  }
}

/* 气泡复制图标（聊天区禁选后复制走这里）：bot 回答复制 Markdown 原文，
 * 用户消息复制原文。移动端常显小图标，桌面 hover/聚焦消息才出现
 * （.bubble-copy，见 theme.css）；点后短暂变「已复制」对勾反馈。 */
function BubbleCopyButton({ text, label }: { text: string; label: string }) {
  const [state, setState] = useState<"idle" | "done" | "fail">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const t = window.setTimeout(() => setState("idle"), 1600);
    return () => window.clearTimeout(t);
  }, [state]);
  return (
    <button type="button" data-state={state}
      aria-label={state === "done" ? "已复制" : state === "fail" ? "复制失败" : label}
      title={state === "done" ? "已复制" : "复制"}
      onClick={() => { void copyTextToClipboard(text).then((ok) => setState(ok ? "done" : "fail")); }}
      className="bubble-copy pressable focus-ring-inset no-hover-tint touch-exempt flex h-8 min-h-0 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
      {state === "done"
        ? <><Check size={13} aria-hidden="true" />已复制</>
        : state === "fail"
          ? <><XCircle size={13} aria-hidden="true" />复制失败</>
          : <Copy size={13} aria-hidden="true" />}
    </button>
  );
}
/* 用户气泡（真实消息与乐观上屏共用同一副样子，撤换时不跳）。
 * 图片先显示缩略图（懒加载），点开走应用内大图预览（右上角 X / 点背景 / Esc 关闭）。 */
function UserBubble({ content, atts, footer, memberNames, fontSize, bubblePad }: {
  content: string; atts: BubbleAttachment[]; footer?: ReactNode;
  memberNames: string[]; fontSize: number; bubblePad: string;
}) {
  return (
    <div className="msg-hover-scope flex flex-col items-end gap-1.5 px-4 sm:px-8">
      {atts.map((a, i) => a.kind === "image" && a.src ? (
        <button key={i} type="button" onClick={() => previewImage(a.fullSrc ?? a.src ?? "", a.name)}
          aria-label={`查看大图 ${a.name}`} className="pressable block max-w-[min(320px,85%)] cursor-zoom-in">
          <img src={a.src} alt={a.name} loading="lazy" decoding="async"
            className="max-h-60 w-auto max-w-full min-w-[140px] rounded-2xl border border-[var(--border)] object-cover" />
        </button>
      ) : (
        <span key={i} className="flex max-w-[85%] items-center gap-2 rounded-xl bg-[var(--surface-alt)] px-3 py-2 text-[12px] text-[var(--dim)]">
          <FileText size={14} className="shrink-0 text-[var(--dim)]" />
          <span className="max-w-[200px] truncate">{a.name}</span>
          <span className="tnum shrink-0 text-[var(--faint)]">{fmtSize(a.size)}</span>
        </span>
      ))}
      {content && (
        <div style={{ fontSize, borderRadius: "var(--bubble-radius) var(--bubble-radius) var(--bubble-tail) var(--bubble-radius)" }} className={`max-w-[85%] bg-[var(--user-bubble)] ${bubblePad} leading-relaxed break-words whitespace-pre-wrap text-[var(--text)] sm:max-w-[70%]`}>
          {renderRich(content, memberNames)}
        </div>
      )}
      {content && (
        <span className="-mt-1 flex justify-end">
          <BubbleCopyButton text={content} label="复制这条消息" />
        </span>
      )}
      {footer}
    </div>
  );
}

/* 单条消息 memo：消息对象/发送者没变就不重渲染（Markdown 解析、图片节点都省了）。
 * 打字、8 秒轮询、拖侧边栏时历史消息整列跳过，是长对话流畅的关键。 */
const MessageRow = memo(function MessageRow({ msg, sender, memberNames, fontSize, bubblePad }: {
  msg: Msg; sender?: Member; memberNames: string[]; fontSize: number; bubblePad: string;
}) {
  if (msg.kind === "system" || msg.kind === "task") return (
    <div className="flex justify-center px-4">
      <p className="max-w-lg rounded-full bg-[var(--surface-alt)] px-3.5 py-1.5 text-center text-[12px] leading-relaxed text-[var(--dim)]">{msg.content}</p>
    </div>
  );
  if (msg.kind === "user") return (
    <UserBubble content={msg.content} memberNames={memberNames} fontSize={fontSize} bubblePad={bubblePad}
      atts={msg.attachments.map((a) => ({
        name: a.name, size: a.size, kind: a.kind,
        src: a.thumbUrl ?? a.imageUrl ?? undefined, fullSrc: a.imageUrl ?? undefined,
      }))} />
  );
  return (
    <div className="msg-hover-scope flex items-start gap-2.5 px-4 sm:px-8">
      <span className="mt-0.5 shrink-0"><Avatar member={sender} size={46} /></span>
      <div className="min-w-0 max-w-[88%] sm:max-w-[76%]">
        <p className="mb-1 flex items-center gap-2 text-[12px] text-[var(--faint)]">
          <span className="font-medium text-[var(--dim)]">{msg.senderName}</span>
          <span className="tnum">{new Date(msg.createdAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</span>
        </p>
        <div style={{ fontSize, borderRadius: "var(--bubble-tail) var(--bubble-radius) var(--bubble-radius) var(--bubble-radius)" }} className={`border border-[var(--border)] bg-[var(--panel-2)] ${bubblePad} leading-relaxed text-[var(--text)]`}>
          <Markdown content={msg.content} mentions={memberNames} />
        </div>
        {msg.content && (
          <div className="flex pt-0.5">
            <BubbleCopyButton text={msg.content} label={`复制 ${msg.senderName} 的这条回答`} />
          </div>
        )}
      </div>
    </div>
  );
}, (prev, next) => prev.msg === next.msg && memberAvatarEq(prev.sender, next.sender)
  && prev.fontSize === next.fontSize && prev.bubblePad === next.bubblePad
  && (prev.memberNames === next.memberNames
    || prev.memberNames.join("\u0000") === next.memberNames.join("\u0000")));


/* ---------- 注册登录页（独立部署 AUTH_MODE=account）----------
 * Muse 空间内凭运行时可信身份跳过本页；独立部署未登录（guest）才显示。
 * 注册必须凭邀请码，不开放公开注册。登录/注册成功后会话 token 存
 * cookie + localStorage，服务端只存其哈希。 */
/* 移动端：输入框 48px 高、16px 字号（防 iOS 聚焦缩放，不靠全局 !important 兜底）；
 * 桌面（≥1024）回到 14px 紧凑密度。 */
const authInputCls = "min-h-[48px] w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--field-bg)] px-4 py-3 text-[16px] text-[var(--text)] outline-none placeholder:text-[var(--faint)] focus:border-[var(--border-strong)] md:min-h-[44px] md:px-3.5 md:py-2.5 md:text-[14px]";
const authLabelCls = "mb-1.5 block text-[12px] font-medium text-[var(--dim)]";
function AuthPage({ onDone, onClose }: { onDone: () => void; onClose?: () => void }) {
  const [tab, setTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [inviteCode, setInviteCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  /* 键盘避让走全站键盘管理器：输入框带 data-kb center 标记，聚焦滚到可视区中部 */
  const submit = async () => {
    if (busy) return;
    setError("");
    if (!username.trim()) { setError("先填用户名"); return; }
    if (!password) { setError("先填密码"); return; }
    if (tab === "register") {
      if (!inviteCode.trim()) { setError("注册需要邀请码，向管理员要一个"); return; }
      if (password.length < 8) { setError("密码至少 8 位"); return; }
    }
    setBusy(true);
    try {
      const r = tab === "login"
        ? await api.authLogin({ username: username.trim(), password })
        : await api.authRegister({
            username: username.trim(), displayName: displayName.trim(),
            password, inviteCode: inviteCode.trim(),
          });
      if (!r.ok || !r.sessionToken) { setError(r.error || "没成功，再试一次"); return; }
      setSessionToken(r.sessionToken);
      onDone();
    } catch (e) {
      setError(localizeError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    /* 高度由外层给（guest 时 app-root 随 --app-h 收缩避键盘，预览时 app-fixed）；
     * 本层只负责滚动：内容放得下时 m-auto 居中，放不下（键盘弹起/横屏矮屏）
     * 时整页可滚，不再被 items-center 上下裁掉。安全区上下留白。 */
    <div className="drawer-scroll flex h-full w-full overflow-x-hidden overflow-y-auto bg-[var(--bg)] px-5 pt-safe-offset-6 pb-safe-offset-6 text-[var(--text)]">
      <div className="m-auto w-full max-w-[360px]">
        <p className="text-center text-[24px] font-semibold tracking-tight md:text-[22px]">TOMO</p>
        <p className="mt-1 text-center text-[13px] text-[var(--dim)]">
          {tab === "login" ? "登录后继续和你的 AI 聊天" : "凭邀请码注册，不开放公开注册"}
        </p>
        <div className="mt-6 flex rounded-xl bg-[var(--surface-alt)] p-1" role="tablist" aria-label="登录或注册">
          {(["login", "register"] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t}
              aria-label={t === "login" ? "登录" : "注册"}
              onClick={() => { setTab(t); setError(""); }}
              className={`min-h-[44px] flex-1 rounded-lg px-3 py-2 text-[14px] font-medium transition-colors md:min-h-[36px] md:text-[13px] ${tab === t ? "bg-[var(--seg-thumb)] text-[var(--text)] shadow-[var(--shadow-tip)]" : "text-[var(--dim)]"}`}>
              {t === "login" ? "登录" : "注册"}
            </button>
          ))}
        </div>
        <form className="mt-5 space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          {tab === "register" && (
            <div>
              <label htmlFor="auth-invite" className={authLabelCls}>邀请码</label>
              <input id="auth-invite" aria-label="邀请码" value={inviteCode} autoComplete="off"
                autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="next"
                placeholder="TOMO-XXXX-XXXX-XXXX" {...FIELDS.authRegister.inviteCode}
                data-kb="center"
                onChange={(e) => setInviteCode(e.target.value)} className={`${authInputCls} mono tracking-wide`} />
            </div>
          )}
          <div>
            <label htmlFor="auth-username" className={authLabelCls}>
              用户名{tab === "register" ? <span className="font-normal text-[var(--faint)]">（小写字母、数字、_ . -）</span> : null}
            </label>
            <input id="auth-username" aria-label="用户名" value={username} autoComplete="username"
              autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="next"
              placeholder="用户名" {...FIELDS.authRegister.username}
              data-kb="center"
              onChange={(e) => setUsername(e.target.value)} className={authInputCls} />
          </div>
          {tab === "register" && (
            <div>
              <label htmlFor="auth-nickname" className={authLabelCls}>
                昵称<span className="font-normal text-[var(--faint)]">（AI 会这样称呼你，可不填）</span>
              </label>
              <input id="auth-nickname" aria-label="昵称" value={displayName} autoComplete="nickname"
                enterKeyHint="next" placeholder="昵称" {...FIELDS.authRegister.displayName}
                data-kb="center"
                onChange={(e) => setDisplayName(e.target.value)} className={authInputCls} />
            </div>
          )}
          <div>
            <label htmlFor="auth-password" className={authLabelCls}>
              密码{tab === "register" ? <span className="font-normal text-[var(--faint)]">（至少 8 位）</span> : null}
            </label>
            <div className="relative">
              <input id="auth-password" aria-label="密码" type={showPassword ? "text" : "password"} value={password}
                autoComplete={tab === "login" ? "current-password" : "new-password"}
                autoCapitalize="none" autoCorrect="off" spellCheck={false} enterKeyHint="done"
                placeholder="密码" {...FIELDS.authRegister.password}
                data-kb="center"
                onChange={(e) => setPassword(e.target.value)} className={`${authInputCls} pr-12`} />
              <button type="button" aria-label={showPassword ? "隐藏密码" : "显示密码"}
                aria-pressed={showPassword} onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-1 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--faint)] hover:text-[var(--text)]">
                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-[color-mix(in_srgb,var(--red)_10%,transparent)] px-3 py-2.5 text-[13px] leading-relaxed text-[var(--red)]">{error}</p>
          )}
          <button type="submit" disabled={busy}
            aria-label={tab === "login" ? "登录 TOMO" : "凭邀请码注册并登录"}
            className="pressable-soft min-h-[48px] w-full rounded-xl bg-[var(--btn-bg)] px-4 py-3 text-[15px] font-semibold text-[var(--btn-text)] transition-colors hover:bg-[var(--btn-hover)] disabled:opacity-50 md:min-h-[44px] md:py-2.5 md:text-[14px]">
            {busy ? "稍等…" : tab === "login" ? "登录" : "注册并登录"}
          </button>
        </form>
        <p className="mt-5 px-1 text-center text-[12px] leading-relaxed text-[var(--faint)]">
          没有邀请码？向管理员要一个。每个账号的数据互相隔离，bot 和 Key 只属于你自己。
        </p>
        {onClose && (
          <button type="button" aria-label="关闭登录页预览" onClick={onClose}
            className="mx-auto mt-2 block min-h-[44px] px-4 text-[13px] text-[var(--dim)] hover:text-[var(--text)]">
            关闭预览
          </button>
        )}
      </div>
    </div>
  );
}

/* 设置分类（顶部标签切换）：外观 / 聊天 / Key 池 / 账号 / 数据 */
type SettingsTab = "appearance" | "chat" | "keys" | "account" | "data";
const SETTINGS_TABS: { id: SettingsTab; label: string }[] = [
  { id: "appearance", label: "外观" },
  { id: "chat", label: "聊天" },
  { id: "keys", label: "Key 池" },
  { id: "account", label: "账号" },
  { id: "data", label: "数据" },
];

/* 全局提示条类型：成功绿、警告黄、错误红（.notice-bar 系列样式） */
type NoticeKind = "success" | "warn" | "error";

/* 设置里的账号与邀请码管理：管理员生成邀请码（明文只显示一次）、
 * 查看/撤销邀请码、停用/删除用户、重置密码；注册用户可改密码、退出登录。 */
function AccountAdminPanel({ mode, username, viewerName, isAdmin, onNotice, onPreviewAuth, onLoggedOut }: {
  mode: string; username: string | null; viewerName: string | null; isAdmin: boolean;
  onNotice: (msg: string, kind?: NoticeKind) => void; onPreviewAuth: () => void; onLoggedOut: () => void;
}) {
  const queryClient = useQueryClient();
  const [newCodes, setNewCodes] = useState<string[]>([]);
  const [genCount, setGenCount] = useState(1);
  const [genLabel, setGenLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [resetFor, setResetFor] = useState<number | null>(null);
  const [resetPw, setResetPw] = useState("");
  const [deleteFor, setDeleteFor] = useState<number | null>(null);
  const invites = useQuery({
    queryKey: ["admin-invites"], queryFn: () => api.adminListInviteCodes({}),
    enabled: isAdmin, staleTime: 10000,
  });
  const users = useQuery({
    queryKey: ["admin-users"], queryFn: () => api.adminListUsers({}),
    enabled: isAdmin, staleTime: 10000,
  });
  const refreshAdmin = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin-invites"] });
    void queryClient.invalidateQueries({ queryKey: ["admin-users"] });
  };
  const generate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.adminCreateInviteCodes({
        count: genCount, label: genLabel.trim(), role: "member", expiresInDays: 30,
      });
      if (!r.ok) { onNotice(r.error || "生成失败", "error"); return; }
      setNewCodes(r.codes.map((c) => c.code));
      refreshAdmin();
    } catch (e) { onNotice(localizeError(e), "error"); } finally { setBusy(false); }
  };
  const copyText = async (text: string) => {
    try { await navigator.clipboard.writeText(text); onNotice("已复制", "success"); }
    catch { onNotice("复制失败，长按选中手动复制", "error"); }
  };
  const smallBtn = "pressable-soft min-h-0 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 py-1 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)] disabled:opacity-50";
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
        <span className="text-[13px] text-[var(--text)]">当前身份</span>
        <span className="text-[12px] text-[var(--dim)]">
          {mode === "muse-owner" ? "Muse 主人（跳过登录）"
            : mode === "muse-collaborator"
              ? `Muse 协作者${viewerName ? ` ${viewerName}` : ""}${isAdmin ? "（与主人同权 · 管理员）" : "（只读）"}`
            : mode === "auth-user" ? `${username ?? ""}${isAdmin ? " · 管理员" : ""}`
            : mode}
        </span>
      </div>
      {isAdmin && (
        <>
          <div className="flex flex-wrap items-center gap-2 py-1.5">
            <input aria-label="邀请码备注" value={genLabel} {...FIELDS.adminCreateInviteCodes.label} placeholder="备注（如给朋友的名字）"
              onChange={(e) => setGenLabel(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-1.5 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
            <select aria-label="生成邀请码个数" value={genCount}
              onChange={(e) => setGenCount(Number(e.target.value))}
              className="rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-2 py-1.5 text-[13px] text-[var(--text)]">
              {[1, 2, 3, 5, 10].map((n) => <option key={n} value={n}>{n} 个</option>)}
            </select>
            <button type="button" aria-label="生成邀请码" disabled={busy} onClick={() => void generate()}
              className="pressable-soft min-h-0 shrink-0 rounded-lg bg-[var(--btn-bg)] px-3 py-1.5 text-[13px] font-semibold text-[var(--btn-text)] hover:bg-[var(--btn-hover)] disabled:opacity-50">
              {busy ? "生成中…" : "生成邀请码"}
            </button>
          </div>
          <p className="text-[12px] text-[var(--faint)]">一次性、30 天过期。明文只显示这一次，关掉就找不回来，马上复制发给朋友。</p>
          {newCodes.length > 0 && (
            <div className="mt-2 space-y-1.5 rounded-xl bg-[var(--surface-alt)] p-3">
              {newCodes.map((code) => (
                <div key={code} className="flex items-center justify-between gap-2">
                  <code className="mono min-w-0 truncate text-[13px] text-[var(--text)]">{code}</code>
                  <button type="button" aria-label={`复制邀请码 ${code}`} className={smallBtn}
                    onClick={() => void copyText(code)}>复制</button>
                </div>
              ))}
              <button type="button" aria-label="复制全部新邀请码" className={smallBtn}
                onClick={() => void copyText(newCodes.join("\n"))}>复制全部</button>
            </div>
          )}
          {invites.data?.ok && invites.data.invites.length > 0 && (
            <div className="mt-2 space-y-1">
              {invites.data.invites.slice(0, 10).map((inv) => {
                const state = inv.revoked ? "已撤销"
                  : inv.usedCount >= inv.maxUses ? `已用（${inv.usedBy || "—"}）`
                  : inv.expiresAt && new Date(inv.expiresAt).getTime() <= Date.now() ? "已过期"
                  : "可用";
                return (
                  <div key={inv.id} className="flex items-center justify-between gap-2 py-0.5 text-[12px]">
                    <span className="min-w-0 truncate text-[var(--dim)]">
                      #{inv.id} {inv.label || "无备注"}{inv.role === "admin" ? " · 管理员码" : ""} · {state}
                    </span>
                    {state === "可用" && (
                      <button type="button" aria-label={`撤销邀请码 ${inv.id}`} className={`${smallBtn} text-[var(--red)]`}
                        onClick={() => void api.adminRevokeInviteCode({ id: inv.id }).then(refreshAdmin)
                          .catch((e: unknown) => onNotice(localizeError(e), "error"))}>
                        撤销
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          {users.data?.ok && users.data.users.length > 0 && (
            <div className="mt-2 space-y-1">
              <p className="text-[12px] font-medium text-[var(--faint)]">注册用户</p>
              {users.data.users.map((u) => (
                <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-0.5 text-[12px]">
                  <span className="min-w-0 truncate text-[var(--dim)]">
                    {u.displayName}（{u.username}）{u.role === "admin" ? " · 管理员" : ""}{u.disabled ? " · 已停用" : ""}
                  </span>
                  <span className="flex shrink-0 gap-1.5">
                    <button type="button" aria-label={`重置 ${u.username} 的密码`} className={smallBtn}
                      onClick={() => { setResetFor(resetFor === u.id ? null : u.id); setResetPw(""); }}>
                      重置密码
                    </button>
                    <button type="button" aria-label={`${u.disabled ? "恢复" : "停用"} ${u.username}`}
                      className={`${smallBtn} ${u.disabled ? "" : "text-[var(--red)]"}`}
                      onClick={() => void api.adminSetUserDisabled({ userId: u.id, disabled: !u.disabled })
                        .then((r) => { if (!r.ok) onNotice(r.error, "error"); refreshAdmin(); })
                        .catch((e: unknown) => onNotice(localizeError(e), "error"))}>
                      {u.disabled ? "恢复" : "停用"}
                    </button>
                    {u.role !== "admin" && (
                      <button type="button" aria-label={`删除账号 ${u.username}`}
                        className={`${smallBtn} text-[var(--red)]`}
                        onClick={() => { setDeleteFor(deleteFor === u.id ? null : u.id); setResetFor(null); }}>
                        删除
                      </button>
                    )}
                  </span>
                  {deleteFor === u.id && (
                    <span className="flex w-full flex-wrap items-center gap-1.5 pt-1">
                      <span className="min-w-0 flex-1 text-[var(--red)]">
                        删掉 {u.username} 和他的全部数据（bot/房间/聊天记录）？不可恢复。
                      </span>
                      <button type="button" aria-label={`确认删除账号 ${u.username}`}
                        className={`${smallBtn} text-[var(--red)]`}
                        onClick={() => void api.adminDeleteUser({ userId: u.id })
                          .then((r) => {
                            onNotice(r.ok ? `账号 ${u.username} 已删除` : r.error, r.ok ? "success" : "error");
                            if (r.ok) setDeleteFor(null);
                            refreshAdmin();
                          })
                          .catch((e: unknown) => onNotice(localizeError(e), "error"))}>
                        确认删除
                      </button>
                      <button type="button" aria-label="取消删除账号" className={smallBtn}
                        onClick={() => setDeleteFor(null)}>
                        取消
                      </button>
                    </span>
                  )}
                  {resetFor === u.id && (
                    <span className="flex w-full items-center gap-1.5 pt-1">
                      <input aria-label={`给 ${u.username} 的新密码`} type="password" value={resetPw}
                        {...FIELDS.adminResetUserPassword.newPassword} placeholder="新密码（至少 8 位）" autoComplete="new-password"
                        onChange={(e) => setResetPw(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-1.5 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
                      <button type="button" aria-label="确认重置密码" className={smallBtn}
                        onClick={() => void api.adminResetUserPassword({ userId: u.id, newPassword: resetPw })
                          .then((r) => {
                            onNotice(r.ok ? "密码已重置，对方需重新登录" : r.error, r.ok ? "success" : "error");
                            if (r.ok) { setResetFor(null); setResetPw(""); }
                          })
                          .catch((e: unknown) => onNotice(localizeError(e), "error"))}>
                        确认
                      </button>
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {mode === "auth-user" && (
        <>
          <div className="flex flex-wrap items-center gap-2 py-1.5">
            <input aria-label="当前密码" type="password" value={curPw} {...FIELDS.authChangePassword.currentPassword} placeholder="当前密码"
              autoComplete="current-password" onChange={(e) => setCurPw(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-1.5 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
            <input aria-label="新密码" type="password" value={newPw} {...FIELDS.authChangePassword.newPassword} placeholder="新密码（至少 8 位）"
              autoComplete="new-password" onChange={(e) => setNewPw(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-1.5 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
            <button type="button" aria-label="修改密码" className={smallBtn}
              onClick={() => void api.authChangePassword({ currentPassword: curPw, newPassword: newPw })
                .then((r) => {
                  onNotice(r.ok ? "密码已修改，其他设备已退出" : r.error, r.ok ? "success" : "error");
                  if (r.ok) { setCurPw(""); setNewPw(""); }
                })
                .catch((e: unknown) => onNotice(localizeError(e), "error"))}>
              改密码
            </button>
          </div>
          <button type="button" aria-label="退出登录"
            className="pressable-soft mt-1 flex w-full items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--red)] hover:bg-[var(--surface-alt)]"
            onClick={() => void api.authLogout({}).catch(() => undefined).then(() => {
              setSessionToken("");
              onLoggedOut();
            })}>
            退出登录
          </button>
        </>
      )}
      {(mode === "muse-owner" || (mode === "muse-collaborator" && isAdmin)) && (
        <button type="button" aria-label="预览登录注册页" onClick={onPreviewAuth}
          className="pressable-soft mt-1 flex w-full items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)]">
          预览登录 / 注册页
        </button>
      )}
    </div>
  );
}


/* 设置里的 Key 池：按服务商统一存一份 Key（服务端加密、不回显），
 * 建 bot 选服务商自动带出；聚合服务（OpenRouter/硅基流动）一把 Key
 * 可建多个不同模型的 bot。只在全功能身份的设置里出现（主人/use 协作者
 * 共用同一池），只读身份看不到本面板，服务端同样拒绝其读/写池。 */
type KeyPoolItem = ApiResponse<typeof api, "getKeyPool">["items"][number];
function ProviderKeyRow({ preset, item, onNotice }: {
  preset: Preset; item?: KeyPoolItem; onNotice: (msg: string, kind?: NoticeKind) => void;
}) {
  const queryClient = useQueryClient();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["key-pool"] });
    void queryClient.invalidateQueries({ queryKey: ["state"] });
    void queryClient.invalidateQueries({ queryKey: ["usage"] });
    void queryClient.invalidateQueries({ queryKey: ["models"] });
  };
  const save = async () => {
    if (busy || !value.trim()) return;
    setBusy(true);
    try {
      const r = await api.saveProviderKey({ providerId: preset.id, apiKey: value.trim() });
      if (!r.ok) { onNotice(r.error || "保存失败", "error"); return; }
      setValue("");
      setConfirmDelete(false);
      refresh();
      onNotice(`${preset.name} 的 Key 已存入 Key 池`, "success");
    } catch (e) { onNotice(localizeError(e), "error"); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await api.deleteProviderKey({ providerId: preset.id });
      if (!r.ok) { onNotice(r.error || "删除失败", "error"); return; }
      setConfirmDelete(false);
      refresh();
      onNotice(`${preset.name} 的 Key 已删除`, "success");
    } catch (e) { onNotice(localizeError(e), "error"); } finally { setBusy(false); }
  };
  const status = !item?.hasKey ? "未填"
    : !item.usable ? "需重填"
    : item.botCount > 0 ? `已填 · ${item.botCount} 个 bot 在用` : "已填";
  const smallBtn = "pressable-soft min-h-0 shrink-0 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)] disabled:opacity-50";
  return (
    <div className="flex items-center gap-2 py-1">
      <BrandMark id={preset.id} size={24} />
      <span className="w-[76px] shrink-0">
        <span className="block truncate text-[13px] leading-tight font-medium text-[var(--text)]">{preset.name}</span>
        <span className={`block truncate text-[11px] leading-tight ${item?.hasKey && item.usable ? "text-[var(--green)]" : item?.hasKey ? "text-[var(--red)]" : "text-[var(--faint)]"}`}>{status}</span>
      </span>
      <input type="password" autoComplete="off" aria-label={`${preset.name} API Key`}
        {...FIELDS.saveProviderKey.apiKey} value={value}
        placeholder={item?.hasKey ? "已填，输入新 Key 替换" : "填入 Key"}
        onChange={(e) => setValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void save(); } }}
        className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-2.5 py-1.5 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
      <button type="button" aria-label={`保存 ${preset.name} 的 Key 到 Key 池`}
        disabled={busy || !value.trim()} onClick={() => void save()} className={smallBtn}>
        {busy ? "存…" : "保存"}
      </button>
      {item?.hasKey && (confirmDelete ? (
        <button type="button" aria-label={`确认删除 ${preset.name} 的 Key`}
          disabled={busy} onClick={() => void remove()} className={`${smallBtn} text-[var(--red)]`}>
          确认删除
        </button>
      ) : (
        <button type="button" aria-label={`删除 ${preset.name} 的 Key`}
          onClick={() => setConfirmDelete(true)} className={`${smallBtn} text-[var(--red)]`}>
          删除
        </button>
      ))}
    </div>
  );
}
function KeyPoolPanel({ onNotice }: { onNotice: (msg: string, kind?: NoticeKind) => void }) {
  const pool = useQuery({
    queryKey: ["key-pool"], queryFn: () => api.getKeyPool({}), staleTime: 10000,
  });
  const itemOf = (id: string) => pool.data?.items.find((x) => x.providerId === id);
  return (
    <div>
      <p className="pt-2.5 pb-1 text-[11px] font-medium text-[var(--faint)]">聚合服务 · 一把 Key 用多家模型</p>
      {AGGREGATORS.map((preset) => (
        <ProviderKeyRow key={preset.id} preset={preset} item={itemOf(preset.id)} onNotice={onNotice} />
      ))}
      <p className="pt-2 pb-1 text-[11px] font-medium text-[var(--faint)]">各厂商</p>
      {POOL_PROVIDERS.filter((x) => !x.aggregator).map((preset) => (
        <ProviderKeyRow key={preset.id} preset={preset} item={itemOf(preset.id)} onNotice={onNotice} />
      ))}
      {pool.isError && (
        <p role="alert" className="pt-1 text-[12px] text-[var(--red)]">Key 池没读到，稍后再打开设置</p>
      )}
    </div>
  );
}

export function App() {
  const queryClient = useQueryClient();
  /* 协作权限（2026-12-27 全开）：use/edit 协作者与主人等同、共用同一份数据，
   * 全部入口开放（改配置/Key 池/增删 bot/删房间会话文件夹/设置/余额/账号
   * 管理）；view 只读协作者仍受限。身份以服务端 getState.viewer 为准、
   * viewer hook 优先（加载更快）；两边都还没确认时按只读渲染，不闪入口。
   * hasFullAccess = 主人 / use·edit 协作者 / 注册用户本人（自己工作区）。 */
  const viewer = useSpaceViewer();
  /* 元数据（成员/房间/会话）体积小：本地缓存秒开 + 20 秒轮询；
   * 消息单独分页查询（见下方 messagesQuery），不再全量跟着轮询。 */
  const state = useQuery({
    queryKey: ["state"], queryFn: () => api.getState({}),
    refetchInterval: 20000, staleTime: 10000,
    initialData: readMetaCache, initialDataUpdatedAt: 0,
  });
  useEffect(() => { if (state.data) writeMetaCache(state.data); }, [state.data]);
  const hasFullAccess = viewer
    ? viewer.you.owner || viewer.you.role === "use" || viewer.you.role === "edit"
    : state.data?.viewer.isOwner === true;
  const canUse = viewer
    ? viewer.you.owner || viewer.you.role === "use" || viewer.you.role === "edit"
    : state.data?.viewer.canUse === true;
  const hasFullAccessRef = useRef(hasFullAccess);
  hasFullAccessRef.current = hasFullAccess;
  // 自动触发的服务端调用（余额轮询/设置保存）只在确认全功能时发，避免无权限报错刷屏
  const isKnownFullAccess = hasFullAccess;
  const isKnownFullAccessRef = useRef(isKnownFullAccess);
  isKnownFullAccessRef.current = isKnownFullAccess;
  /* 主人专属动作无权限时服务端返回 { ok:false, error }（不抛 500）：
   * 这里转成异常走各处既有的人话报错通道（顶部提示/弹窗内就地显示）。 */
  const ensureOk = async <T extends { ok: boolean; error: string }>(call: Promise<T>): Promise<T> => {
    const r = await call;
    if (!r.ok) throw new Error(r.error || "这个操作你没有权限");
    return r;
  };
  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["state"] });
  const invalidateAll = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["state"] }),
    queryClient.invalidateQueries({ queryKey: ["messages"] }),
    queryClient.invalidateQueries({ queryKey: ["chat-search"] }),
    queryClient.invalidateQueries({ queryKey: ["room-history"] }),
    queryClient.invalidateQueries({ queryKey: ["usage"] }),
    queryClient.invalidateQueries({ queryKey: ["storage-stats"] }),
  ]);
  const [notice, setNoticeState] = useState<{ text: string; kind: NoticeKind } | null>(null);
  const setNotice = useCallback((text: string, kind: NoticeKind = "warn") => {
    setNoticeState(text ? { text, kind } : null);
  }, []);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNoticeState(null), 8000);
    return () => window.clearTimeout(t);
  }, [notice]);
  const onError = (e: unknown) => setNotice(localizeError(e), "error");
  const opts = { onError, onSettled: invalidate };

  // 发送走乐观上屏：成功/失败回调在 submitDraft 里按条处理（替换思考提示 / 标失败可重试），不走全局 opts
  const send = useMutation({ mutationFn: (v: Parameters<typeof api.sendMessage>[0]) => api.sendMessage(v) });
  const createRoom = useMutation({ mutationFn: (v: Parameters<typeof api.createRoom>[0]) => ensureOk(api.createRoom(v)), onSettled: invalidate });
  const updateRoom = useMutation({ mutationFn: (v: Parameters<typeof api.updateRoom>[0]) => ensureOk(api.updateRoom(v)), onSettled: invalidate });
  const deleteRoom = useMutation({ mutationFn: (id: number) => ensureOk(api.deleteRoom({ id })), onSettled: invalidateAll });
  /* bot 文件夹分类：建/改名/删（bot 回未分类）/折叠/移动，全部服务端持久；
   * 折叠与移动先乐观上屏再落库，失败回滚靠 onSettled 重新拉取。
   * 排序/移动带布局版本号（与服务端 layoutVersion 同算法）：两人同时改时
   * 后到的一方被拒并刷新，不静默覆盖；版本号在乐观更新前从缓存捕获。 */
  const patchStateCache = (fn: (s: State) => State) =>
    queryClient.setQueryData<State>(["state"], (old) => (old ? fn(old) : old));
  const currentLayoutVersion = (): string => {
    const s = queryClient.getQueryData<State>(["state"]);
    if (!s) return "";
    return [...s.members].sort((a, b) => a.id - b.id)
      .map((m) => `${m.id}:${m.sortOrder}:${m.folderId ?? ""}`).join("|");
  };
  const reorderMembers = useMutation({
    mutationFn: (v: { ids: number[]; baseVersion?: string }) =>
      ensureOk(api.reorderMembers({ ids: v.ids, baseVersion: v.baseVersion ?? "" })),
    onMutate: (v) => {
      v.baseVersion = currentLayoutVersion();
      patchStateCache((s) => ({
        ...s,
        members: s.members.map((m) => {
          const idx = v.ids.indexOf(m.id);
          return idx >= 0 ? { ...m, sortOrder: idx } : m;
        }).sort((a, b) => a.sortOrder - b.sortOrder || a.id - b.id),
      }));
    },
    ...opts,
  });
  const createFolder = useMutation({
    mutationFn: (name: string) => ensureOk(api.createFolder({ name })), ...opts,
  });
  const renameFolder = useMutation({
    mutationFn: (v: { id: number; name: string; expectedName?: string }) =>
      ensureOk(api.renameFolder({ id: v.id, name: v.name, expectedName: v.expectedName ?? "" })),
    onMutate: (v) => {
      // 改名前捕获当前名作版本，期间别人改过名服务端会拒绝并刷新
      v.expectedName = queryClient.getQueryData<State>(["state"])
        ?.folders.find((f) => f.id === v.id)?.name ?? "";
      patchStateCache((s) => ({
        ...s, folders: s.folders.map((f) => (f.id === v.id ? { ...f, name: v.name } : f)),
      }));
    }, ...opts,
  });
  const deleteFolder = useMutation({
    mutationFn: (id: number) => ensureOk(api.deleteFolder({ id })),
    onMutate: (id) => patchStateCache((s) => ({
      ...s,
      folders: s.folders.filter((f) => f.id !== id),
      members: s.members.map((m) => (m.folderId === id ? { ...m, folderId: null } : m)),
    })), ...opts,
  });
  const setFolderCollapsed = useMutation({
    // 折叠状态全功能身份写服务端共享布局；只读身份只本地折叠
    mutationFn: async (v: { id: number; collapsed: boolean }) =>
      hasFullAccessRef.current ? ensureOk(api.setFolderCollapsed(v)) : { ok: true, error: "" },
    onMutate: (v) => patchStateCache((s) => ({
      ...s, folders: s.folders.map((f) => (f.id === v.id ? { ...f, collapsed: v.collapsed } : f)),
    })), ...opts,
  });
  const moveMemberToFolder = useMutation({
    mutationFn: (v: { memberId: number; folderId: number | null; baseVersion?: string }) =>
      ensureOk(api.moveMemberToFolder({
        memberId: v.memberId, folderId: v.folderId, baseVersion: v.baseVersion ?? "",
      })),
    onMutate: (v) => {
      v.baseVersion = currentLayoutVersion();
      patchStateCache((s) => ({
        ...s,
        members: s.members.map((m) => (m.id === v.memberId ? { ...m, folderId: v.folderId } : m)),
        // 移入折叠的文件夹时顺手展开，看得见移进去了
        folders: s.folders.map((f) => (f.id === v.folderId ? { ...f, collapsed: false } : f)),
      }));
    }, ...opts,
  });
  // 虚拟形象选择（使用层）：乐观换头像，失败靠 onSettled 刷新回滚
  const setPersonaAvatar = useMutation({
    mutationFn: (v: { memberId: number; personaId: string }) => ensureOk(api.setPersonaAvatar(v)),
    onMutate: (v) => patchStateCache((s) => ({
      ...s,
      members: s.members.map((m) => (m.id === v.memberId
        ? { ...m, avatarEmoji: `persona:${v.personaId}`, avatarUrl: null } : m)),
    })), ...opts,
  });
  const testConnection = useMutation({ mutationFn: (v: Parameters<typeof api.testConnection>[0]) => api.testConnection(v) });
  const createConversation = useMutation({
    mutationFn: (v: { memberId: number; title?: string }) => api.createConversation({ memberId: v.memberId, title: v.title ?? "" }), ...opts,
  });
  const renameConversation = useMutation({ mutationFn: (v: { id: number; title: string }) => ensureOk(api.renameConversation(v)), ...opts });
  const deleteConversation = useMutation({ mutationFn: (id: number) => ensureOk(api.deleteConversation({ id })), onError, onSettled: invalidateAll });
  const clearAllChats = useMutation({ mutationFn: () => ensureOk(api.clearAllChats({})), onSettled: invalidateAll });
  const exportChats = useMutation({ mutationFn: () => api.exportChats({}) });
  const pruneOldMessages = useMutation({ mutationFn: (days: number) => ensureOk(api.pruneOldMessages({ days })), onSettled: invalidateAll });
  // 保存/删除的错误由弹窗内就地显示，不走顶部提示条（弹窗开着时提示条被遮住）
  const saveMember = useMutation({
    mutationFn: (v: Parameters<typeof api.saveMember>[0]) => ensureOk(api.saveMember(v)),
    onSettled: () => {
      void invalidate();
      void queryClient.invalidateQueries({ queryKey: ["models"] });
      void queryClient.invalidateQueries({ queryKey: ["usage"] });
    },
  });
  const deleteMember = useMutation({ mutationFn: (id: number) => ensureOk(api.deleteMember({ id })), onSettled: invalidateAll });

  // 进来进上次的页签（localStorage）；无上次/已失效/全关则默认第一个 bot 的落地页
  const storedTab = (): Tab | null => {
    try {
      const v = localStorage.getItem("ai-team-last-tab");
      return v === "none" || (v && /^(room|conv|landing):\d+$/.test(v)) ? v as Tab : null;
    } catch { return null; }
  };
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  // 设置分类：每次打开默认落在「外观」；各分类保持挂载，切换不丢未保存输入
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("appearance");
  const [authPreview, setAuthPreview] = useState(false);
  // 设置持久化：settingsRef 是最新值，改动即写本地缓存 + 防抖存服务端，关弹窗/切后台时立即 flush
  const settingsRef = useRef(settings);
  const settingsSaveTimer = useRef<number | undefined>(undefined);
  const settingsDirtyRef = useRef(false); // 本次打开后用户改过设置（服务端旧值回来时不覆盖）
  const hadLocalSettingsRef = useRef(hasLocalSettings());
  const settingsLoadedRef = useRef(false);
  const [settingsSaveError, setSettingsSaveError] = useState("");
  // 自定义壁纸图（dataURL，localStorage 持久化）；上传失败的人话原因就地显示在设置里
  const [customWallpaper, setCustomWallpaper] = useState<string | null>(() => {
    try { return localStorage.getItem(WALLPAPER_IMG_KEY); } catch { return null; }
  });
  const [wallpaperError, setWallpaperError] = useState("");
  const wallpaperFileRef = useRef<HTMLInputElement>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [confirmPrune, setConfirmPrune] = useState(false);
  const storageStats = useQuery({
    queryKey: ["storage-stats"], queryFn: () => api.storageStats({}),
    enabled: settingsOpen && isKnownFullAccess, staleTime: 10000, retry: false,
  });
  // 底部用量栏：每 10 分钟自动强制刷新余额（页面可见时），手动刷新按钮同走 force
  const usageQuery = useQuery({
    queryKey: ["usage"], queryFn: () => api.getUsage({ force: false }),
    enabled: isKnownFullAccess, staleTime: 10 * 60 * 1000, retry: false,
  });
  /* 变灰规则：只有明确余额不足/欠费（查到余额 0，或上次调用被厂商明确报欠费）
   * 才标灰（左栏头像+名字+状态点、底栏对应项）。无法查询≠不可用——通义千问
   * 这类积分制/无余额接口的厂商，只要模型能接通（最近调用成功会清掉欠费标记）
   * 头像不灰、状态点绿，底栏只标「无法查询」文案不灰化。
   * 以底栏额度状态为准；额度还没查回来时先用服务端记录的余额不足标记。 */
  const usageById = new Map((usageQuery.data?.items ?? []).map((i) => [i.memberId, i]));
  const quotaStateOf = (m: Member): "insufficient" | "unavailable" | null => {
    const s = usageById.get(m.id)?.status;
    if (s === "insufficient" || s === "unavailable") return s;
    if (s) return null;
    return m.quotaState === "insufficient" ? "insufficient" : null;
  };
  const quotaDimmed = (m: Member): boolean => quotaStateOf(m) === "insufficient";
  const quotaLabel = (m: Member): string => {
    const s = quotaStateOf(m);
    return s === "insufficient" ? "余额不足" : s === "unavailable" ? "无法查询" : "";
  };
  const [usageOpen, setUsageOpen] = useState(false);
  const [usageExpandedId, setUsageExpandedId] = useState<number | null>(null);
  const [usageRefreshing, setUsageRefreshing] = useState(false);
  const usageRefreshingRef = useRef(false);
  const lastUsageRefreshRef = useRef(Date.now());
  const refreshUsage = useCallback(async (silent = false) => {
    if (!isKnownFullAccessRef.current || usageRefreshingRef.current) return;
    usageRefreshingRef.current = true;
    setUsageRefreshing(true);
    try {
      const fresh = await api.getUsage({ force: true });
      queryClient.setQueryData(["usage"], fresh);
      lastUsageRefreshRef.current = Date.now();
    } catch (e) {
      if (!silent) setNotice(`额度刷新失败：${localizeError(e)}`, "error");
    } finally {
      usageRefreshingRef.current = false;
      setUsageRefreshing(false);
    }
  }, [queryClient]);
  // 定时刷新：每 30 秒检查，距上次满 10 分钟且页面可见就自动刷新；
  // 切回前台时若已过期也立即补刷，不用等下一个整点
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible"
        && Date.now() - lastUsageRefreshRef.current >= 10 * 60 * 1000) {
        void refreshUsage(true);
      }
    };
    const timer = window.setInterval(check, 30000);
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [refreshUsage]);
  const [leftOpen, setLeftOpen] = useState(false);
  // 左侧边栏收起（桌面窄图标栏：只剩 bot 头像列 + 房间拼合头像列），状态持久保存；
  // 手机抽屉始终是展开版，不受影响。Ctrl+B 切换（见下方快捷键 effect）。
  const [leftCollapsed, setLeftCollapsed] = useState(() => settings.sidebarDefault === "collapsed");
  useEffect(() => {
    try { localStorage.setItem("ai-team-left-collapsed", leftCollapsed ? "1" : "0"); } catch { /* 仅本次生效 */ }
  }, [leftCollapsed]);
  // 收起栏/开关按钮的 hover tooltip（fixed 定位，不被滚动区裁剪）
  const [tip, setTip] = useState<{ label: string; kbd?: string; x: number; y: number } | null>(null);
  const toggleSidebar = useCallback(() => {
    setTip(null);
    setLeftCollapsed((v) => !v);
    // 开关按钮随面板切换重挂载，焦点别丢到 body；正在输入框打字时不抢焦点
    window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) {
        document.querySelector<HTMLElement>("[data-sidebar-toggle]")?.focus({ preventScroll: true });
      }
    });
  }, []);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [toggleSidebar]);
  const [memberForm, setMemberForm] = useState<Member | "new" | null>(null);
  const [convRename, setConvRename] = useState<Conversation | null>(null);
  const [roomForm, setRoomForm] = useState<Room | "new" | null>(null);
  const [openRoomIds, setOpenRoomIds] = useState<number[]>(() => {
    const t = storedTab();
    return t?.startsWith("room:") ? [Number(t.slice(5))] : [];
  });
  // 机器人管理模式：增删/编辑/排序，平时列表只显示头像+名称+状态点
  const [manageMode, setManageMode] = useState(false);
  const [confirmDeleteBotId, setConfirmDeleteBotId] = useState<number | null>(null);
  /* bot 文件夹：新建/重命名走行内输入（null 不编辑、"new" 新建、数字为改名中文件夹 id），
   * 删除二次确认，指针拖拽移动（鼠标按住拖 / 触屏长按拖）+ 管理模式「移动到文件夹」菜单 */
  const [folderEdit, setFolderEdit] = useState<"new" | number | null>(null);
  // 回车提交后输入框卸载触发的 blur 会再提交一次，靠这个守卫防重复建文件夹
  const folderSubmitGuardRef = useRef("");
  useEffect(() => { if (folderEdit !== null) folderSubmitGuardRef.current = ""; }, [folderEdit]);
  const [folderDraft, setFolderDraft] = useState("");
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<number | null>(null);
  const [dragBotId, setDragBotId] = useState<number | null>(null);
  const [dragOverFolder, setDragOverFolder] = useState<number | "none" | null>(null);
  const [dragGhost, setDragGhost] = useState<{ x: number; y: number } | null>(null);
  const dragSessionRef = useRef<{
    memberId: number; pointerId: number; startX: number; startY: number;
    active: boolean; touch: boolean; timer: number | null; scrollEl: HTMLElement | null;
    cleanup: () => void;
  } | null>(null);
  const dragTargetRef = useRef<number | "none" | null>(null);
  const suppressBotClickUntilRef = useRef(0);
  // 拖动中锁住触屏滚动（长按激活后手指移动只拖 bot，不滚列表）；Esc 取消拖动
  useEffect(() => {
    if (dragBotId === null) return;
    const preventScroll = (e: TouchEvent) => e.preventDefault();
    const onKey = (e: { key: string }) => {
      if (e.key !== "Escape") return;
      const sess = dragSessionRef.current;
      if (sess?.timer) window.clearTimeout(sess.timer);
      sess?.cleanup();
      dragSessionRef.current = null;
      dragTargetRef.current = null;
      suppressBotClickUntilRef.current = Date.now() + 10000;
      setDragBotId(null); setDragOverFolder(null); setDragGhost(null);
    };
    document.addEventListener("touchmove", preventScroll, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("touchmove", preventScroll);
      window.removeEventListener("keydown", onKey);
    };
  }, [dragBotId]);
  const [moveMenu, setMoveMenu] = useState<{ memberId: number; x: number; y: number } | null>(null);
  // 从移动菜单新建文件夹时，建好后把这个 bot 直接移进去
  const [pendingFolderMoveId, setPendingFolderMoveId] = useState<number | null>(null);
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<number | null>(null);
  const [openConvIds, setOpenConvIds] = useState<number[]>(() => {
    const t = storedTab();
    return t?.startsWith("conv:") ? [Number(t.slice(5))] : [];
  });
  // bot 落地页页签同样进打开列表：切到房间/单聊只切换、不关它，点 × 才关自己那一个
  const [openLandingIds, setOpenLandingIds] = useState<number[]>(() => {
    const t = storedTab();
    return t?.startsWith("landing:") ? [Number(t.slice(8))] : [];
  });
  // 当前页签状态（null = 还没选，渲染时按上次页签/第一个 bot 兜底出 effective tab）
  const [tabState, setActiveTab] = useState<Tab | null>(storedTab);
  useEffect(() => {
    if (tabState) { try { localStorage.setItem("ai-team-last-tab", tabState); } catch { /* 仅本次生效 */ } }
  }, [tabState]);
  /* 落地页问候轮换：首次进来用 initialGreetingPick（已避开上次那条）；
   * 之后每次切到另一个 bot 的落地页、或从对话/房间回到落地页，都换一条。 */
  const [greetingPick, setGreetingPick] = useState<GreetingPick>(initialGreetingPick);
  const greetingSeenRef = useRef(false);
  const prevTabGreetingRef = useRef<Tab | null>(null);
  useEffect(() => {
    const prev = prevTabGreetingRef.current;
    prevTabGreetingRef.current = tabState;
    if (!tabState?.startsWith("landing:") || prev === tabState) return;
    if (!greetingSeenRef.current) { greetingSeenRef.current = true; return; }
    setGreetingPick((cur) => nextGreetingPick(cur));
  }, [tabState]);
  /* 跳转定位（全局搜索/房间历史按日期）：anchor 锁定在目标消息前后一页，
   * highlight 高亮目标条几秒；点「回到最新」/正常切页签/发送时解除锚点。 */
  const [msgAnchor, setMsgAnchor] = useState<{ tab: Tab; id: number } | null>(null);
  const [highlightMsgId, setHighlightMsgId] = useState<number | null>(null);
  const [roomHistoryOpen, setRoomHistoryOpen] = useState(false);
  /* 消息分页：只拉当前页签最近 50 条，上滑用游标（beforeId）加载更早；
   * 本地缓存的上次一页先秒开。轮询只刷已加载页数：一页时 8 秒，
   * 加载了很多页后放慢到 30 秒，不把长历史反复全量拉。 */
  const msgTarget = tabState?.startsWith("conv:")
    ? { conversationId: Number(tabState.slice(5)), roomId: null }
    : tabState?.startsWith("room:")
      ? { conversationId: null, roomId: Number(tabState.slice(5)) }
      : null;
  const msgTabKey = msgTarget
    ? (msgTarget.conversationId !== null ? `conv:${msgTarget.conversationId}` : `room:${msgTarget.roomId}`)
    : "none";
  const anchorId = msgAnchor && msgAnchor.tab === msgTabKey ? msgAnchor.id : null;
  const messagesQuery = useInfiniteQuery({
    queryKey: ["messages", msgTabKey, anchorId ?? 0],
    queryFn: ({ pageParam }) => api.getMessages({
      conversationId: msgTarget?.conversationId ?? null,
      roomId: msgTarget?.roomId ?? null,
      beforeId: pageParam,
      aroundId: pageParam === null ? anchorId : null,
      limit: 50,
    }),
    initialPageParam: null as number | null,
    getNextPageParam: (last) => last.hasMore && last.messages.length > 0 ? last.messages[0]?.id : undefined,
    enabled: msgTarget !== null,
    staleTime: 4000,
    // 锚定在历史位置时放慢轮询，阅读位置不被打扰
    refetchInterval: (query) => anchorId !== null ? 30000
      : (query.state.data?.pages.length ?? 1) <= 1 ? 8000 : 30000,
    initialData: () => anchorId === null ? readMsgCache(msgTabKey) : undefined,
    initialDataUpdatedAt: 0,
  });
  const loadedMessages = useMemo(() => {
    const byId = new Map<number, Msg>();
    for (const page of messagesQuery.data?.pages ?? []) {
      for (const m of page.messages) byId.set(m.id, m);
    }
    return [...byId.values()].sort((a, b) => a.id - b.id);
  }, [messagesQuery.data]);
  useEffect(() => {
    const first = messagesQuery.data?.pages[0];
    if (first && msgTabKey !== "none" && anchorId === null) writeMsgCache(msgTabKey, first);
  }, [messagesQuery.data, msgTabKey, anchorId]);
  const memberNames = useMemo(
    () => state.data?.members.map((m) => m.name) ?? [],
    [state.data?.members],
  );
  // 左栏选中态只给被点的那一行：机器人行/对话行/房间行互斥，点哪个哪个变灰
  const [selSource, setSelSource] = useState<"bot" | "conv" | "room" | null>(
    () => storedTab() === "none" ? null : storedTab()?.startsWith("conv:") ? "conv" : storedTab()?.startsWith("landing:") ? "bot" : "room");
  // 右栏详情看哪个 bot：点左栏 bot 时锁定他，未锁定时跟随当前对话 bot
  const [detailBotId, setDetailBotId] = useState<number | null>(null);
  // 模型下拉里展开的 bot 分组（null = 当前 bot，-1 = 全收起）
  const [expandedModelBotId, setExpandedModelBotId] = useState<number | null>(null);
  // 左右侧边栏宽度：拖拽调节、双击恢复默认、localStorage 持久化
  const clampW = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)));
  const savedWidth = (key: string, fallback: number, lo: number, hi: number) => {
    try { const v = Number(localStorage.getItem(key)); return v > 0 ? clampW(v, lo, hi) : fallback; }
    catch { return fallback; }
  };
  const [leftWidth, setLeftWidth] = useState(() => savedWidth("ai-team-left-width", settings.leftWidth, 220, 420));
  const [rightWidth, setRightWidth] = useState(() => savedWidth("ai-team-right-width", settings.rightWidth, 240, 440));
  const [draggingSide, setDraggingSide] = useState<"left" | "right" | null>(null);
  // 右栏（成员详情）：null = 未手动开关，默认展开
  const [rightOpen, setRightOpen] = useState<boolean | null>(null);
  const [isNarrow, setIsNarrow] = useState(() => typeof window !== "undefined" && window.innerWidth < 1024);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 1023px)");
    const onChange = (e: MediaQueryListEvent) => setIsNarrow(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  /* 键盘避让（全站）：visualViewport 高度/偏移写入 --app-h/--app-top
   * （iOS 键盘不缩 dvh，只缩 visualViewport 并上推页面），根容器 fixed
   * 跟着走，输入栏/抽屉/弹窗底边紧贴键盘上沿。键盘开合写
   * html[data-kb]，theme.css 据此收底部安全区留白、短弹窗变底部 sheet。
   * 聚焦任何文本框后，等键盘动画走完把被键盘挡住的框滚到键盘上方，
   * 不用用户自己下拉找（聊天输入栏底锚定，天然贴键盘，不参与滚动；
   * 登录页 data-kb="center" 滚到可视区中部，提交按钮不被挤出）。 */
  useEffect(() => {
    const vv = window.visualViewport;
    const narrowMq = window.matchMedia("(max-width: 1023px)");
    const isEditable = (el: EventTarget | null): el is HTMLElement => {
      if (!(el instanceof HTMLElement)) return false;
      if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
      if (el instanceof HTMLInputElement) {
        return !["file", "range", "checkbox", "radio", "hidden", "button", "submit", "reset", "image", "color"].includes(el.type);
      }
      return el.isContentEditable;
    };
    let focused: HTMLElement | null = null;
    /* Android resizes-content 时 innerHeight 本身收缩，靠与无键盘基线比；
     * 宽度变化（旋转）重置基线。iOS 靠 innerHeight 与 visualViewport 差。 */
    let baseW = window.innerWidth;
    let baseH = window.innerHeight;
    const reveal = (el: HTMLElement) => {
      if (!narrowMq.matches || document.activeElement !== el) return;
      if (el.closest(".composer-shell")) return;
      if (el.dataset.kb === "center") {
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        return;
      }
      const vh = vv?.height ?? window.innerHeight;
      const rect = el.getBoundingClientRect();
      const margin = 14;
      let delta = 0;
      if (rect.bottom > vh - margin) delta = rect.bottom - (vh - margin);
      else if (rect.top < 10) delta = rect.top - 10;
      if (Math.abs(delta) < 4) return;
      /* rect 是缩放后坐标，scrollTop 是未缩放坐标，按界面缩放换算 */
      const scale = el.offsetHeight > 0 ? rect.height / el.offsetHeight : 1;
      let node: HTMLElement | null = el.parentElement;
      while (node && node !== document.body) {
        const oy = getComputedStyle(node).overflowY;
        if ((oy === "auto" || oy === "scroll") && node.scrollHeight > node.clientHeight + 1) break;
        node = node.parentElement;
      }
      const top = delta / (scale || 1);
      if (node && node !== document.body) node.scrollBy({ top, behavior: "smooth" });
      else window.scrollBy({ top, behavior: "smooth" });
    };
    let revealTimer: number | null = null;
    const scheduleReveal = (el: HTMLElement, delays: number[]) => {
      for (const d of delays) window.setTimeout(() => reveal(el), d);
    };
    const update = () => {
      if (window.innerWidth !== baseW) { baseW = window.innerWidth; baseH = window.innerHeight; }
      else if (!focused) baseH = Math.max(baseH, window.innerHeight);
      if (vv && vv.scale <= 1.01) {
        document.documentElement.style.setProperty("--app-h", `${vv.height}px`);
        document.documentElement.style.setProperty("--app-top", `${vv.offsetTop}px`);
      }
      const kbOpen = narrowMq.matches && focused !== null && (
        (vv ? window.innerHeight - vv.height - vv.offsetTop > 80 : false)
        || baseH - window.innerHeight > 120
      );
      if (kbOpen) document.documentElement.dataset.kb = "open";
      else delete document.documentElement.dataset.kb;
      if (focused && narrowMq.matches) {
        if (revealTimer !== null) window.clearTimeout(revealTimer);
        const el = focused;
        revealTimer = window.setTimeout(() => reveal(el), 90);
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      if (!isEditable(e.target)) return;
      focused = e.target;
      update();
      scheduleReveal(focused, [120, 340, 620]);
    };
    const onFocusOut = (e: FocusEvent) => {
      if (isEditable(e.relatedTarget)) return;
      focused = null;
      window.setTimeout(update, 260);
    };
    update();
    vv?.addEventListener("resize", update);
    vv?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      vv?.removeEventListener("resize", update);
      vv?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
      delete document.documentElement.dataset.kb;
    };
  }, []);
  /* 移动端打字时收起底部用量栏：输入框聚焦即隐藏，键盘上方不再夹一条余额栏；
   * 失焦延迟恢复，避免点发送/切页签时布局先跳动导致点偏 */
  const [composerFocused, setComposerFocused] = useState(false);
  const composerBlurTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (composerBlurTimer.current !== null) window.clearTimeout(composerBlurTimer.current);
  }, []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  // 搜索防抖：连打时不逐字过滤重渲染左栏，停 150ms 再过滤/查聊天记录
  const [debouncedSearch, setDebouncedSearch] = useState("");
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedSearch(searchQuery), 150);
    return () => window.clearTimeout(t);
  }, [searchQuery]);
  // 全局聊天搜索：全部单聊+房间消息（服务端 LIKE），结果点开跳原消息定位
  const chatSearchQuery = useQuery({
    queryKey: ["chat-search", debouncedSearch.trim()],
    queryFn: () => api.searchMessages({ query: debouncedSearch.trim(), limit: 50 }),
    enabled: searchOpen && debouncedSearch.trim().length >= 1,
    staleTime: 10000, retry: false,
  });
  // 房间聊天记录索引（按日期分组），面板打开且在房间页时拉
  const historyRoomId = tabState?.startsWith("room:") ? Number(tabState.slice(5)) : null;
  const roomHistoryQuery = useQuery({
    queryKey: ["room-history", historyRoomId],
    queryFn: () => api.getRoomHistory({
      roomId: historyRoomId ?? -1,
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai",
    }),
    enabled: roomHistoryOpen && historyRoomId !== null,
    staleTime: 15000, retry: false,
  });
  const savedSection = (key: string, fallback: boolean) => {
    try {
      const v = localStorage.getItem(key);
      return v === null ? fallback : v !== "0";
    } catch { return fallback; }
  };
  const [botsSectionOpen, setBotsSectionOpen] = useState(() => savedSection("ai-team-sec-bots", settings.botsSectionOpen));
  const [roomSectionOpen, setRoomSectionOpen] = useState(() => savedSection("ai-team-sec-rooms", settings.roomSectionOpen));
  useEffect(() => { try { localStorage.setItem("ai-team-sec-bots", botsSectionOpen ? "1" : "0"); } catch { /* 忽略 */ } }, [botsSectionOpen]);
  useEffect(() => { try { localStorage.setItem("ai-team-sec-rooms", roomSectionOpen ? "1" : "0"); } catch { /* 忽略 */ } }, [roomSectionOpen]);
  useEffect(() => { schedulePersist("ai-team-left-width", String(leftWidth)); }, [leftWidth]);
  useEffect(() => { schedulePersist("ai-team-right-width", String(rightWidth)); }, [rightWidth]);
  // 输入栏选择（目标 bot / 模型 / 思考强度）按对话保存
  type ComposerCfg = { targetId: number | null; model: string; effort: Effort };
  const [cfgMap, setCfgMap] = useState<Record<string, ComposerCfg>>(() => {
    try {
      return JSON.parse(localStorage.getItem("ai-team-composer") ?? "{}") as Record<string, ComposerCfg>;
    } catch { return {}; }
  });
  const [attachMap, setAttachMap] = useState<Record<string, DraftAttachment[]>>({});
  const [composerPop, setComposerPop] = useState<"model" | "effort" | null>(null);
  // 模型列表实时向厂商官网拉（服务端 GET {baseURL}/models 带 Key），
  // 客户端与服务端各缓存 30 分钟（改 bot 配置时服务端失效），不反复打官网
  const expandedBot = state.data?.members.find((m) => m.id === expandedModelBotId);
  const modelsQuery = useQuery({
    queryKey: ["models", expandedModelBotId, expandedBot?.endpoint ?? ""],
    queryFn: async () => {
      // 本地 Ollama 服务端够不到：浏览器直连本机拉模型，失败给可操作指引
      if (expandedBot && expandedBot.accessType === "local" && isLocalLoopback(expandedBot.endpoint)) {
        try {
          return { ok: true, models: await browserFetchModels(expandedBot.endpoint), message: "" };
        } catch {
          return { ok: false, models: [] as string[], message: LOCAL_GUIDANCE };
        }
      }
      return api.listModels({ memberId: expandedModelBotId ?? -1 });
    },
    enabled: composerPop === "model" && expandedModelBotId !== null && expandedModelBotId > 0,
    staleTime: 30 * 60 * 1000, gcTime: 60 * 60 * 1000, retry: false,
  });
  const [dragOver, setDragOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const [draftMap, setDraftMap] = useState<Record<string, string>>({});
  const [draftError, setDraftError] = useState("");
  /* 乐观发送：用户消息先上屏，再逐个 bot 显示「思考中」三点提示，
   * 回复回来（服务端消息刷新到）后整条撤下，由真实消息接替。
   * baselineId = 发送前最后一条消息 id，轮询先带回用户消息/某个 bot 回复时
   * 靠它去重（先撤已上屏的那部分，剩下的 bot 继续思考）。失败保留原消息可重试。 */
  type PendingSend = {
    id: string; tab: Tab; content: string;
    attachments: { name: string; size: number; kind: "image" | "text"; preview?: string }[];
    botIds: number[]; baselineId: number; startedAt: number;
    status: "sending" | "failed"; error: string;
    payload: Parameters<typeof api.sendMessage>[0];
  };
  const [pendingSends, setPendingSends] = useState<PendingSend[]>([]);
  // 思考提示的已等秒数（只在有发送中时每秒跳一次）
  const [nowTick, setNowTick] = useState(() => Date.now());
  const anySendingEarly = pendingSends.some((p) => p.status === "sending");
  useEffect(() => {
    if (!anySendingEarly) return;
    setNowTick(Date.now());
    const t = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [anySendingEarly]);
  const activeTabRef = useRef<Tab>("none");
  const [showJumpBottom, setShowJumpBottom] = useState(false);
  const convSortCacheRef = useRef<{ src: Conversation[]; sorted: Conversation[] } | null>(null);
  const [menuIndex, setMenuIndex] = useState(0);
  const [menuDismissed, setMenuDismissed] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  /* 聊天区输入框浮层高度：滚动区延伸到输入框下方（消息只被输入框
   * 圆角框本身挡住，周围透明可见），底部留白按输入框实际高度算，
   * 滚到底时最后一条完整露在输入框上方。 */
  const composerWrapRef = useRef<HTMLDivElement>(null);
  const [composerH, setComposerH] = useState(96);
  const tabListRef = useRef<HTMLDivElement>(null);
  const edgeTouch = useRef<{ x: number; y: number; mode: "openL" | "closeL" | "openR" | "closeR" } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const [theme, setTheme] = useState<Theme>(() =>
    typeof document !== "undefined" && document.documentElement.dataset.theme === "light" ? "light" : "dark");
  const themeTimer = useRef<number | undefined>(undefined);
  const applyTheme = useCallback((next: Theme) => {
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.dataset.theme = next;
    setTheme(next);
    syncThemeChrome(next);
    window.clearTimeout(themeTimer.current);
    themeTimer.current = window.setTimeout(() => root.classList.remove("theme-switching"), 450);
  }, []);
  // 挂载时按预绘制已确定的主题再同步一次状态栏：壳注入晚于预绘制脚本时也能收到
  useEffect(() => {
    syncThemeChrome(document.documentElement.dataset.theme === "light" ? "light" : "dark");
  }, []);
  /* 设置落盘：本地缓存立即写（首屏秒开），服务端防抖 350ms 存（滑杆连拖不刷接口）；
   * 关设置弹窗（点空白/Esc/×）、切后台、关页面时 flush 立即存，刷新不丢。 */
  const flushSettingsSave = useCallback(() => {
    // 全局设置全功能身份存服务端共享（主人/use 协作者同一份）；只读只存本地
    if (!isKnownFullAccessRef.current) return;
    window.clearTimeout(settingsSaveTimer.current);
    settingsSaveTimer.current = undefined;
    void ensureOk(api.saveSettings({ settings: settingsRef.current }))
      .then(() => setSettingsSaveError(""))
      .catch((e: unknown) => setSettingsSaveError(`设置没存到服务端，刷新后可能恢复旧值：${localizeError(e)}`));
  }, []);
  const persistSettings = useCallback((next: AppSettings) => {
    settingsRef.current = next;
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
      if (next.appearance === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next.appearance);
    } catch { /* 本地缓存写不下不影响服务端保存 */ }
    window.clearTimeout(settingsSaveTimer.current);
    settingsSaveTimer.current = window.setTimeout(flushSettingsSave, 350);
  }, [flushSettingsSave]);
  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    settingsDirtyRef.current = true;
    const next = { ...settingsRef.current, ...patch };
    setSettings(next);
    persistSettings(next);
    if (patch.appearance) {
      const resolved: Theme = patch.appearance === "system"
        ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
        : patch.appearance;
      applyTheme(resolved);
    }
    if (patch.sidebarDefault) setLeftCollapsed(patch.sidebarDefault === "collapsed");
  }, [applyTheme, persistSettings]);
  // 打开时从服务端恢复设置（权威来源）；服务端还没有但本地有旧设置时，把本地的迁上去。
  // 用户已在本页改过设置则不覆盖他的新值（新值已在存服务端）。
  useEffect(() => {
    let cancelled = false;
    void api.getSettings({}).then((r) => {
      if (cancelled) return;
      // 只读身份：服务端设置不下发，本地设置自用，不迁移也不覆盖共享设置
      if (!r.allowed) { settingsLoadedRef.current = true; return; }
      if (r.wallpaperImage) {
        setCustomWallpaper(r.wallpaperImage);
        try { localStorage.setItem(WALLPAPER_IMG_KEY, r.wallpaperImage); } catch { /* 缓存写不下就算了 */ }
      } else {
        // 服务端没壁纸图、本地有：迁上去，之后刷新/换设备都在
        try {
          const localImg = localStorage.getItem(WALLPAPER_IMG_KEY);
          if (localImg && isKnownFullAccessRef.current) void ensureOk(api.saveWallpaper({ image: localImg })).catch(() => undefined);
        } catch { /* 忽略 */ }
      }
      if (settingsDirtyRef.current) return;
      if (r.settings) {
        const next = normalizeSettings(r.settings);
        setSettings(next);
        settingsRef.current = next;
        try {
          localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
          if (next.appearance === "system") localStorage.removeItem(THEME_KEY);
          else localStorage.setItem(THEME_KEY, next.appearance);
        } catch { /* 忽略 */ }
        applyTheme(next.appearance === "system"
          ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark")
          : next.appearance);
        setLeftCollapsed(next.sidebarDefault === "collapsed");
        setLeftWidth(next.leftWidth);
        setRightWidth(next.rightWidth);
        setBotsSectionOpen(next.botsSectionOpen);
        setRoomSectionOpen(next.roomSectionOpen);
      } else if (hadLocalSettingsRef.current) {
        // 服务端还没有设置：把本地的（含当前布局）整体迁上去
        const migrated = {
          ...settingsRef.current, leftWidth, rightWidth, botsSectionOpen, roomSectionOpen,
          sidebarDefault: leftCollapsed ? "collapsed" as const : "expanded" as const,
        };
        settingsRef.current = migrated;
        setSettings(migrated);
        flushSettingsSave();
      }
      settingsLoadedRef.current = true;
    }).catch(() => {
      settingsLoadedRef.current = true;
      if (!cancelled) setSettingsSaveError("设置同步没连上，改动先存在本地，联网后改一次任意设置即可同步");
    });
    return () => { cancelled = true; };
    // 只在打开时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const layoutSyncFirstRef = useRef(true);
  useEffect(() => {
    if (layoutSyncFirstRef.current) { layoutSyncFirstRef.current = false; return; }
    if (!settingsLoadedRef.current) return;
    const cur = settingsRef.current;
    const patch: Partial<AppSettings> = {};
    if (cur.leftWidth !== leftWidth) patch.leftWidth = leftWidth;
    if (cur.rightWidth !== rightWidth) patch.rightWidth = rightWidth;
    if (cur.botsSectionOpen !== botsSectionOpen) patch.botsSectionOpen = botsSectionOpen;
    if (cur.roomSectionOpen !== roomSectionOpen) patch.roomSectionOpen = roomSectionOpen;
    const sidebar = leftCollapsed ? "collapsed" : "expanded";
    if (cur.sidebarDefault !== sidebar) patch.sidebarDefault = sidebar;
    if (Object.keys(patch).length === 0) return;
    const t = window.setTimeout(() => updateSettings(patch), 500);
    return () => window.clearTimeout(t);
  }, [leftWidth, rightWidth, botsSectionOpen, roomSectionOpen, leftCollapsed, updateSettings]);
  // 切后台/关页面前把待存的设置立即发出去，不等防抖
  useEffect(() => {
    const onHide = () => { if (settingsSaveTimer.current !== undefined) flushSettingsSave(); };
    const onVis = () => { if (document.visibilityState === "hidden") onHide(); };
    window.addEventListener("pagehide", onHide);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("pagehide", onHide);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [flushSettingsSave]);
  useEffect(() => {
    if (settings.appearance !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = (e: MediaQueryListEvent) => applyTheme(e.matches ? "light" : "dark");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [settings.appearance, applyTheme]);

  /* 上传壁纸：压到最长边 1600 的 JPEG 再存 localStorage（太大了再压一档），
   * 存不下就地报错，不假装成功。壁纸有模糊/透明层盖着，1600 足够，
   * 比 1920 少占约三成存储、首屏解码也快。 */
  const onWallpaperFile = async (file: File) => {
    setWallpaperError("");
    if (!file.type.startsWith("image/")) { setWallpaperError("这不是图片文件"); return; }
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("bad image"));
        el.src = url;
      });
      const encode = (maxSide: number, quality: number) => {
        const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const g = canvas.getContext("2d");
        if (!g) throw new Error("no canvas");
        g.drawImage(img, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL("image/jpeg", quality);
      };
      let dataUrl = encode(1600, 0.82);
      if (dataUrl.length > 1_400_000) dataUrl = encode(1280, 0.72);
      URL.revokeObjectURL(url);
      setCustomWallpaper(dataUrl);
      try { localStorage.setItem(WALLPAPER_IMG_KEY, dataUrl); } catch { /* 本地缓存写不下，服务端为准 */ }
      updateSettings({ wallpaper: "custom" });
      try {
        if (isKnownFullAccessRef.current) await ensureOk(api.saveWallpaper({ image: dataUrl }));
      } catch (e) {
        setWallpaperError(`壁纸没存到服务端，刷新后可能丢失：${localizeError(e)}`);
      }
    } catch {
      setWallpaperError("这张图片读不出来，换一张试试");
    }
  };
  const clearWallpaper = () => {
    setWallpaperError("");
    if (settings.wallpaper === "custom") {
      try { localStorage.removeItem(WALLPAPER_IMG_KEY); } catch { /* 忽略 */ }
      setCustomWallpaper(null);
      if (isKnownFullAccessRef.current) void ensureOk(api.saveWallpaper({ image: "" })).catch((e: unknown) => {
        setWallpaperError(`壁纸清除没同步到服务端，刷新后可能还在：${localizeError(e)}`);
      });
    }
    updateSettings({ wallpaper: "none" });
  };

  /* 个性化派生值：壁纸背景、强调色变量、侧边栏透明度、气泡圆角、密度。
   * 全部经 CSS 变量挂在根节点，子组件（气泡/侧边栏/输入栏）直接取用。 */
  const wallpaperPreset = WALLPAPER_PRESETS.find((p) => p.id === settings.wallpaper);
  const wallpaperBackground = settings.wallpaper === "custom" && customWallpaper
    ? `url("${customWallpaper}") center / cover no-repeat`
    : wallpaperPreset ? wallpaperPreset[theme] : null;
  const accentVars: Record<string, string> = settings.accent === "neutral" ? {} : ACCENT_VARS[settings.accent][theme];
  const rootStyle = {
    ...accentVars,
    // 界面缩放：theme.css 用 transform scale 整体缩放（zoom 在部分 webview 不生效，
    // 头像等固定像素元素会不跟随）；--ui-scale 同时补偿根宽高与 fixed 层坐标
    "--ui-scale": settings.uiScale / 100,
    "--sidebar-alpha": `${settings.sidebarOpacity}%`,
    "--composer-alpha": `${Math.max(settings.sidebarOpacity, 80)}%`,
    "--bubble-radius": settings.bubbleRadius === "small" ? "8px" : settings.bubbleRadius === "large" ? "24px" : "16px",
    "--bubble-tail": settings.bubbleRadius === "small" ? "3px" : settings.bubbleRadius === "large" ? "8px" : "6px",
    ...(settings.accent !== "neutral"
      ? { "--user-bubble": `color-mix(in srgb, ${accentVars["--accent"]} 24%, var(--surface-alt))` }
      : {}),
  } as CSSProperties;
  const glassBlurCls = settings.sidebarOpacity < 100 ? " glass-blur" : "";
  const compact = settings.density === "compact";
  const bubblePad = compact ? "px-3 py-1.5" : "px-4 py-2.5";

  // 行内「确认」亮着时点别处/Esc = 返回，不删除（与模态框删除确认同逻辑）
  useEffect(() => {
    if (confirmDeleteBotId === null && confirmDeleteConvId === null
      && confirmDeleteFolderId === null && !moveMenu) return;
    const clear = () => {
      setConfirmDeleteBotId(null); setConfirmDeleteConvId(null);
      setConfirmDeleteFolderId(null); setMoveMenu(null);
    };
    const onPointer = (e: PointerEvent) => {
      if ((e.target as Element | null)?.closest("[data-confirm-delete],[data-move-menu]")) return;
      clear();
    };
    const onKey = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") clear(); };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [confirmDeleteBotId, confirmDeleteConvId, confirmDeleteFolderId, moveMenu]);

  /* 全局快捷键：Ctrl/Cmd+K 打开全局搜索；Esc 依次关用量弹层/抽屉/历史/搜索
   * （弹窗、输入栏弹层、确认态、拖拽各自的 Esc 优先，这里不抢）。 */
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "k") {
        if (settingsOpen || memberForm || roomForm || convRename) return;
        e.preventDefault();
        setSearchOpen(true);
        if (isNarrow) setLeftOpen(true);
        else if (leftCollapsed) setLeftCollapsed(false);
        window.setTimeout(() => {
          const el = document.querySelector<HTMLInputElement>("[data-search-input]");
          el?.focus(); el?.select();
        }, 80);
        return;
      }
      if (e.key !== "Escape" || e.isComposing) return;
      if (settingsOpen || memberForm || roomForm || convRename || composerPop || plusOpen
        || moveMenu || confirmDeleteBotId !== null || confirmDeleteConvId !== null
        || confirmDeleteFolderId !== null || dragBotId !== null) return;
      if (usageOpen) setUsageOpen(false);
      else if (leftOpen) setLeftOpen(false);
      else if (rightOpen === true && isNarrow) setRightOpen(false);
      else if (roomHistoryOpen) setRoomHistoryOpen(false);
      else if (searchOpen) { setSearchOpen(false); setSearchQuery(""); }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [settingsOpen, memberForm, roomForm, convRename, composerPop, plusOpen, moveMenu,
    confirmDeleteBotId, confirmDeleteConvId, confirmDeleteFolderId, dragBotId,
    usageOpen, leftOpen, rightOpen, roomHistoryOpen, searchOpen, isNarrow, leftCollapsed]);

  // 确认身份后清掉无权界面状态，不留残入口：非全功能清配置/设置，
  // 无使用权限再清管理模式/房间编辑/文件夹编辑等使用层状态
  useEffect(() => {
    if (!hasFullAccess) {
      setMemberForm(null);
      setSettingsOpen(false);
    }
    if (!canUse) {
      setManageMode(false);
      setRoomForm(null);
      setConvRename(null);
      setFolderEdit(null);
      setMoveMenu(null);
    }
  }, [hasFullAccess, canUse]);
  const data = state.data;
  const lastMsgId = loadedMessages[loadedMessages.length - 1]?.id ?? 0;
  const nearBottomRef = useRef(true);
  const prevTabRef = useRef<Tab | null>(null);
  const prependAnchorRef = useRef<{ height: number; top: number } | null>(null);
  const pageCount = messagesQuery.data?.pages.length ?? 0;
  /* 上滑加载更早一页后保持阅读位置：新内容插在上方，按高度差补偿 scrollTop */
  useEffect(() => {
    const el = scrollRef.current;
    const anchor = prependAnchorRef.current;
    if (!el || !anchor) return;
    prependAnchorRef.current = null;
    el.scrollTop = anchor.top + (el.scrollHeight - anchor.height);
  }, [pageCount]);
  const fetchOlder = useCallback(() => {
    const el = scrollRef.current;
    if (el) prependAnchorRef.current = { height: el.scrollHeight, top: el.scrollTop };
    void messagesQuery.fetchNextPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messagesQuery.fetchNextPage]);
  /* 输入框高度变化（多行输入/附件/状态行）时同步滚动区底部留白；
   * 贴底阅读时保持贴底，不被输入框顶走最后一条。 */
  useEffect(() => {
    const el = composerWrapRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      const h = el.offsetHeight;
      setComposerH((prev) => (Math.abs(prev - h) > 0.5 ? h : prev));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [tabState]);
  useEffect(() => {
    const el = scrollRef.current;
    if (el && nearBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [composerH]);
  const onMessagesScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 160;
    setShowJumpBottom((prev) => (prev === !nearBottomRef.current ? prev : !nearBottomRef.current));
    if (el.scrollTop < 300 && messagesQuery.hasNextPage && !messagesQuery.isFetchingNextPage) {
      fetchOlder();
    }
  };
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const tabChanged = prevTabRef.current !== tabState;
    prevTabRef.current = tabState;
    // 跳转定位（搜索/历史）期间不跟滚到底，交给下方高亮定位 effect
    if (highlightMsgId !== null) { nearBottomRef.current = false; return; }
    // 切页签/首次进来直接到底；同页签新消息只在贴底时跟滚，
    // 上滑看历史时不被轮询带回的新消息拽走。自己发送（pending）必滚。
    if (tabChanged || nearBottomRef.current || pendingSends.some((p) => p.status === "sending")) {
      el.scrollTo({ top: el.scrollHeight, behavior: tabChanged ? "auto" : "smooth" });
      nearBottomRef.current = true;
      setShowJumpBottom(false);
    }
  }, [lastMsgId, tabState, pendingSends, highlightMsgId]);

  /* 跳转定位：目标消息加载出来后滚到居中并高亮几秒，随后只留锚点可继续上滑看 */
  useEffect(() => {
    if (highlightMsgId === null) return;
    if (!loadedMessages.some((m) => m.id === highlightMsgId)) return;
    const el = scrollRef.current?.querySelector(`[data-msg-id="${highlightMsgId}"]`);
    el?.scrollIntoView({ block: "center", behavior: "smooth" });
    nearBottomRef.current = false;
    const t = window.setTimeout(() => setHighlightMsgId(null), 2800);
    return () => window.clearTimeout(t);
  }, [highlightMsgId, loadedMessages]);

  useEffect(() => {
    const t = window.setTimeout(() => {
      const el = inputRef.current;
      if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }
    }, 30);
    return () => window.clearTimeout(t);
  }, [tabState]);
  // 页签横滑时当前页签自动滚入视野（手机页签多时不藏在屏幕外）
  useEffect(() => {
    tabListRef.current?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [tabState]);

  /* 没有有效页签时默认展开第一个 bot 的落地页：页签全关（含最后一个）、首次进入
   * 无上次对话、上次页签已失效都走这里，× 永远有响应。还有开着的页签时先落到
   * 那个；落地页同时右栏拉起该 bot 详情（手机不自动弹抽屉）。没有 bot 时空状态。 */
  useEffect(() => {
    if (!data) return;
    const tabValid = tabState !== null && tabState !== "none" && (tabState.startsWith("conv:")
      ? data.conversations.some((c) => c.id === Number(tabState.slice(5)))
      : tabState.startsWith("landing:")
        ? data.members.some((m) => m.id === Number(tabState.slice(8)) && isBot(m))
        : data.rooms.some((r) => r.id === Number(tabState.slice(5))));
    if (tabValid) return;
    const roomId = openRoomIds.find((id) => data.rooms.some((r) => r.id === id));
    if (roomId !== undefined) { setActiveTab(`room:${roomId}`); setSelSource("room"); return; }
    const convId = openConvIds.find((id) => data.conversations.some((c) => c.id === id));
    if (convId !== undefined) { setActiveTab(`conv:${convId}`); setSelSource("conv"); return; }
    const landingId = openLandingIds.find((id) => data.members.some((m) => m.id === id && isBot(m)));
    if (landingId !== undefined) { setActiveTab(`landing:${landingId}`); setSelSource("bot"); setDetailBotId(landingId); return; }
    const bot = data.members.find((m) => m.id === settings.defaultBotId && isBot(m)) ?? data.members.find(isBot);
    if (!bot) return;
    setOpenLandingIds((ids) => ids.includes(bot.id) ? ids : [...ids, bot.id]);
    setActiveTab(`landing:${bot.id}`);
    setSelSource("bot");
    setDetailBotId(bot.id);
    if (!isNarrow) setRightOpen(true);
  }, [data, tabState, openRoomIds, openConvIds, openLandingIds, isNarrow, settings.defaultBotId]);

  /* 输入栏弹层（推理滑杆 / 模型下拉 / + 菜单）点外部或 Esc 关闭。
   * 关键（iOS 真机）：不能在 pointerdown 时就关弹层——遮罩随之卸载，
   * iOS 会把随后的 touchend/合成 click 重定向到下层元素，下层被点中/
   * 聚焦/选中（桌面探针的原子 click 测不出来）。所以遮罩上的点按
   * 不在这里关，等遮罩自己的 click 才关（遮罩活到 click 落点确定）；
   * 真正落在遮罩外的 pointerdown 关闭时，再吞掉这一次的合成 click。 */
  useEffect(() => {
    if (!composerPop && !plusOpen) return;
    const onPointer = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest("[data-composer-pop],[data-composer-trigger],[data-composer-scrim]")) return;
      setComposerPop(null);
      setPlusOpen(false);
      const swallow = (ev: MouseEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
        cleanup();
      };
      const cleanup = () => document.removeEventListener("click", swallow, true);
      document.addEventListener("click", swallow, true);
      window.setTimeout(cleanup, 400);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setComposerPop(null);
      setPlusOpen(false);
      inputRef.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [composerPop, plusOpen]);

  /* 弹层打开瞬间清掉已有选中（页面文字 + 输入框选区折叠到选区起点），
   * 免得点下拉时下层还留着一块选中高亮；打开期间根节点 .pop-lock 禁选。 */
  useEffect(() => {
    if (!composerPop && !plusOpen) return;
    window.getSelection()?.removeAllRanges();
    const ta = inputRef.current;
    if (ta && ta.selectionStart !== null && ta.selectionEnd !== null && ta.selectionStart !== ta.selectionEnd) {
      ta.setSelectionRange(ta.selectionStart, ta.selectionStart);
    }
  }, [composerPop, plusOpen]);

  if (state.isPending) return (
    <div className="app-root flex flex-col bg-[var(--bg)]" role="status" aria-label="正在打开聊天">
      <DesktopTitleBar />
      <div className="flex min-h-0 flex-1">
      <div className="hidden w-[280px] shrink-0 space-y-3 border-r border-[var(--border)] bg-[var(--panel)] p-4 md:block">
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="flex items-center gap-3 py-1">
            <div className="skeleton h-9 w-9 shrink-0" />
            <div className="flex-1 space-y-2"><div className="skeleton h-3 w-2/5" /><div className="skeleton h-3 w-3/4" /></div>
          </div>
        ))}
      </div>
      <div className="flex flex-1 flex-col justify-end gap-4 p-6 sm:p-10">
        <div className="skeleton h-4 w-1/3" />
        <div className="skeleton h-4 w-2/3" />
        <div className="skeleton mt-4 h-16 w-full rounded-3xl" />
      </div>
      </div>
    </div>
  );
  // 只认服务端新鲜返回的身份：本地缓存秒开时 viewer 是占位 guest，
  // 不能据此把 Muse 主人挡在登录页（dataUpdatedAt=0 表示还没拉到服务端）
  if (data?.viewer.mode === "guest" && state.dataUpdatedAt > 0) return (
    <div className="app-root flex flex-col">
      <DesktopTitleBar />
      <div className="min-h-0 flex-1">
        <AuthPage onDone={() => {
          try { localStorage.removeItem(META_CACHE_KEY); localStorage.removeItem(MSG_CACHE_KEY); } catch { /* 忽略 */ }
          queryClient.clear();
          void state.refetch();
        }} />
      </div>
    </div>
  );
  if (state.error || !data) return (
    <div className="app-root flex flex-col bg-[var(--bg)]">
      <DesktopTitleBar />
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
        <p className="text-[var(--text)]">没打开成功。</p>
        <button type="button" className="rounded-full bg-[var(--btn-bg)] px-5 text-[var(--btn-text)]" onClick={() => state.refetch()}>重试</button>
      </div>
    </div>
  );

  const memberMap = new Map(data.members.map((m) => [m.id, m]));
  const memberById = (id: number | null | undefined) => (id === null || id === undefined ? undefined : memberMap.get(id));
  // 机器人列表最上方 bot = 默认 bot：没选谁时顶头像、房间 chip 选中态、默认回复都归他，
  // 三处判定统一，不再秘书优先兜底（否则 chip 选中 DeepSeek、顶头像却显示首位 moby）
  const firstBot = data.members.find(isBot) ?? data.members[0];
  const defaultBot = data.members.find((m) => m.id === settings.defaultBotId && isBot(m)) ?? firstBot;
  // effective 页签：状态里的页签还存在就用它（上次对话）；没有有效页签（全关/首次进入/
  // 已失效）同步兜底到还开着的页签，再兜底第一个 bot 的空白/已有单聊，
  // 与上方 effect 的落点一致，避免先闪一帧空状态或房间。第一个 bot 还没有单聊时
  // 先是 "none"，effect 新建空白单聊后切过去。
  const tabValid = tabState !== null && tabState !== "none" && (tabState.startsWith("conv:")
    ? data.conversations.some((c) => c.id === Number(tabState.slice(5)))
    : tabState.startsWith("landing:")
      ? data.members.some((m) => m.id === Number(tabState.slice(8)) && isBot(m))
      : data.rooms.some((r) => r.id === Number(tabState.slice(5))));
  const fallbackRoomId = openRoomIds.find((id) => data.rooms.some((r) => r.id === id));
  const fallbackConvId = openConvIds.find((id) => data.conversations.some((c) => c.id === id));
  const fallbackLandingId = openLandingIds.find((id) => data.members.some((m) => m.id === id && isBot(m)));
  const activeTab: Tab = tabValid && tabState ? tabState
    : fallbackRoomId !== undefined ? `room:${fallbackRoomId}`
    : fallbackConvId !== undefined ? `conv:${fallbackConvId}`
    : fallbackLandingId !== undefined ? `landing:${fallbackLandingId}`
    : defaultBot && isBot(defaultBot) ? `landing:${defaultBot.id}`
    : "none";
  const landingBot = activeTab.startsWith("landing:")
    ? data.members.find((m) => m.id === Number(activeTab.slice(8)))
    : undefined;
  // 落地页问候文案（时段 + 随机轮换，见 greetingPools / greetingPick）
  // 问候署名：协作者用自己名字（共享设置里的名字是主人的，不冒充）；
  // 注册用户没填名字用注册昵称；主人用设置里的名字，没填就无名问候
  const greetingName = data.viewer.mode === "muse-collaborator"
    ? data.viewer.name ?? ""
    : settings.userName.trim()
      || (data.viewer.mode === "auth-user" ? data.viewer.name ?? "" : "");
  const greeting = landingBot ? greetingPools(greetingName, landingBot.name) : null;
  const greetingTitle = greeting?.titles[greetingPick.titleIdx % greeting.titles.length] ?? "今天聊点什么？";
  const greetingSubtitle = greeting?.subtitles[greetingPick.subIdx % greeting.subtitles.length] ?? "";
  const activeConv = activeTab.startsWith("conv:") ? data.conversations.find((c) => c.id === Number(activeTab.slice(5))) : undefined;
  const activeConvBot = activeConv ? memberById(activeConv.memberId) : undefined;
  const activeRoom = activeTab.startsWith("room:")
    ? data.rooms.find((r) => r.id === Number(activeTab.slice(5))) ?? data.rooms[0]
    : undefined;
  // 房间成员按加入顺序解析（拼合头像 tile 顺序与成员 chip 一致）
  const roomMemberList = (room: Room) => room.memberIds
    .map((id) => memberById(id))
    .filter((m): m is Member => !!m && isBot(m));
  const roomMembers = activeRoom ? roomMemberList(activeRoom) : [];

  const defaultCfg: ComposerCfg = { targetId: null, model: "", effort: settings.defaultEffort };
  const cfg: ComposerCfg = cfgMap[activeTab] ?? defaultCfg;
  const updateCfg = (patch: Partial<ComposerCfg>) => {
    setCfgMap((prev) => {
      const next = { ...prev, [activeTab]: { ...(prev[activeTab] ?? defaultCfg), ...patch } };
      schedulePersist("ai-team-composer", JSON.stringify(next));
      return next;
    });
  };
  // 房间默认回复 bot 只选已配置的；房内没人已配置时才落到第一个成员（发送时提示先配置）
  const currentBot = landingBot ?? activeConvBot
    ?? (activeRoom
      ? roomMembers.find((m) => m.id === cfg.targetId && botConfigured(m))
        ?? roomMembers.find((m) => m.id === defaultBot?.id && botConfigured(m))
        ?? roomMembers.find((m) => botConfigured(m))
        ?? roomMembers[0]
      : data.members.find((m) => m.id === cfg.targetId && isBot(m))
        ?? defaultBot);
  const selectedModel = cfg.model || currentBot?.model || "";
  const detailBot = (detailBotId !== null ? memberById(detailBotId) : undefined) ?? currentBot;
  // 左栏最上方大头像：选中谁显示谁（点 bot 行 / 打开单聊 / 房间里选了回复 bot），
  // 没有 bot 被选中时默认显示机器人列表最上方 bot 的头像
  const selectedBot = (selSource === "bot"
      ? (detailBotId !== null ? memberById(detailBotId) : undefined) ?? activeConvBot
      : undefined)
    ?? landingBot
    ?? activeConvBot
    ?? (activeRoom ? roomMembers.find((m) => m.id === cfg.targetId) : undefined);
  const topBot = selectedBot ?? defaultBot;
  // 模型下拉按 bot 分组（Alma 式）：展开的 bot 实时拉官网模型列表，不写死
  activeTabRef.current = activeTab;
  // 草稿与附件按页签隔离：切到别的 bot/房间不会把写一半的话和附件带过去
  const draft = draftMap[activeTab] ?? "";
  const setDraft = (v: string | ((d: string) => string)) =>
    setDraftMap((prev) => ({ ...prev, [activeTab]: typeof v === "function" ? v(prev[activeTab] ?? "") : v }));
  const attachments = attachMap[activeTab] ?? [];
  const setAttachments = (v: DraftAttachment[] | ((a: DraftAttachment[]) => DraftAttachment[])) =>
    setAttachMap((prev) => ({ ...prev, [activeTab]: typeof v === "function" ? v(prev[activeTab] ?? []) : v }));
  // 删会话/房间/bot、清空时连带清掉对应页签的草稿/附件/输入栏配置/待发条，不留幽灵状态
  const pruneTabState = (tabs: string[]) => {
    if (tabs.length === 0) return;
    const drop = new Set(tabs);
    setDraftMap((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !drop.has(k))));
    setAttachMap((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !drop.has(k))));
    setCfgMap((prev) => {
      const next = Object.fromEntries(Object.entries(prev).filter(([k]) => !drop.has(k)));
      schedulePersist("ai-team-composer", JSON.stringify(next));
      return next;
    });
    setPendingSends((prev) => prev.filter((x) => !drop.has(x.tab)));
  };
  const modelGroups = landingBot ? [landingBot]
    : activeConvBot ? [activeConvBot]
    : activeRoom ? roomMembers
    : data.members.filter(isBot);

  const addFiles = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;
    const added: DraftAttachment[] = [];
    const errors: string[] = [];
    for (const file of list) {
      if (attachments.length + added.length >= 4) { errors.push("一次最多带 4 个附件"); break; }
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      if (file.type.startsWith("image/")) {
        if (file.size > 5 * 1024 * 1024) { errors.push(`图片「${file.name}」超过 5MB，压缩后再加`); continue; }
        try {
          const processed = await processImage(file);
          added.push({ id, name: file.name, mime: processed.mime, size: file.size, kind: "image", preview: processed.dataUrl, imageBase64: processed.base64, thumbBase64: processed.thumbBase64 });
        } catch { errors.push(`图片「${file.name}」读取失败，换一张试试`); }
      } else if (isTextFile(file)) {
        if (file.size > 200 * 1024) { errors.push(`文件「${file.name}」超过 200KB，只支持较小的文本文件`); continue; }
        const raw = await file.text().catch(() => "");
        if (!raw) { errors.push(`文件「${file.name}」是空的或读不出来`); continue; }
        if (raw.length > 12000) errors.push(`「${file.name}」较长，只附带前 12000 字给 bot`);
        added.push({ id, name: file.name, mime: file.type || "text/plain", size: file.size, kind: "text", text: raw.slice(0, 12000) });
      } else {
        errors.push(`「${file.name}」暂不支持，只支持图片和文本类文件（txt/md/json/csv/代码等）`);
      }
    }
    if (added.length) setAttachments((prev) => [...prev, ...added].slice(0, 4));
    if (errors.length) setNotice(errors.join("；"), "error");
    inputRef.current?.focus();
  };
  const pasteLongText = async () => {
    setPlusOpen(false);
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) { setNotice("剪贴板是空的，先复制一段文字再粘贴"); return; }
      setDraft((d) => (d ? `${d}\n${text}` : text));
      inputRef.current?.focus();
      window.setTimeout(() => {
        const el = inputRef.current;
        if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 160)}px`; }
      }, 30);
    } catch {
      setNotice("浏览器不让直接读剪贴板，在输入框里按 Ctrl+V 粘贴即可");
      inputRef.current?.focus();
    }
  };

  const openConversation = (conv: Conversation, source: "bot" | "conv" = "conv") => {
    setMsgAnchor(null); setHighlightMsgId(null);
    setSelSource(source);
    setOpenConvIds((ids) => ids.includes(conv.id) ? ids : [...ids, conv.id]);
    setActiveTab(`conv:${conv.id}`);
    setDetailBotId(conv.memberId);
    setLeftOpen(false);
    if (isNarrow) setRightOpen(false);
  };
  // 关页签只关页签不删数据、只动自己那一个；关的是当前页签就落到还开着的下一个，
  // 一个都不剩就置 "none"，随即由默认展开 effect 打开第一个 bot 的聊天（不碰其他页签）。
  const nextOpenTab = (rooms: number[], convs: number[], landings: number[]) => {
    const roomId = rooms.find((id) => data.rooms.some((r) => r.id === id));
    if (roomId !== undefined) { setActiveTab(`room:${roomId}`); setSelSource("room"); return; }
    const convId = convs.find((id) => data.conversations.some((c) => c.id === id));
    if (convId !== undefined) { setActiveTab(`conv:${convId}`); setSelSource("conv"); return; }
    const landingId = landings.find((id) => data.members.some((m) => m.id === id && isBot(m)));
    if (landingId !== undefined) { setActiveTab(`landing:${landingId}`); setSelSource("bot"); setDetailBotId(landingId); return; }
    setActiveTab("none"); setSelSource(null);
  };
  const closeConvTab = (id: number) => {
    const convs = openConvIds.filter((x) => x !== id);
    setOpenConvIds(convs);
    if (activeTab === `conv:${id}`) nextOpenTab(openRoomIds, convs, openLandingIds);
  };
  const closeLandingTab = (id: number) => {
    const landings = openLandingIds.filter((x) => x !== id);
    setOpenLandingIds(landings);
    if (activeTab === `landing:${id}`) nextOpenTab(openRoomIds, openConvIds, landings);
  };
  const enterRoom = (room: Room) => {
    setMsgAnchor(null); setHighlightMsgId(null);
    setSelSource("room");
    if (isNarrow) setRightOpen(false);
    setOpenRoomIds((ids) => ids.includes(room.id) ? ids : [...ids, room.id]);
    setActiveTab(`room:${room.id}`);
    setLeftOpen(false);
  };
  const closeRoomTab = (id: number) => {
    const rooms = openRoomIds.filter((x) => x !== id);
    setOpenRoomIds(rooms);
    if (activeTab === `room:${id}`) nextOpenTab(rooms, openConvIds, openLandingIds);
  };
  /* 跳到某条消息定位（全局搜索结果 / 房间历史按日期）：切页签 + 锚定该条前后一页 + 高亮 */
  const jumpToMessage = (tab: Tab, messageId: number) => {
    if (tab.startsWith("room:")) {
      const id = Number(tab.slice(5));
      setOpenRoomIds((ids) => ids.includes(id) ? ids : [...ids, id]);
      setSelSource("room");
    } else if (tab.startsWith("conv:")) {
      const id = Number(tab.slice(5));
      setOpenConvIds((ids) => ids.includes(id) ? ids : [...ids, id]);
      setSelSource("conv");
      const conv = data.conversations.find((c) => c.id === id);
      if (conv) setDetailBotId(conv.memberId);
    }
    nearBottomRef.current = false;
    setMsgAnchor({ tab, id: messageId });
    setHighlightMsgId(messageId);
    setActiveTab(tab);
    setLeftOpen(false);
  };
  const backToLatest = () => {
    setMsgAnchor(null);
    setHighlightMsgId(null);
    nearBottomRef.current = true;
    window.setTimeout(() => {
      const el = scrollRef.current;
      el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }, 60);
  };
  // 单击 bot 显示该 bot 的落地页（居中头像 + 大输入框，发消息进与他的单聊），
  // 同时右栏拉起显示他的详情。主人行只拉起详情。
  const enterBot = (m: Member) => {
    setMsgAnchor(null); setHighlightMsgId(null);
    setSelSource("bot");
    setDetailBotId(m.id);
    if (!isNarrow) setRightOpen(true);
    setLeftOpen(false);
    const keepFocus = () => window.requestAnimationFrame(() => {
      if (document.activeElement === document.body) {
        document.querySelector<HTMLElement>(`[data-bot-row="${m.id}"]`)?.focus({ preventScroll: true });
      }
    });
    if (!isBot(m)) { keepFocus(); return; }
    setOpenLandingIds((ids) => ids.includes(m.id) ? ids : [...ids, m.id]);
    setActiveTab(`landing:${m.id}`);
    keepFocus();
  };
  // 左上角新对话：进当前 bot 的落地页，焦点落输入框
  const newConversation = () => {
    setLeftOpen(false);
    if (currentBot && isBot(currentBot)) {
      enterBot(currentBot);
      window.setTimeout(() => inputRef.current?.focus(), 80);
    } else if (hasFullAccess) {
      setMemberForm("new");
    } else {
      setNotice("还没有可聊的 bot，等主人添加并配置好再来");
    }
  };

  const runCommand = (raw: string): boolean => {
    const text = raw.trim();
    if (!text.startsWith("/")) return false;
    const head = text.split(/\s+/)[0] ?? "";
    if (head === "/成员") { if (hasFullAccess) setMemberForm("new"); else setNotice("只读身份不能添加 bot"); return true; }
    return false;
  };

  // @提及解析：同一位置名字长的优先（@DeepSeekPro 只触发 DeepSeekPro，不连带 DeepSeek），
  // 按出现顺序去重、最多 4 位；与服务端同一判定。
  function mentionedBots(content: string, pool: Member[]): Member[] {
    const matches: { m: Member; start: number; end: number }[] = [];
    for (const m of pool) {
      const needle = `@${m.name}`;
      let idx = content.indexOf(needle);
      while (idx >= 0) {
        matches.push({ m, start: idx, end: idx + needle.length });
        idx = content.indexOf(needle, idx + 1);
      }
    }
    matches.sort((a, b) => a.start - b.start || b.end - a.end);
    const picked: Member[] = [];
    let coveredUntil = -1;
    for (const hit of matches) {
      if (hit.start < coveredUntil) continue;
      coveredUntil = hit.end;
      if (!picked.some((x) => x.id === hit.m.id)) picked.push(hit.m);
      if (picked.length >= 4) break;
    }
    return picked;
  }
  // 这条消息会由哪些 bot 回复（与服务端判定一致，思考提示按 bot 逐个显示）：
  // 单聊就是对方；房间 @ 谁谁回复（只限房内、最多 4 位），没 @ 由所选 bot 回复。
  const respondingBotIds = (content: string): number[] => {
    if (activeConvBot) return [activeConvBot.id];
    if (!activeRoom) return currentBot ? [currentBot.id] : [];
    // @所有bot：房内已配置 bot 依次回复（未配置跳过，服务端系统提示），思考提示逐个显示
    if (content.includes("@所有bot")) {
      return roomMembers.filter(botConfigured).map((m) => m.id);
    }
    const mentioned = mentionedBots(content, roomMembers);
    // 未配置的 bot 不会回复（服务端回系统提示先去配置），不给它思考提示
    if (mentioned.length > 0) return mentioned.filter(botConfigured).map((m) => m.id);
    const target = roomMembers.find((m) => m.id === currentBot?.id) ?? roomMembers[0];
    return target && botConfigured(target) ? [target.id] : [];
  };
  const dispatchSend = (pending: PendingSend) => {
    send.mutate(pending.payload, {
      onSuccess: async (result) => {
        // 本地 Ollama 的回复服务端够不到：浏览器直连本机逐个生成，再写回消息流；
        // 思考提示保持到全部写回为止，失败也写一条如实报错的消息（带可操作指引）
        for (const job of result.pendingLocal) {
          try {
            const reply = await browserChat(job.endpoint, job.model, job.turns);
            await api.postLocalReply({
              memberId: job.memberId, conversationId: job.conversationId, roomId: job.roomId,
              content: reply.text, promptTokens: reply.promptTokens,
              completionTokens: reply.completionTokens,
            });
          } catch (e) {
            const detail = e instanceof Error && e.message && !/fetch|network|abort/i.test(e.message)
              ? `（${e.message}）` : "";
            await api.postLocalReply({
              memberId: job.memberId, conversationId: job.conversationId, roomId: job.roomId,
              content: `⚠️ 调用 ${job.memberName} 失败${detail}：${LOCAL_GUIDANCE}`,
              promptTokens: 0, completionTokens: 0,
            }).catch(() => undefined);
          }
        }
        // 先把服务端真实消息（用户消息 + bot 回复）拉回来，再撤乐观条，不闪空
        await invalidateAll();
        setPendingSends((prev) => prev.filter((p) => p.id !== pending.id));
      },
      onError: (e) => {
        setPendingSends((prev) => prev.map((p) => p.id === pending.id
          ? { ...p, status: "failed" as const, error: localizeError(e) } : p));
        if (pending.tab !== activeTabRef.current) {
          setNotice(`有条消息没发出去：${localizeError(e)}（切回原对话可重试）`, "error");
        }
        void invalidateAll();
      },
    });
  };
  const anySending = pendingSends.some((p) => p.status === "sending");
  const submitDraft = async () => {
    if (anySending || createConversation.isPending) return;
    const content = draft.trim();
    if (!content && attachments.length === 0) { setDraftError("先写点内容或添加附件再发送"); return; }
    if (!activeConv && !landingBot && attachments.length === 0 && content.startsWith("/") && runCommand(content)) {
      setDraft(""); setDraftError("");
      return;
    }
    setDraftError(""); setDraft("");
    setMsgAnchor(null); setHighlightMsgId(null);
    const sentAttachments = attachments;
    setAttachments([]);
    setComposerPop(null); setPlusOpen(false);
    if (inputRef.current) inputRef.current.style.height = "auto";
    // 落地页发送：先建（或复用空白）与该 bot 的单聊，再把消息发进去并切到单聊页签
    let convId = activeConv?.id ?? null;
    let tab: Tab = activeTab;
    if (landingBot) {
      try {
        const r = await createConversation.mutateAsync({
          memberId: landingBot.id,
          title: content ? content.slice(0, 24) : "附件",
        });
        convId = r.id;
        tab = `conv:${r.id}`;
        // 落地页页签就地变成单聊页签，不留两个同 bot 页签
        setOpenLandingIds((ids) => ids.filter((x) => x !== landingBot.id));
        setOpenConvIds((ids) => ids.includes(r.id) ? ids : [...ids, r.id]);
        setCfgMap((prev) => {
          const next = { ...prev, [tab]: { ...(prev[activeTab] ?? defaultCfg), targetId: landingBot.id } };
          schedulePersist("ai-team-composer", JSON.stringify(next));
          return next;
        });
        setActiveTab(tab);
        setSelSource("conv");
        setDetailBotId(landingBot.id);
      } catch (e) {
        setDraft(content);
        setAttachments(sentAttachments);
        setDraftError(localizeError(e));
        return;
      }
    }
    const pending: PendingSend = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tab,
      content,
      attachments: sentAttachments.map((a) => ({ name: a.name, size: a.size, kind: a.kind, preview: a.preview })),
      botIds: landingBot ? [landingBot.id] : respondingBotIds(content),
      baselineId: loadedMessages.reduce((max, msg) => Math.max(max, msg.id), 0),
      startedAt: Date.now(),
      status: "sending",
      error: "",
      payload: {
        content,
        conversationId: convId,
        roomId: convId ? null : activeRoom?.id ?? null,
        targetMemberId: convId ? null : currentBot?.id ?? null,
        modelOverride: selectedModel,
        reasoningEffort: cfg.effort,
        attachments: sentAttachments.map((a) => ({
          name: a.name, mime: a.mime, size: a.size, kind: a.kind,
          imageBase64: a.imageBase64 ?? "", thumbBase64: a.thumbBase64 ?? "", text: a.text ?? "",
        })),
      },
    };
    // 用户消息先上屏 + bot 思考提示，随后才发请求
    setPendingSends((prev) => [...prev, pending]);
    dispatchSend(pending);
  };
  /* bot 回复失败消息（⚠️ 调用…失败）下方「重新发送」：把上一条用户消息原样再发一次 */
  const resendPrevious = (content: string, botId: number | null) => {
    if (anySending || !content.trim()) return;
    const pending: PendingSend = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      tab: activeTab, content, attachments: [],
      botIds: botId !== null ? [botId] : respondingBotIds(content),
      baselineId: loadedMessages.reduce((max, msg) => Math.max(max, msg.id), 0),
      startedAt: Date.now(), status: "sending", error: "",
      payload: {
        content,
        conversationId: activeConv?.id ?? null,
        roomId: activeConv ? null : activeRoom?.id ?? null,
        targetMemberId: activeConv ? null : currentBot?.id ?? null,
        modelOverride: selectedModel, reasoningEffort: cfg.effort, attachments: [],
      },
    };
    setPendingSends((prev) => [...prev, pending]);
    dispatchSend(pending);
  };
  /* 等太久还没回复（厂商超时/连接中断）：放弃等待这条、原样重发。
   * 原请求可能稍后仍落一条回复，重发前文案里说清可能重复。 */
  const forceRetrySend = (pending: PendingSend) => {
    const next: PendingSend = {
      ...pending, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      status: "sending", error: "", startedAt: Date.now(),
      baselineId: loadedMessages.reduce((max, msg) => Math.max(max, msg.id), 0),
    };
    setPendingSends((prev) => [...prev.filter((x) => x.id !== pending.id), next]);
    dispatchSend(next);
  };
  const retrySend = (pending: PendingSend) => {
    if (anySending) return;
    const next: PendingSend = {
      ...pending, status: "sending", error: "", startedAt: Date.now(),
      baselineId: loadedMessages.reduce((max, msg) => Math.max(max, msg.id), 0),
    };
    setPendingSends((prev) => prev.map((p) => p.id === pending.id ? next : p));
    dispatchSend(next);
  };
  const mentionMatch = draft.match(/@([^\s@]*)$/);
  const slashOpen = draft.startsWith("/") && !draft.includes(" ") && !menuDismissed;
  const slashCandidates = slashOpen && hasFullAccess ? COMMANDS.filter((c) => c.cmd.startsWith(draft)) : [];
  /* @ 提示：房间里首项是「所有bot」（房内已配置依次回复、未配置跳过），
   * 其后是房内 bot；单聊/落地页只有 bot 本人列表。输入已打的字过滤。 */
  type MentionCandidate = { kind: "all" } | { kind: "member"; m: Member };
  const mentionQuery = (mentionMatch?.[1] ?? "").toLowerCase();
  const mentionCandidates: MentionCandidate[] = mentionMatch && !menuDismissed && !landingBot
    ? [
        ...(activeRoom && "所有bot".includes(mentionQuery) ? [{ kind: "all" } as MentionCandidate] : []),
        ...(activeRoom ? roomMembers : data.members.filter(isBot))
          .filter((m) => m.name.toLowerCase().includes(mentionQuery))
          .map((m): MentionCandidate => ({ kind: "member", m })),
      ]
    : [];
  const menuCount = slashOpen ? slashCandidates.length : mentionCandidates.length;
  const pickMention = (c: MentionCandidate) => {
    setDraft((d) => d.replace(/@([^\s@]*)$/, c.kind === "all" ? "@所有bot " : `@${c.m.name} `));
    setMenuDismissed(false);
    inputRef.current?.focus();
  };
  const pickMenuItem = (idx: number) => {
    if (slashOpen) {
      const c = slashCandidates[idx];
      if (c) { setDraft(""); runCommand(c.cmd); }
    } else {
      const c = mentionCandidates[idx];
      if (c) pickMention(c);
    }
  };
  const onDraftKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    // 中文输入法选词的回车不能误发消息
    if (e.nativeEvent.isComposing) return;
    if (menuCount > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setMenuIndex((i) => (i + (e.key === "ArrowDown" ? 1 : -1) + menuCount) % menuCount);
      return;
    }
    if (menuCount > 0 && e.key === "Escape") { e.preventDefault(); setMenuDismissed(true); return; }
    if (e.key === "Enter" && !e.shiftKey && menuCount > 0 && (slashOpen || mentionMatch)) {
      e.preventDefault();
      pickMenuItem(Math.min(menuIndex, menuCount - 1));
      return;
    }
    const sendCombo = settings.sendKey === "enter"
      ? e.key === "Enter" && !e.shiftKey
      : e.key === "Enter" && (e.ctrlKey || e.metaKey);
    if (sendCombo) { e.preventDefault(); void submitDraft(); }
  };

  /* ---------- 左栏：机器人（批量放 bot，可折叠；平时干净，管理模式增删/编辑/排序） ---------- */
  const moveBot = (m: Member, dir: -1 | 1, groupIds?: number[]) => {
    const ids = data.members.map((x) => x.id);
    const group = groupIds && groupIds.length > 0 ? groupIds : ids;
    const gi = group.indexOf(m.id);
    const neighborId = group[gi + dir];
    if (gi < 0 || neighborId === undefined) return;
    const idx = ids.indexOf(m.id);
    const swap = ids.indexOf(neighborId);
    if (idx < 0 || swap < 0) return;
    ids[idx] = neighborId; ids[swap] = m.id;
    reorderMembers.mutate({ ids });
  };
  // 删 bot（已配置的也一样能删）：服务端连单聊一起删、移出所有房间；
  // 这里同步清掉它单聊的开着页签与右栏详情，当前页签失效由兜底 effect 落到别处
  const deleteBot = async (id: number) => {
    const convIds = data.conversations.filter((c) => c.memberId === id).map((c) => c.id);
    await deleteMember.mutateAsync(id);
    setOpenConvIds((prev) => prev.filter((x) => !convIds.includes(x)));
    setOpenLandingIds((prev) => prev.filter((x) => x !== id));
    pruneTabState([`landing:${id}`, ...convIds.map((c) => `conv:${c}`)]);
    if (detailBotId === id) setDetailBotId(null);
  };
  // 管理模式「移动到文件夹」菜单：fixed 定位不被左栏滚动区裁剪，坐标按界面缩放换算
  const openMoveMenu = (e: { currentTarget: HTMLElement }, memberId: number) => {
    const r = e.currentTarget.getBoundingClientRect();
    const scale = settings.uiScale / 100;
    const estH = 52 + (data.folders.length + 2) * 38;
    setMoveMenu((prev) => (prev?.memberId === memberId ? null : {
      memberId,
      x: Math.min(Math.max(8, (r.right - 190) / scale), Math.max(8, window.innerWidth / scale - 198)),
      y: Math.min((r.bottom + 4) / scale, Math.max(8, window.innerHeight / scale - estH - 8)),
    }));
  };
  /* bot 行指针拖拽进出文件夹：鼠标按住移动即拖，触屏长按 380ms 激活（先滑走则当滚动取消）；
   * 拖动有跟随影子，悬停文件夹/未分类区高亮，松手落入；拖完吞掉随后的 click，不误进聊天 */
  const dragTargetAt = (x: number, y: number): number | "none" | null => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-folder-drop]");
    const raw = el?.dataset.folderDrop;
    return raw === undefined ? null : raw === "none" ? "none" as const : Number(raw);
  };
  const updateDragTarget = (x: number, y: number) => {
    const target = dragTargetAt(x, y);
    dragTargetRef.current = target;
    setDragOverFolder((prev) => (prev === target ? prev : target));
  };
  /* 结束一次指针会话：drop 时按松手坐标现算落点（不依赖最后一帧 move 的缓存），
   * 真落入才调 moveMemberToFolder 持久化；没激活（普通点击）什么都不做，
   * click 照常落到 bot 按钮上进落地页。 */
  const endBotDrag = (drop: boolean, x?: number, y?: number) => {
    const sess = dragSessionRef.current;
    if (!sess) return;
    if (sess.timer) window.clearTimeout(sess.timer);
    sess.cleanup();
    const target = drop && x !== undefined && y !== undefined
      ? dragTargetAt(x, y)
      : dragTargetRef.current;
    dragSessionRef.current = null;
    dragTargetRef.current = null;
    setDragBotId(null); setDragOverFolder(null); setDragGhost(null);
    if (!sess.active) return;
    // 拖完随后的 click 吞掉，不误进落地页/误触行内按钮
    suppressBotClickUntilRef.current = Date.now() + 600;
    if (!drop || target === null) return;
    const member = data.members.find((m) => m.id === sess.memberId);
    const folderId = target === "none" ? null : target;
    if (member && member.folderId !== folderId) {
      moveMemberToFolder.mutate({ memberId: member.id, folderId });
    }
  };
  /* 拖拽监听挂 window、不做 setPointerCapture：捕获会把 pointerup/click
   * 重定向到 li，bot 按钮收不到 click（普通点击没反应就是这么来的）。
   * 鼠标移动超过 6px 阈值才激活拖拽，阈值内松手 = 普通点击；
   * 触屏长按 380ms 激活，先滑走当滚动取消。 */
  const botDragProps = (m: Member, draggable = true) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLLIElement>) => {
      if (!canUse || !draggable || data.folders.length === 0) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      // 管理模式里行内按钮（排序/编辑/删除/移动菜单）不触发拖动
      if (manageMode && (e.target as HTMLElement).closest("button")) return;
      if (dragSessionRef.current) endBotDrag(false);
      const touch = e.pointerType !== "mouse";
      const sess: NonNullable<typeof dragSessionRef.current> = {
        memberId: m.id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY,
        active: false, touch, timer: null,
        scrollEl: e.currentTarget.closest<HTMLElement>(".slim-scroll"),
        cleanup: () => undefined,
      };
      const onMove = (ev: PointerEvent) => {
        if (dragSessionRef.current !== sess || ev.pointerId !== sess.pointerId) return;
        if (!sess.active) {
          const dist = Math.hypot(ev.clientX - sess.startX, ev.clientY - sess.startY);
          if (sess.touch) {
            // 长按未激活就滑动 = 想滚列表，放弃拖动
            if (dist > 10) endBotDrag(false);
            return;
          }
          if (dist < 6) return;
          sess.active = true;
          setDragBotId(sess.memberId);
        }
        ev.preventDefault();
        setDragGhost({ x: ev.clientX, y: ev.clientY });
        updateDragTarget(ev.clientX, ev.clientY);
        const sc = sess.scrollEl;
        if (sc) {
          const r = sc.getBoundingClientRect();
          if (ev.clientY < r.top + 36) sc.scrollTop -= 10;
          else if (ev.clientY > r.bottom - 36) sc.scrollTop += 10;
        }
      };
      const onUp = (ev: PointerEvent) => {
        if (dragSessionRef.current !== sess || ev.pointerId !== sess.pointerId) return;
        if (sess.active) ev.preventDefault();
        endBotDrag(sess.active, ev.clientX, ev.clientY);
      };
      const onCancel = (ev: PointerEvent) => {
        if (dragSessionRef.current !== sess || ev.pointerId !== sess.pointerId) return;
        endBotDrag(false);
      };
      sess.cleanup = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onCancel);
      };
      dragSessionRef.current = sess;
      window.addEventListener("pointermove", onMove, { passive: false });
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onCancel);
      if (touch) {
        sess.timer = window.setTimeout(() => {
          if (dragSessionRef.current !== sess) return;
          sess.active = true;
          setDragBotId(m.id);
          setDragGhost({ x: sess.startX, y: sess.startY });
          updateDragTarget(sess.startX, sess.startY);
          navigator.vibrate?.(12);
        }, 380);
      }
    },
    onDragStart: (e: { preventDefault: () => void }) => e.preventDefault(),
    onClickCapture: (e: { preventDefault: () => void; stopPropagation: () => void }) => {
      if (Date.now() < suppressBotClickUntilRef.current) {
        suppressBotClickUntilRef.current = 0;
        e.preventDefault();
        e.stopPropagation();
      }
    },
    onContextMenu: (e: { preventDefault: () => void }) => {
      if (dragSessionRef.current?.active) e.preventDefault();
    },
  });
  const botRowDragCls = (m: Member, draggable = true) =>
    `select-none [-webkit-touch-callout:none] ${canUse && draggable && data.folders.length > 0 ? "cursor-grab active:cursor-grabbing" : ""} ${dragBotId === m.id ? "opacity-40" : ""}`;
  const botRow = (m: Member, i: number, groupIds?: number[], draggable = true) => {
    const group = groupIds && groupIds.length > 0 ? groupIds : data.members.map((x) => x.id);
    const groupIdx = group.indexOf(m.id);
    const selected = selSource === "bot" && (landingBot?.id === m.id || activeConvBot?.id === m.id || detailBotId === m.id);
    const dimmed = quotaDimmed(m);
    const statusDot = (
      <span aria-hidden="true" title={dimmed ? quotaLabel(m) : connLabel(m)}
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: !dimmed && m.connectionStatus === "connected" ? "#22c55e" : "#71717a" }} />
    );
    if (manageMode && canUse) return (
      <li key={m.id} style={{ "--i": i } as CSSProperties} {...botDragProps(m, draggable)}
        className={botRowDragCls(m, draggable)}>
        <div className="anim-pop flex items-center gap-2 rounded-xl bg-[var(--surface-alt)]/60 px-2 py-1">
          {draggable && data.folders.length > 0 && <GripVertical size={13} aria-hidden="true" className="-mr-1 shrink-0 text-[var(--faint)]" />}
          <Avatar member={m} size={28} dimmed={dimmed} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className={`truncate text-[13px] font-medium ${dimmed ? "text-[var(--faint)]" : "text-[var(--text)]"}`}>{m.name}</span>
              {statusDot}
            </span>
            <span className={`block truncate text-[11px] ${dimmed ? "text-[var(--faint)]" : m.connectionStatus === "pending" ? "text-[var(--amber)]" : m.connectionStatus === "connected" ? "text-[var(--green)]" : "text-[var(--faint)]"}`}>
              {dimmed ? quotaLabel(m) : connLabel(m)}{m.model ? ` · ${m.model}` : ""}
            </span>
          </span>
          <span className="flex shrink-0 items-center">
            <button type="button" aria-label={`上移 ${m.name}`} disabled={groupIdx <= 0 || reorderMembers.isPending}
              onClick={() => moveBot(m, -1, group)}
              className="flex h-7 w-9 md:w-6 items-center justify-center rounded-md text-[var(--faint)] hover:bg-[var(--hover)] hover:text-[var(--text)] disabled:opacity-30"><ChevronUp size={14} /></button>
            <button type="button" aria-label={`下移 ${m.name}`} disabled={groupIdx < 0 || groupIdx >= group.length - 1 || reorderMembers.isPending}
              onClick={() => moveBot(m, 1, group)}
              className="flex h-7 w-9 md:w-6 items-center justify-center rounded-md text-[var(--faint)] hover:bg-[var(--hover)] hover:text-[var(--text)] disabled:opacity-30"><ChevronDown size={14} /></button>
            <button type="button" data-move-menu aria-label={`移动 ${m.name} 到文件夹`} aria-haspopup="menu"
              aria-expanded={moveMenu?.memberId === m.id} title="移动到文件夹"
              onClick={(e) => openMoveMenu(e, m.id)}
              className={`flex h-7 w-9 md:w-7 items-center justify-center rounded-md hover:bg-[var(--hover)] hover:text-[var(--text)] ${moveMenu?.memberId === m.id ? "bg-[var(--hover)] text-[var(--text)]" : "text-[var(--dim)]"}`}><FolderInput size={13} /></button>
            {hasFullAccess && (
            <button type="button" aria-label={`编辑 ${m.name}`} onClick={() => { setMemberForm(m); setLeftOpen(false); }}
              className="flex h-7 w-9 md:w-7 items-center justify-center rounded-md text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]"><Pencil size={13} /></button>
            )}
            {!hasFullAccess ? null : m.kind === "owner" && m.agentType !== "chat" ? (
              <span aria-hidden="true" className="w-9 shrink-0 md:w-7" />
            ) : confirmDeleteBotId === m.id ? (
              <button type="button" data-confirm-delete aria-label={`确认删除 ${m.name}`}
                onClick={async () => {
                  try { await deleteBot(m.id); setConfirmDeleteBotId(null); }
                  catch (e) { setNotice(localizeError(e), "error"); setConfirmDeleteBotId(null); }
                }}
                className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-1.5 py-1 text-[10px] font-medium text-[var(--red)] hover:bg-[var(--surface-alt)]">确认</button>
            ) : (
              <button type="button" aria-label={`删除 ${m.name}`} onClick={() => setConfirmDeleteBotId(m.id)}
                className="flex h-7 w-9 md:w-7 items-center justify-center rounded-md text-[var(--faint)] hover:bg-[var(--hover)] hover:text-[var(--red)]"><Trash2 size={13} /></button>
            )}
          </span>
        </div>
      </li>
    );
    return (
      <li key={m.id} style={{ "--i": i } as CSSProperties} {...botDragProps(m, draggable)}
        className={botRowDragCls(m, draggable)}>
        <button type="button" data-bot-row={m.id} aria-current={selected || undefined}
          aria-label={isBot(m) ? `打开 ${m.name} 的落地页${dimmed ? `（${quotaLabel(m)}）` : ""}` : `查看 ${m.name} 详情`}
          title={dimmed ? quotaLabel(m) : canUse && draggable && data.folders.length > 0 ? "按住拖动可移入 / 移出文件夹" : undefined} onClick={() => enterBot(m)}
          className={`focus-ring-inset no-hover-tint flex min-h-0 w-full items-center gap-2.5 rounded-xl px-2 py-1 text-left transition-colors duration-200 ${selected ? "bg-[var(--surface-alt)]" : "hover:bg-[var(--hover)]"}`}>
          <Avatar member={m} size={28} dimmed={dimmed} />
          <span className={`min-w-0 flex-1 truncate text-[13px] font-medium ${dimmed ? "text-[var(--faint)]" : "text-[var(--text)]"}`}>{m.name}</span>
          {statusDot}
        </button>
      </li>
    );
  };

  const query = debouncedSearch.trim().toLowerCase();
  const visibleMembers = query
    ? data.members.filter((m) => `${m.name} ${m.description} ${m.model}`.toLowerCase().includes(query))
    : data.members;
  const visibleRooms = query
    ? data.rooms.filter((r) => r.name.toLowerCase().includes(query))
    : data.rooms;
  if (convSortCacheRef.current?.src !== data.conversations) {
    convSortCacheRef.current = {
      src: data.conversations,
      sorted: [...data.conversations].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    };
  }
  const allConvs = convSortCacheRef.current.sorted;
  /* 全局搜索结果点开：跳到所属单聊/房间并定位高亮原消息 */
  type SearchHit = NonNullable<typeof chatSearchQuery.data>["items"][number];
  const searchHitSource = (hit: SearchHit): string => {
    if (hit.roomId !== null) {
      const room = data.rooms.find((r) => r.id === hit.roomId);
      return room ? `房间 · ${room.name}` : "房间";
    }
    if (hit.conversationId !== null) {
      const conv = data.conversations.find((c) => c.id === hit.conversationId);
      const bot = conv ? memberById(conv.memberId) : undefined;
      return bot ? `单聊 · ${bot.name}${conv?.title ? ` · ${conv.title}` : ""}` : "单聊";
    }
    return "聊天记录";
  };
  const openSearchResult = (hit: SearchHit) => {
    if (hit.roomId !== null && data.rooms.some((r) => r.id === hit.roomId)) {
      jumpToMessage(`room:${hit.roomId}`, hit.id);
    } else if (hit.conversationId !== null && data.conversations.some((c) => c.id === hit.conversationId)) {
      jumpToMessage(`conv:${hit.conversationId}`, hit.id);
    } else {
      setNotice("这条记录所属的对话已经不在了");
    }
  };
  // 段标题行（Alma 式）：箭头折叠，右侧操作 hover/聚焦时浮现（触屏常显淡色）
  const sectionHead = (label: string, open: boolean, toggle: () => void, extra?: ReactNode) => (
    <div className="group/sec flex items-center gap-1 rounded-lg px-1 pt-2.5 pb-0 hover:bg-[var(--hover)]/60">
      <button type="button" aria-expanded={open} aria-label={`${open ? "收起" : "展开"}${label}列表`} onClick={toggle}
        className="focus-ring-inset no-hover-tint flex min-h-0 min-w-0 flex-1 items-center gap-1 rounded-md px-1 py-1 text-left text-[15px] leading-5 font-bold tracking-tight text-[var(--text)]">
        <ChevronRight size={14} aria-hidden="true"
          className={`shrink-0 text-[var(--faint)] transition-transform duration-300 ${open ? "rotate-90" : ""}`} />
        {label}
      </button>
      <span className="section-actions flex shrink-0 items-center gap-0.5">{extra}</span>
    </div>
  );
  const sectionActionCls = "focus-ring-inset no-hover-tint flex h-6 min-h-0 items-center justify-center rounded-md px-1.5 text-[12px] text-[var(--dim)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]";
  const iconBtnCls = "pressable focus-ring-inset no-hover-tint flex h-11 min-h-0 w-11 items-center justify-center rounded-lg text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)] md:h-8 md:w-8";
  const showTip = (e: { currentTarget: HTMLElement }, label: string, kbd?: string) => {
    const r = e.currentTarget.getBoundingClientRect();
    // tooltip 在缩放根内 fixed 定位：视觉坐标除以缩放比换回布局坐标
    const scale = settings.uiScale / 100;
    setTip({ label, kbd, x: (r.right + 10) / scale, y: (r.top + r.height / 2) / scale });
  };
  const hideTip = () => setTip(null);
  // 左上角收起/展开侧边栏按钮（展开版左栏与收起图标栏同位置；手机抽屉不显示）
  const sidebarToggle = (
    <button type="button" data-sidebar-toggle aria-expanded={!leftCollapsed} aria-keyshortcuts="Control+B"
      aria-label={leftCollapsed ? "展开侧边栏" : "收起侧边栏"}
      onClick={toggleSidebar}
      onMouseEnter={(e) => showTip(e, leftCollapsed ? "展开侧边栏" : "收起侧边栏", "Ctrl+B")}
      onMouseLeave={hideTip}
      onFocus={(e) => showTip(e, leftCollapsed ? "展开侧边栏" : "收起侧边栏", "Ctrl+B")}
      onBlur={hideTip}
      className="pressable focus-ring-inset no-hover-tint hidden h-9 min-h-0 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)] md:flex">
      <PanelLeft size={16} />
    </button>
  );
  // 折叠动画容器：grid 行高过渡，内容不卸载（展开时列表 stagger 入场）
  const collapsible = (open: boolean, children: ReactNode) => (
    <div className="collapse-grid" data-open={open || undefined} aria-hidden={!open} inert={!open}>
      <div className="collapse-inner">{children}</div>
    </div>
  );

  /* ---------- bot 文件夹分类：文件夹在上、未分类平铺在外；搜索时平铺匹配结果 ---------- */
  const folderIdSet = new Set(data.folders.map((f) => f.id));
  const unclassifiedMembers = data.members.filter((m) => m.folderId === null || !folderIdSet.has(m.folderId));
  const membersInFolder = (folderId: number) => data.members.filter((m) => m.folderId === folderId);
  const globalBotIndex = new Map(data.members.map((m, idx) => [m.id, idx]));
  const submitFolderEdit = () => {
    const name = folderDraft.trim();
    const editing = folderEdit;
    const moveId = pendingFolderMoveId;
    const guardKey = `${editing}:${name}:${moveId}`;
    if (folderSubmitGuardRef.current === guardKey) return;
    folderSubmitGuardRef.current = guardKey;
    setFolderEdit(null);
    setFolderDraft("");
    setPendingFolderMoveId(null);
    if (!name || editing === null) return;
    if (editing === "new") {
      createFolder.mutate(name, {
        onSuccess: (r) => { if (moveId !== null) moveMemberToFolder.mutate({ memberId: moveId, folderId: r.id }); },
      });
    } else renameFolder.mutate({ id: editing, name });
  };
  const folderEditRow = (
    <div className="anim-pop flex items-center gap-1.5 rounded-xl bg-[var(--surface-alt)]/60 px-2 py-1">
      <Folder size={15} aria-hidden="true" className="shrink-0 text-[var(--dim)]" />
      <input {...FIELDS.createFolder.name} aria-label="文件夹名称" autoFocus value={folderDraft}
        onChange={(e) => setFolderDraft(e.target.value)} placeholder="文件夹名称"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Enter") { e.preventDefault(); submitFolderEdit(); }
          if (e.key === "Escape") { e.currentTarget.dataset.cancel = "1"; setFolderEdit(null); setFolderDraft(""); setPendingFolderMoveId(null); }
        }}
        onBlur={(e) => { if (e.currentTarget.dataset.cancel !== "1") submitFolderEdit(); }}
        className="min-h-0 min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--field-bg)] px-2 py-1 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
    </div>
  );
  // 拖放目标靠 data-folder-drop 标记，指针拖动时 elementFromPoint 命中判定（见 botDragProps）
  const folderActionCls = "flex h-7 w-9 md:w-7 shrink-0 items-center justify-center rounded-md text-[var(--faint)] hover:bg-[var(--hover)] hover:text-[var(--text)]";
  const folderRow = (f: BotFolder) => {
    const bots = membersInFolder(f.id);
    const open = !f.collapsed;
    if (folderEdit === f.id) return <div key={f.id} className="ml-[13px]">{folderEditRow}</div>;
    return (
      <div key={f.id} data-folder-drop={f.id}
        className={`ml-[13px] rounded-xl transition-colors duration-150 ${dragOverFolder === f.id ? "bg-[var(--accent-soft)] outline-1 outline-dashed outline-[var(--border-strong)]" : ""}`}>
        <div className="group flex items-center gap-0.5 rounded-xl pr-1 hover:bg-[var(--hover)]">
          <button type="button" aria-expanded={open}
            aria-label={`${open ? "收起" : "展开"}文件夹 ${f.name}`}
            onClick={() => setFolderCollapsed.mutate({ id: f.id, collapsed: open })}
            className="focus-ring-inset no-hover-tint flex min-h-0 min-w-0 flex-1 items-center gap-1.5 rounded-xl px-2 py-1.5 text-left">
            <ChevronRight size={13} aria-hidden="true"
              className={`shrink-0 text-[var(--faint)] transition-transform duration-300 ${open ? "rotate-90" : ""}`} />
            {open
              ? <FolderOpen size={15} aria-hidden="true" className="shrink-0 text-[var(--dim)]" />
              : <Folder size={15} aria-hidden="true" className="shrink-0 text-[var(--dim)]" />}
            <span className="min-w-0 flex-1 truncate text-[13px] font-semibold text-[var(--text)]">{f.name}</span>
            <span className="tnum shrink-0 text-[11px] text-[var(--faint)]">{bots.length}</span>
          </button>
          {canUse && (
          <span className={`flex shrink-0 items-center ${manageMode ? "" : "reveal-on-hover"}`}>
            <button type="button" aria-label={`重命名文件夹 ${f.name}`} title="重命名"
              onClick={() => { setFolderDraft(f.name); setFolderEdit(f.id); setConfirmDeleteFolderId(null); }}
              className={folderActionCls}><Pencil size={12} /></button>
            {!hasFullAccess ? null : confirmDeleteFolderId === f.id ? (
              <button type="button" data-confirm-delete aria-label={`确认删除文件夹 ${f.name}（bot 回到未分类）`}
                title="删文件夹，bot 回到未分类"
                onClick={() => { deleteFolder.mutate(f.id); setConfirmDeleteFolderId(null); }}
                className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--panel-2)] px-1.5 py-1 text-[10px] font-medium text-[var(--red)] hover:bg-[var(--surface-alt)]">确认</button>
            ) : (
              <button type="button" aria-label={`删除文件夹 ${f.name}`} title="删除文件夹（bot 回到未分类）"
                onClick={() => setConfirmDeleteFolderId(f.id)}
                className={`${folderActionCls} hover:text-[var(--red)]`}><Trash2 size={12} /></button>
            )}
          </span>
          )}
        </div>
        {collapsible(open, bots.length > 0 ? (
          <ul className="stagger-in space-y-0.5 pl-4">
            {bots.map((m) => botRow(m, globalBotIndex.get(m.id) ?? 0, bots.map((x) => x.id)))}
          </ul>
        ) : (
          <p className="py-1 pr-2 pl-9 text-[11px] text-[var(--faint)]">{canUse ? "空文件夹，把 bot 拖进来" : "空文件夹"}</p>
        ))}
      </div>
    );
  };

  const leftPanel = (
    <div className="flex h-full flex-col px-3 pt-safe-offset-3 pb-safe-offset-3 md:pt-2.5">
      {/* 顶部小图标行：收起侧边栏（左上角）/ 搜索 / 新对话 */}
      <div className="flex shrink-0 items-center gap-0.5 pr-11 md:pr-0">
        {sidebarToggle}
        <span className="ml-auto flex items-center gap-0.5">
          <button type="button" aria-label="全局搜索（bot、房间与聊天记录）" aria-expanded={searchOpen} title="搜索 (Ctrl+K)"
            onClick={() => { setSearchOpen((v) => !v); if (searchOpen) setSearchQuery(""); }}
            className={`${iconBtnCls} ${searchOpen ? "bg-[var(--surface-alt)] text-[var(--text)]" : ""}`}><Search size={16} /></button>
          <button type="button" aria-label="新对话" title="新对话" onClick={newConversation} className={iconBtnCls}><SquarePen size={16} /></button>
        </span>
      </div>
      {searchOpen && (
        <input data-search-input aria-label="全局搜索 bot、房间与聊天记录" value={searchQuery} autoFocus {...FIELDS.searchMessages.query}
          onChange={(e) => setSearchQuery(e.target.value)} placeholder="搜索 bot / 房间 / 聊天记录…"
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") { setSearchQuery(""); setSearchOpen(false); }
            if (e.key === "Enter") {
              const first = chatSearchQuery.data?.items[0];
              if (first) openSearchResult(first);
            }
          }}
          className="anim-pop focus-glow mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-2 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
      )}
      <div className="flex shrink-0 items-baseline gap-2 px-2 pt-3">
        <span className="text-[14px] font-semibold tracking-tight text-[var(--text)]">TOMO</span>
        <span className="tnum text-[11px] text-[var(--faint)]">
          {data.members.filter((m) => m.connectionStatus === "connected").length} 已接入
        </span>
      </div>
      {topBot && (hasFullAccess ? (
        <button type="button" aria-label={`编辑 ${topBot.name} 的头像与资料`} onClick={() => { setMemberForm(topBot); setLeftOpen(false); }}
          className="focus-ring-inset no-hover-tint mx-auto mt-3 block h-[54px] w-[54px] flex-none rounded-2xl p-0 leading-none">
          <Avatar member={topBot} size={54} />
        </button>
      ) : (
        <div className="mx-auto mt-3 block h-[54px] w-[54px] flex-none rounded-2xl leading-none" aria-hidden="true">
          <Avatar member={topBot} size={54} />
        </div>
      ))}
      <div className="drawer-scroll slim-scroll min-h-0 flex-1 overflow-y-auto pb-2">
        {query && (
          <div aria-label="聊天记录搜索结果">
            <div className="flex items-baseline gap-2 px-2 pt-2.5 pb-1">
              <span className="text-[15px] leading-5 font-bold tracking-tight text-[var(--text)]">聊天记录</span>
              {chatSearchQuery.data && (
                <span className="tnum text-[11px] text-[var(--faint)]">
                  {chatSearchQuery.data.items.length >= 50 ? "50+ 条" : `${chatSearchQuery.data.items.length} 条`}
                </span>
              )}
            </div>
            {chatSearchQuery.isPending ? (
              <p className="flex items-center gap-1.5 px-3 py-1 text-[12px] text-[var(--faint)]" role="status">
                <Loader2 size={12} className="animate-spin" aria-hidden="true" />搜索中…
              </p>
            ) : chatSearchQuery.isError ? (
              <p className="px-3 py-1 text-[12px] text-[var(--red)]" role="alert">
                搜索失败，<button type="button" aria-label="重试搜索聊天记录" onClick={() => chatSearchQuery.refetch()}
                  className="min-h-0 font-medium underline underline-offset-2">重试</button>
              </p>
            ) : (chatSearchQuery.data?.items.length ?? 0) === 0 ? (
              <p className="px-3 py-1 text-[12px] text-[var(--faint)]">没有匹配的聊天记录</p>
            ) : (
              <ul className="space-y-0.5">
                {chatSearchQuery.data?.items.map((hit) => (
                  <li key={hit.id}>
                    <button type="button" onClick={() => openSearchResult(hit)}
                      aria-label={`跳到${searchHitSource(hit)}中 ${hit.senderName} 的消息：${hit.snippet}`}
                      className="focus-ring-inset no-hover-tint block w-full rounded-xl px-2.5 py-1.5 text-left hover:bg-[var(--hover)]">
                      <span className="flex items-baseline gap-2">
                        <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[var(--dim)]">{searchHitSource(hit)}</span>
                        <span className="tnum shrink-0 text-[10px] text-[var(--faint)]">{msgDateTime(hit.createdAt)}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-[var(--text)]">
                        <span className="font-medium text-[var(--dim)]">{hit.senderName}：</span>
                        {highlightSnippet(hit.snippet, debouncedSearch)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {sectionHead("Bot", botsSectionOpen || !!query, () => setBotsSectionOpen((v) => !v), canUse ? (
          <>
            <button type="button" aria-pressed={manageMode}
              aria-label={manageMode ? "完成 bot 管理" : hasFullAccess ? "管理 bot（增删、编辑、排序）" : "管理 bot（排序、移动到文件夹）"}
              onClick={() => { setManageMode((v) => !v); setConfirmDeleteBotId(null); if (!botsSectionOpen) setBotsSectionOpen(true); }}
              className={`${sectionActionCls} ${manageMode ? "bg-[var(--surface-alt)] font-medium text-[var(--text)]" : ""}`}>
              {manageMode ? "完成" : "管理"}
            </button>
            <button type="button" aria-label="新建文件夹" title="新建文件夹（分类 bot）"
              onClick={() => {
                setBotsSectionOpen(true);
                setFolderDraft("");
                setPendingFolderMoveId(null);
                setFolderEdit("new");
                setConfirmDeleteFolderId(null);
              }}
              className={`${sectionActionCls} w-11 px-0 md:w-7`}><FolderPlus size={15} /></button>
            {hasFullAccess && (
            <button type="button" aria-label="添加 bot" title="添加 bot" onClick={() => { setMemberForm("new"); setLeftOpen(false); }}
              className={`${sectionActionCls} w-11 px-0 md:w-7`}><Plus size={15} /></button>
            )}
          </>
        ) : undefined)}
        {collapsible(botsSectionOpen || !!query, query ? (
          visibleMembers.length > 0
            ? <ul className="stagger-in space-y-0.5">{visibleMembers.map((m) => botRow(m, globalBotIndex.get(m.id) ?? 0, visibleMembers.map((x) => x.id), false))}</ul>
            : <p className="px-3 py-1 text-[12px] text-[var(--faint)]">没有匹配的 bot</p>
        ) : (
          <div className="space-y-0.5">
            {folderEdit === "new" && <div className="ml-[13px]">{folderEditRow}</div>}
            {data.folders.map(folderRow)}
            <div data-folder-drop="none"
              className={`rounded-xl transition-colors duration-150 ${dragOverFolder === "none" ? "bg-[var(--accent-soft)] outline-1 outline-dashed outline-[var(--border-strong)]" : ""}`}>
              {dragBotId !== null && data.folders.length > 0 && (
                <p className={`mx-0.5 mt-1 rounded-lg border border-dashed px-2 py-2 text-center text-[11px] transition-colors duration-150 ${dragOverFolder === "none" ? "border-[var(--border-strong)] text-[var(--text)]" : "border-[var(--border)] text-[var(--faint)]"}`}>未分类 · 拖到这里移出文件夹</p>
              )}
              {unclassifiedMembers.length > 0 && (
                <ul className="stagger-in space-y-0.5">
                  {unclassifiedMembers.map((m) => botRow(m, globalBotIndex.get(m.id) ?? 0, unclassifiedMembers.map((x) => x.id)))}
                </ul>
              )}
              {data.members.length === 0 && data.folders.length === 0 && folderEdit !== "new" && (
                <p className="px-3 py-1 text-[12px] text-[var(--faint)]">{hasFullAccess ? "还没有 bot，点 + 添加" : "还没有 bot"}</p>
              )}
            </div>
          </div>
        ))}
        {sectionHead("Room", roomSectionOpen || !!query, () => setRoomSectionOpen((v) => !v),
          canUse ? (
          <button type="button" aria-label="新建房间" title="新建房间" onClick={() => { setRoomForm("new"); setLeftOpen(false); }}
            className={`${sectionActionCls} w-11 px-0 md:w-7`}><Plus size={15} /></button>
          ) : undefined)}
        {collapsible(roomSectionOpen || !!query, (
          visibleRooms.length > 0 ? (
            <ul className="space-y-0.5">
              {visibleRooms.map((room) => (
                <li key={room.id}>
                  <div className={`group flex items-center gap-1 rounded-xl pr-1 transition-colors duration-200 ${selSource === "room" && activeRoom?.id === room.id ? "bg-[var(--surface-alt)]" : "hover:bg-[var(--hover)]"}`}>
                    <button type="button" aria-label={`进入房间 ${room.name}`} onClick={() => enterRoom(room)}
                      className="focus-ring-inset no-hover-tint flex min-h-0 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 py-1 text-left text-[13px] leading-5">
                      <RoomAvatar members={roomMemberList(room)} size={28} />
                      <span className={`min-w-0 flex-1 truncate ${selSource === "room" && activeRoom?.id === room.id ? "font-medium text-[var(--text)]" : "text-[var(--dim)]"}`}>{room.name}</span>
                      <span className="tnum shrink-0 text-[11px] text-[var(--faint)]">{room.memberIds.length} 位</span>
                    </button>
                    {canUse && (
                    <button type="button" aria-label={hasFullAccess ? `编辑房间 ${room.name}（改名、成员、删除）` : `编辑房间 ${room.name}（改名、成员）`}
                      onClick={() => { setRoomForm(room); setLeftOpen(false); }}
                      className="reveal-on-hover focus-ring-inset no-hover-tint flex h-7 w-11 md:w-7 shrink-0 items-center justify-center rounded-md text-[var(--faint)] hover:text-[var(--text)]">
                      <Pencil size={12} />
                    </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="px-3 py-1 text-[12px] text-[var(--faint)]">{query ? "没有匹配的房间" : canUse ? "还没有房间，点 + 新建" : "还没有房间"}</p>
        ))}
      </div>
      {hasFullAccess && (
      <div className="shrink-0 pt-1">
        <button type="button" aria-label="打开设置" title="设置"
          onClick={() => { setConfirmClear(false); setConfirmPrune(false); setSettingsTab("appearance"); setSettingsOpen(true); setLeftOpen(false); }}
          className="focus-ring-inset no-hover-tint flex min-h-0 items-center gap-2.5 rounded-xl px-2 py-1.5 text-[13px] font-medium text-[var(--dim)] transition-colors duration-200 hover:bg-[var(--hover)] hover:text-[var(--text)]">
          <Settings size={16} aria-hidden="true" />设置
        </button>
      </div>
      )}
    </div>
  );

  const dragOverlays = (
    <>
      {dragBotId !== null && dragGhost && (() => {
        const dragged = data.members.find((m) => m.id === dragBotId);
        if (!dragged) return null;
        const scale = settings.uiScale / 100;
        return (
          <div aria-hidden="true"
            style={{ left: dragGhost.x / scale, top: dragGhost.y / scale, pointerEvents: "none" }}
            className={`pointer-events-none fixed z-[60] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 rounded-xl border bg-[var(--panel-2)] py-1 pr-3 pl-1.5 shadow-[var(--shadow-pop)] ${dragOverFolder !== null ? "border-[var(--border-strong)]" : "border-[var(--border)]"}`}>
            <Avatar member={dragged} size={26} />
            <span className="max-w-[140px] truncate text-[13px] font-medium text-[var(--text)]">{dragged.name}</span>
          </div>
        );
      })()}
      {moveMenu && (() => {
        const target = data.members.find((m) => m.id === moveMenu.memberId);
        if (!target) return null;
        const itemCls = "flex min-h-0 w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]";
        const pick = (folderId: number | null) => {
          setMoveMenu(null);
          if (target.folderId !== folderId) moveMemberToFolder.mutate({ memberId: target.id, folderId });
        };
        return (
          <>
            <button type="button" aria-label="关闭移动菜单" onClick={() => setMoveMenu(null)}
              className="app-fixed fixed inset-0 z-[55] cursor-default bg-transparent" />
            <div role="menu" data-move-menu aria-label={`移动 ${target.name} 到文件夹`}
              style={{ left: moveMenu.x, top: moveMenu.y }}
              className="anim-pop-tl fixed z-[56] w-[190px] rounded-xl border border-[var(--border)] bg-[var(--panel-2)] p-1.5 shadow-[var(--shadow-pop)]">
              <p className="px-2.5 pt-1 pb-1.5 text-[11px] text-[var(--faint)]">移动 {target.name} 到</p>
              <button type="button" role="menuitem" aria-label="移到未分类" onClick={() => pick(null)} className={itemCls}>
                <span className="min-w-0 flex-1 truncate">未分类</span>
                {(target.folderId === null || !folderIdSet.has(target.folderId)) && <Check size={14} aria-hidden="true" className="shrink-0" />}
              </button>
              {data.folders.map((f) => (
                <button key={f.id} type="button" role="menuitem" aria-label={`移到文件夹 ${f.name}`}
                  onClick={() => pick(f.id)} className={itemCls}>
                  <Folder size={14} aria-hidden="true" className="shrink-0" />
                  <span className="min-w-0 flex-1 truncate">{f.name}</span>
                  {target.folderId === f.id && <Check size={14} aria-hidden="true" className="shrink-0" />}
                </button>
              ))}
              <div className="my-1 h-px bg-[var(--border)]" aria-hidden="true" />
              <button type="button" role="menuitem" aria-label="新建文件夹并移入"
                onClick={() => {
                  setMoveMenu(null);
                  setBotsSectionOpen(true);
                  setFolderDraft("");
                  setPendingFolderMoveId(target.id);
                  setFolderEdit("new");
                }} className={itemCls}>
                <FolderPlus size={14} aria-hidden="true" className="shrink-0" />
                <span className="min-w-0 flex-1 truncate">新建文件夹…</span>
              </button>
            </div>
          </>
        );
      })()}
    </>
  );

  /* ---------- 收起态左栏：窄图标栏，只剩 bot 头像列 + 房间拼合头像列 ----------
   * 机器人/房间两段各有小标题可折叠（与展开态段状态同步），中间分隔线；
   * 点头像进单聊/房间，侧边栏保持收起不展开；hover/focus 出名称 tooltip。 */
  const railSectionHead = (label: string, open: boolean, toggle: () => void) => (
    <button type="button" aria-expanded={open} aria-label={`${open ? "收起" : "展开"}${label}列表`} onClick={toggle}
      className="focus-ring-inset no-hover-tint flex min-h-0 w-12 shrink-0 items-center justify-center gap-0.5 rounded-lg py-1 text-[12px] leading-4 font-bold tracking-tight text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
      {label}
      <ChevronDown size={11} aria-hidden="true"
        className={`shrink-0 transition-transform duration-300 ${open ? "" : "-rotate-90"}`} />
    </button>
  );
  // shrink-0 是防挤压关键：flex 纵列里子项默认可收缩，bot 多时头像行会被
  // 压扁重叠而不是溢出滚动；锁死高度后多余的走滚动区上下滑。
  const railBtnCls = "focus-ring-inset no-hover-tint relative flex h-12 min-h-0 w-12 shrink-0 items-center justify-center rounded-2xl transition-colors duration-200";
  const railBot = (m: Member) => {
    const selected = selSource === "bot" && (landingBot?.id === m.id || activeConvBot?.id === m.id || detailBotId === m.id);
    const dimmed = quotaDimmed(m);
    const tipLabel = quotaLabel(m) ? `${m.name} · ${quotaLabel(m)}` : m.name;
    return (
      <button key={m.id} type="button" data-bot-row={m.id} aria-current={selected || undefined}
        aria-label={`打开 ${m.name} 的落地页${dimmed ? `（${quotaLabel(m)}）` : ""}`}
        onClick={() => { hideTip(); enterBot(m); }}
        onMouseEnter={(e) => showTip(e, tipLabel)} onMouseLeave={hideTip}
        onFocus={(e) => showTip(e, tipLabel)} onBlur={hideTip}
        className={`${railBtnCls} ${selected ? "bg-[var(--surface-alt)]" : "hover:bg-[var(--hover)]"}`}>
        <Avatar member={m} size={36} dimmed={dimmed} />
      </button>
    );
  };
  const railPanel = (
    <div className="flex h-full w-16 flex-col items-center px-2 pt-2.5 pb-3">
      {sidebarToggle}
      <button type="button" aria-label="全局搜索（bot、房间与聊天记录）" title="搜索 (Ctrl+K)"
        onClick={() => {
          hideTip(); setSearchOpen(true); setLeftCollapsed(false);
          window.setTimeout(() => document.querySelector<HTMLInputElement>("[data-search-input]")?.focus(), 120);
        }}
        onMouseEnter={(e) => showTip(e, "搜索", "Ctrl+K")} onMouseLeave={hideTip}
        onFocus={(e) => showTip(e, "搜索", "Ctrl+K")} onBlur={hideTip}
        className="pressable focus-ring-inset no-hover-tint mt-1 flex h-9 min-h-0 w-9 shrink-0 items-center justify-center rounded-full text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
        <Search size={16} aria-hidden="true" />
      </button>
      {/* Bot 区独立上下滚动：bot 再多也只在这个区里滑，不挤压下面的
          Room 固定区和设置按钮（两者始终可见）。Bot 段收起时不再 flex-1
          撑满整栏，只剩标题高度，Room 随即上移到标题正下方。 */}
      <div className={`slim-scroll mt-1.5 flex w-full flex-col items-center overflow-x-hidden overflow-y-auto pb-1 ${botsSectionOpen ? "min-h-0 flex-1" : "shrink-0"}`} onScroll={hideTip}>
        {railSectionHead("Bot", botsSectionOpen, () => setBotsSectionOpen((v) => !v))}
        {botsSectionOpen && (
          data.folders.length === 0
            ? data.members.map(railBot)
            : (
              <>
                {data.folders.map((f) => (
                  <div key={f.id} className="flex w-full shrink-0 flex-col items-center">
                    <div className="my-1.5 h-px w-8 shrink-0 bg-[var(--border)]" aria-hidden="true" />
                    <button type="button" aria-expanded={!f.collapsed}
                      aria-label={`${f.collapsed ? "展开" : "收起"}文件夹 ${f.name}`}
                      onClick={() => { hideTip(); setFolderCollapsed.mutate({ id: f.id, collapsed: !f.collapsed }); }}
                      onMouseEnter={(e) => showTip(e, f.name)} onMouseLeave={hideTip}
                      onFocus={(e) => showTip(e, f.name)} onBlur={hideTip}
                      className="focus-ring-inset no-hover-tint flex h-8 min-h-0 w-12 shrink-0 items-center justify-center rounded-xl text-[var(--faint)] transition-colors duration-200 hover:bg-[var(--hover)] hover:text-[var(--text)]">
                      {f.collapsed ? <Folder size={17} aria-hidden="true" /> : <FolderOpen size={17} aria-hidden="true" />}
                    </button>
                    {!f.collapsed && membersInFolder(f.id).map(railBot)}
                  </div>
                ))}
                {unclassifiedMembers.length > 0 && (
                  <>
                    <div className="my-1.5 h-px w-8 shrink-0 bg-[var(--border)]" aria-hidden="true" />
                    {unclassifiedMembers.map(railBot)}
                  </>
                )}
              </>
            )
        )}
      </div>
      {/* Room 固定区：钉在 Bot 滚动区下方不被挤走；房间多时区内自己滚动，
          最高占栏高 45%，Bot 区至少留一半。Bot 段收起时改接管剩余高度，
          Room 紧跟 Bot 标题，房间多时可用满整栏滚动。 */}
      <div className={`flex w-full flex-col items-center ${botsSectionOpen ? "max-h-[45%] shrink-0" : "min-h-0 flex-1"}`}>
        <div className="my-2 h-px w-8 shrink-0 bg-[var(--border-strong)]" aria-hidden="true" />
        {railSectionHead("Room", roomSectionOpen, () => setRoomSectionOpen((v) => !v))}
        {roomSectionOpen && (
          <div className="slim-scroll flex min-h-0 w-full flex-col items-center overflow-x-hidden overflow-y-auto pb-1" onScroll={hideTip}>
            {data.rooms.map((room) => {
              const selected = selSource === "room" && activeRoom?.id === room.id;
              return (
                <button key={room.id} type="button" aria-current={selected || undefined}
                  aria-label={`进入房间 ${room.name}`}
                  onClick={() => { hideTip(); enterRoom(room); }}
                  onMouseEnter={(e) => showTip(e, room.name)} onMouseLeave={hideTip}
                  onFocus={(e) => showTip(e, room.name)} onBlur={hideTip}
                  className={`${railBtnCls} ${selected ? "bg-[var(--surface-alt)]" : "hover:bg-[var(--hover)]"}`}>
                  <RoomAvatar members={roomMemberList(room)} size={36} />
                </button>
              );
            })}
          </div>
        )}
      </div>
      {hasFullAccess && (
      <button type="button" aria-label="打开设置" title="设置"
        onClick={() => { hideTip(); setConfirmClear(false); setConfirmPrune(false); setSettingsTab("appearance"); setSettingsOpen(true); }}
        onMouseEnter={(e) => showTip(e, "设置")} onMouseLeave={hideTip}
        onFocus={(e) => showTip(e, "设置")} onBlur={hideTip}
        className="pressable focus-ring-inset no-hover-tint mt-1 flex h-10 min-h-0 w-10 shrink-0 items-center justify-center rounded-full text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
        <Settings size={17} aria-hidden="true" />
      </button>
      )}
    </div>
  );

  /* 乐观条渲染：用户消息先上屏，随后每个待回复 bot 一条思考提示
   * （头像 + 名称 + 三点循环跳动 +「思考中」）。轮询先带回真实用户消息 /
   * 某个 bot 的回复时，那部分先撤下不重复，剩下的 bot 继续思考；
   * 全部回来后整条由 dispatchSend 的成功回调撤掉。失败显示原因 + 重试。 */
  const renderPendingSend = (p: PendingSend) => {
    const fresh = loadedMessages.filter((msg) => msg.id > p.baselineId
      && (p.tab.startsWith("conv:") ? msg.conversationId === Number(p.tab.slice(5))
        : p.tab.startsWith("room:") ? msg.roomId === Number(p.tab.slice(5)) : false));
    const userLanded = p.status === "sending"
      && fresh.some((msg) => msg.kind === "user" && msg.content === p.content);
    const thinkingBots = p.status === "sending"
      ? p.botIds.filter((id) => !fresh.some((msg) => msg.kind === "member" && msg.senderId === id))
      : [];
    return (
      <div key={p.id} className={compact ? "space-y-2.5" : "space-y-5"}>
        {!userLanded && (
          <UserBubble content={p.content} memberNames={memberNames}
            fontSize={settings.fontSize} bubblePad={bubblePad}
            atts={p.attachments.map((a) => ({ name: a.name, size: a.size, kind: a.kind, src: a.preview }))}
            footer={p.status === "failed" ? (
            <span className="flex max-w-[85%] flex-wrap items-center justify-end gap-2 text-[12px]">
              <span className="text-[var(--red)]">没发出去：{p.error}</span>
              <button type="button" aria-label="重试发送这条消息" onClick={() => retrySend(p)}
                className="pressable focus-ring-inset no-hover-tint rounded-full border border-[var(--border)] bg-[var(--panel-2)] px-3 py-1 font-medium text-[var(--text)] hover:bg-[var(--hover)]">
                重试
              </button>
              <button type="button" aria-label="放弃这条没发出去的消息"
                onClick={() => setPendingSends((prev) => prev.filter((x) => x.id !== p.id))}
                className="pressable focus-ring-inset no-hover-tint rounded-full px-2 py-1 text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
                放弃
              </button>
            </span>
          ) : undefined} />
        )}
        {thinkingBots.map((botId) => {
          const bot = memberById(botId);
          return (
            <div key={botId} className="anim-msg flex items-start gap-2.5 px-4 sm:px-8" role="status"
              aria-label={`${bot?.name ?? "bot"} 思考中`}>
              <span className="mt-0.5 shrink-0"><Avatar member={bot} size={46} /></span>
              <div className="min-w-0">
                <p className="mb-1 text-[12px] font-medium text-[var(--dim)]">{bot?.name ?? "bot"}</p>
                <div style={{ borderRadius: "var(--bubble-tail) var(--bubble-radius) var(--bubble-radius) var(--bubble-radius)" }} className={`flex items-center gap-2 border border-[var(--border)] bg-[var(--panel-2)] ${compact ? "px-3 py-2" : "px-4 py-3"} text-[13px] text-[var(--dim)]`}>
                  <span className="flex items-center gap-1" aria-hidden="true">
                    {[0, 1, 2].map((i) => <span key={i} className="typing-dot" style={{ animationDelay: `${i * 160}ms` }} />)}
                  </span>
                  思考中{Math.floor((nowTick - p.startedAt) / 1000) >= 8
                    ? <span className="tnum text-[var(--faint)]">· {Math.floor((nowTick - p.startedAt) / 1000)}s</span> : null}
                </div>
                {nowTick - p.startedAt >= 30000 && (
                  <div className="anim-toast pt-1.5 text-[12px] leading-relaxed text-[var(--amber)]" role="status">
                    {nowTick - p.startedAt >= 75000
                      ? "等了很久还没回复，可能是厂商超时或连接中断。可以重新发送（原请求稍后可能仍回一条，会重复）。"
                      : "还在等回复，厂商慢的时候可能要一分钟左右。"}
                    {nowTick - p.startedAt >= 75000 && (
                      <span className="flex flex-wrap gap-2 pt-1.5">
                        <button type="button" aria-label="重新发送这条消息"
                          onClick={() => forceRetrySend(p)}
                          className="pressable focus-ring-inset no-hover-tint rounded-full border border-[var(--border)] bg-[var(--panel-2)] px-3 py-1 font-medium text-[var(--text)] hover:bg-[var(--hover)]">
                          重新发送
                        </button>
                        <button type="button" aria-label="放弃等待这条回复"
                          onClick={() => setPendingSends((prev) => prev.filter((x) => x.id !== p.id))}
                          className="pressable focus-ring-inset no-hover-tint rounded-full px-2 py-1 text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
                          放弃等待
                        </button>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    );
  };
  const visiblePending = pendingSends.filter((p) => p.tab === activeTab);

  /* 已加载消息只属于当前页签（分页查询按页签取）；页签兜底切换的瞬间
   * 查询还没跟上时先不显示旧页签的消息，避免串话闪帧。 */
  const messagesMatchTab = msgTabKey === activeTab;
  const visibleMessages = messagesMatchTab
    ? loadedMessages.filter((msg) => !(msg.kind === "system" && (
      msg.content.includes("的单聊已开始")
      // bot 加入/移出的系统消息不在群聊显示（含历史的）
      || / 已加入（/.test(msg.content)
      || / 已移出团队。$/.test(msg.content)
    )))
    : [];
  const messagesLoading = (activeConv !== undefined || activeRoom !== undefined)
    && (!messagesMatchTab || (messagesQuery.isPending && loadedMessages.length === 0));

  /* ---------- 左右侧边栏拖拽调宽 ---------- */
  const startResize = (side: "left" | "right") => (e: ReactPointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = side === "left" ? leftWidth : rightWidth;
    setDraggingSide(side);
    const move = (ev: PointerEvent) => {
      // 指针位移是视觉像素，布局宽度要除以界面缩放比
      const dx = (ev.clientX - startX) / (settings.uiScale / 100);
      if (side === "left") setLeftWidth(clampW(startW + dx, 220, 420));
      else setRightWidth(clampW(startW - dx, 240, 440));
    };
    const up = () => {
      setDraggingSide(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const resizeHandle = (side: "left" | "right") => (
    <div role="separator" aria-orientation="vertical" tabIndex={0}
      aria-label={side === "left" ? "拖拽调节左侧栏宽度，双击恢复默认" : "拖拽调节右侧栏宽度，双击恢复默认"}
      aria-valuenow={side === "left" ? leftWidth : rightWidth}
      aria-valuemin={side === "left" ? 220 : 240} aria-valuemax={side === "left" ? 420 : 440}
      title="拖拽调宽 · 双击恢复默认"
      data-dragging={draggingSide === side || undefined}
      onPointerDown={startResize(side)}
      onDoubleClick={() => (side === "left" ? setLeftWidth(288) : setRightWidth(300))}
      onKeyDown={(e) => {
        const step = (e.shiftKey ? 40 : 10) * (side === "left" ? 1 : -1);
        if (e.key === "ArrowRight") { e.preventDefault(); side === "left" ? setLeftWidth((w) => clampW(w + step, 220, 420)) : setRightWidth((w) => clampW(w + step, 240, 440)); }
        if (e.key === "ArrowLeft") { e.preventDefault(); side === "left" ? setLeftWidth((w) => clampW(w - step, 220, 420)) : setRightWidth((w) => clampW(w - step, 240, 440)); }
      }}
      className={`resize-handle relative z-10 hidden w-[7px] shrink-0 cursor-col-resize touch-none md:block ${side === "left" ? "-ml-[4px]" : "-mr-[4px]"}`} />
  );

  const isRoomPage = !!activeRoom && !activeConv;
  const showRightDesktop = !isRoomPage && (rightOpen ?? true);
  const toggleRight = () => {
    const visible = window.innerWidth < 1024 ? rightOpen === true : showRightDesktop;
    setRightOpen(!visible);
  };
  const segControl = (ariaLabel: string, value: string,
    options: { value: string; label: string }[], onChange: (v: string) => void) => (
    <div role="group" aria-label={ariaLabel} className="flex shrink-0 rounded-lg bg-[var(--field-bg)] p-0.5">
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={value === o.value}
          aria-label={`${ariaLabel}：${o.label}`} onClick={() => onChange(o.value)}
          className={`focus-ring-inset no-hover-tint min-h-0 rounded-md px-2.5 py-1 text-[12px] whitespace-nowrap transition-colors duration-200 ${value === o.value ? "bg-[var(--seg-thumb)] font-medium text-[var(--text)] shadow-[var(--shadow-tip)]" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
          {o.label}
        </button>
      ))}
    </div>
  );
  const settingRow = (label: string, control: ReactNode) => (
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
      <span className="shrink-0 text-[13px] text-[var(--text)]">{label}</span>
      {control}
    </div>
  );
  const sliderRow = (label: string, value: number, min: number, max: number, unit: string,
    onChange: (v: number) => void) => (
    <div className="flex items-center gap-3 py-2.5">
      <span className="w-[84px] shrink-0 text-[13px] whitespace-nowrap text-[var(--text)]">{label}</span>
      <input type="range" aria-label={label} className="setting-range min-w-0 flex-1"
        min={min} max={max} step={1} value={value}
        style={{ "--val": `${((value - min) / (max - min)) * 100}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))} />
      <span className="tnum w-10 shrink-0 text-right text-[12px] text-[var(--dim)]">{value}{unit}</span>
    </div>
  );

  const rightVisible = isNarrow ? rightOpen === true : showRightDesktop;
  const topControls = isRoomPage ? null : (
    <span className="flex items-center gap-0.5">
      <button type="button" onClick={toggleRight} aria-pressed={rightVisible}
        aria-label={rightVisible ? "收起右侧成员详情栏" : "展开右侧成员详情栏"} title="成员详情"
        className={`${iconBtnCls} ${rightVisible ? "bg-[var(--surface-alt)] text-[var(--text)]" : ""}`}><PanelRight size={16} /></button>
    </span>
  );

  /* ---------- 右栏：成员详情（只显示头像、AI 名称、历史聊天记录） ---------- */
  const rightPanel = (
    <div className="drawer-scroll slim-scroll flex h-full flex-col overflow-y-auto px-4 pt-safe-offset-3 pb-safe-offset-4">
      <div className="flex items-center justify-end gap-0.5">
        {detailBot && hasFullAccess && (
          <button type="button" aria-label={`编辑 ${detailBot.name} 的资料`} title="编辑资料"
            onClick={() => { setMemberForm(detailBot); if (isNarrow) setRightOpen(false); }} className={iconBtnCls}><Pencil size={14} /></button>
        )}
        <button type="button" aria-label="收起右侧栏" onClick={() => setRightOpen(false)} className={iconBtnCls}><X size={15} /></button>
      </div>
      {detailBot ? (
        <>
          <div className="flex flex-col items-center pt-2 text-center">
            <Avatar member={detailBot} size={56} />
            <p className="max-w-full truncate pt-2.5 text-[15px] font-semibold text-[var(--text)]">{detailBot.name}</p>
          </div>
          <h3 className="pt-5 pb-1 text-[12px] font-medium text-[var(--dim)]">历史聊天记录</h3>
          {allConvs.filter((c) => c.memberId === detailBot.id).length > 0 ? (
            <ul className="space-y-0.5">
              {allConvs.filter((c) => c.memberId === detailBot.id).map((c) => (
                <li key={c.id}>
                  <div className={`group flex items-center gap-0.5 rounded-lg pr-1 ${activeTab === `conv:${c.id}` ? "bg-[var(--surface-alt)]" : "hover:bg-[var(--hover)]"}`}>
                    <button type="button" aria-label={`打开对话 ${c.title || detailBot.name}`} onClick={() => openConversation(c)}
                      className={`focus-ring-inset no-hover-tint flex min-w-0 flex-1 items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[12px] ${activeTab === `conv:${c.id}` ? "text-[var(--text)]" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                      <MessageSquare size={12} className="shrink-0 text-[var(--faint)]" />
                      <span className="min-w-0 flex-1 truncate">{c.title || `与 ${detailBot.name} 的单聊`}</span>
                      <span className="tnum shrink-0 text-[10px] text-[var(--faint)]">{relTime(c.updatedAt)}</span>
                    </button>
                    {canUse && (
                    <button type="button" aria-label={`重命名会话 ${c.title || detailBot.name}`} onClick={() => setConvRename(c)}
                      className="reveal-on-hover focus-ring-inset no-hover-tint flex h-6 w-9 shrink-0 items-center justify-center rounded text-[var(--faint)] hover:text-[var(--text)] md:w-6"><Pencil size={11} /></button>
                    )}
                    {hasFullAccess && (confirmDeleteConvId === c.id ? (
                      <button type="button" data-confirm-delete aria-label="确认删除会话"
                        onClick={() => { deleteConversation.mutate(c.id); closeConvTab(c.id); pruneTabState([`conv:${c.id}`]); setConfirmDeleteConvId(null); }}
                        className="shrink-0 rounded border border-[var(--border)] bg-[var(--panel-2)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--red)] hover:bg-[var(--surface-alt)]">确认</button>
                    ) : (
                      <button type="button" aria-label={`删除会话 ${c.title || detailBot.name}`} onClick={() => setConfirmDeleteConvId(c.id)}
                        className="reveal-on-hover focus-ring-inset no-hover-tint flex h-6 w-9 shrink-0 items-center justify-center rounded text-[var(--faint)] hover:text-[var(--red)] md:w-6"><Trash2 size={11} /></button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="px-2 py-1 text-[12px] text-[var(--faint)]">还没有单聊记录。</p>}
          {canUse && detailBot.agentType === "chat" && (
            <>
              <h3 className="pt-5 pb-1 text-[12px] font-medium text-[var(--dim)]">
                AI 虚拟形象{resolvePersona(detailBot)
                  ? ` · ${PERSONA_BY_ID[resolvePersona(detailBot) ?? ""]?.name ?? ""}` : "（选头像）"}
              </h3>
              {!hasFullAccess && detailBot.avatarUrl ? (
                <p className="px-2 py-1 text-[12px] text-[var(--faint)]">
                  这个 bot 用的是上传的头像，只读身份不能换成虚拟形象。
                </p>
              ) : (
              <div className="grid grid-cols-5 gap-1.5" role="group"
                aria-label={`为 ${detailBot.name} 选择 AI 虚拟形象头像`}>
                {PERSONA_AVATARS.map((persona) => {
                  const selected = resolvePersona(detailBot) === persona.id;
                  return (
                    <button key={persona.id} type="button" aria-pressed={selected}
                      aria-label={`为 ${detailBot.name} 选择虚拟形象 ${persona.name}`}
                      title={persona.name} disabled={setPersonaAvatar.isPending}
                      onClick={() => setPersonaAvatar.mutate({ memberId: detailBot.id, personaId: persona.id })}
                      className={`focus-ring-inset no-hover-tint relative aspect-square min-h-0 overflow-hidden rounded-xl transition-opacity disabled:opacity-50 ${selected ? "ring-2 ring-[var(--text)] ring-offset-1 ring-offset-[var(--panel)]" : "hover:opacity-85"}`}>
                      <img src={persona.src} alt="" draggable={false} loading="lazy" decoding="async"
                        className="block h-full w-full object-cover object-center" />
                      {selected && (
                        <span aria-hidden="true" className="absolute right-0.5 bottom-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-[var(--btn-bg)] text-[var(--btn-text)]">
                          <Check size={10} strokeWidth={3} />
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              )}
            </>
          )}
        </>
      ) : (
        <p className="pt-4 text-[12px] leading-relaxed text-[var(--faint)]">还没有 bot</p>
      )}
    </div>
  );

  /* ---------- 房间聊天记录面板：按日期分组，点某天跳到当天第一条定位 ---------- */
  const roomHistoryPanel = (
    <div className="drawer-scroll slim-scroll flex h-full flex-col overflow-y-auto px-4 pt-safe-offset-3 pb-safe-offset-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-[14px] font-semibold text-[var(--text)]">
          <History size={15} aria-hidden="true" className="shrink-0 text-[var(--dim)]" />
          <span className="truncate">聊天记录{activeRoom ? ` · ${activeRoom.name}` : ""}</span>
        </h3>
        <span className="flex shrink-0 items-center gap-0.5">
          <button type="button" aria-label="刷新聊天记录" title="刷新"
            onClick={() => roomHistoryQuery.refetch()} className={iconBtnCls}>
            <RefreshCw size={14} className={roomHistoryQuery.isFetching ? "animate-spin" : ""} aria-hidden="true" />
          </button>
          <button type="button" aria-label="关闭聊天记录面板" onClick={() => setRoomHistoryOpen(false)} className={iconBtnCls}>
            <X size={15} aria-hidden="true" />
          </button>
        </span>
      </div>
      {roomHistoryQuery.data && (
        <p className="tnum pt-1 text-[12px] text-[var(--faint)]">共 {roomHistoryQuery.data.total} 条 · 点日期跳到当天第一条</p>
      )}
      {roomHistoryQuery.isPending ? (
        <div className="space-y-3 pt-4" role="status" aria-label="正在加载聊天记录">
          {[0, 1, 2].map((i) => <div key={i} className="skeleton h-12 w-full rounded-xl" />)}
        </div>
      ) : roomHistoryQuery.isError ? (
        <p className="pt-4 text-[12px] text-[var(--red)]" role="alert">
          聊天记录没加载出来，<button type="button" aria-label="重试加载聊天记录"
            onClick={() => roomHistoryQuery.refetch()}
            className="min-h-0 font-medium underline underline-offset-2">重试</button>
        </p>
      ) : (roomHistoryQuery.data?.days.length ?? 0) === 0 ? (
        <p className="pt-4 text-[12px] leading-relaxed text-[var(--faint)]">这个房间还没有聊天记录。</p>
      ) : (
        <ul className="space-y-0.5 pt-3">
          {roomHistoryQuery.data?.days.map((day) => (
            <li key={day.date}>
              <button type="button"
                aria-label={`跳到 ${dayLabel(day.date)} 的聊天记录，共 ${day.count} 条`}
                onClick={() => {
                  if (!activeRoom) return;
                  jumpToMessage(`room:${activeRoom.id}`, day.firstMessageId);
                  if (isNarrow) setRoomHistoryOpen(false);
                }}
                className="focus-ring-inset no-hover-tint block w-full rounded-xl px-2.5 py-2 text-left hover:bg-[var(--hover)]">
                <span className="flex items-baseline gap-2">
                  <span className="text-[13px] font-semibold text-[var(--text)]">{dayLabel(day.date)}</span>
                  <span className="tnum text-[11px] text-[var(--faint)]">{day.count} 条</span>
                  <span className="tnum ml-auto shrink-0 text-[11px] text-[var(--faint)]">
                    {day.firstTime}{day.lastTime !== day.firstTime ? `–${day.lastTime}` : ""}
                  </span>
                </span>
                {day.preview && (
                  <span className="mt-0.5 line-clamp-2 block text-[12px] leading-relaxed text-[var(--dim)]">
                    <span className="font-medium">{day.previewSender}：</span>{day.preview}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  /* 边缘滑动（手机）：左边缘右滑拉出左抽屉、右边缘左滑拉出右栏（房间页无右栏），
   * 抽屉打开时反向滑动收起；弹窗打开时不响应。只认横向主导的滑动，不抢纵向滚动。 */
  const onEdgeTouchStart = (e: ReactTouchEvent) => {
    edgeTouch.current = null;
    if (!isNarrow || settingsOpen || memberForm || roomForm || convRename || composerPop || plusOpen) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const mode = leftOpen ? "closeL"
      : rightOpen === true && !isRoomPage ? "closeR"
      : t.clientX <= 20 ? "openL"
      : t.clientX >= window.innerWidth - 20 && !isRoomPage ? "openR"
      : null;
    if (mode) edgeTouch.current = { x: t.clientX, y: t.clientY, mode };
  };
  const onEdgeTouchEnd = (e: ReactTouchEvent) => {
    const start = edgeTouch.current;
    edgeTouch.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (start.mode === "openL" && dx > 0) setLeftOpen(true);
    else if (start.mode === "closeL" && dx < 0) setLeftOpen(false);
    else if (start.mode === "openR" && dx < 0) setRightOpen(true);
    else if (start.mode === "closeR" && dx > 0) setRightOpen(false);
  };

  const composerBlock = (
    <>
          {/* 输入框：无内层矩形框，focus 只亮光标；没有 bot 的空状态不显示 */}
          {activeTab !== "none" && (
          <div className={`px-3 sm:px-6 ${data.members.some(isBot) ? "" : "pb-safe"}`}>
            <div className="relative mx-auto max-w-3xl pb-1 md:pb-3">
              {(slashOpen || mentionCandidates.length > 0) && (
                <div data-composer-pop onContextMenu={(e) => e.preventDefault()} className={isNarrow
                  ? "anim-sheet composer-sheet composer-pop slim-scroll absolute bottom-full left-0 z-20 mb-2 max-h-[calc(var(--app-h,100dvh)*0.55/var(--ui-scale,1))] w-max min-w-[min(200px,68%)] max-w-[68%] overflow-y-auto rounded-3xl border border-[var(--border-strong)] bg-[var(--panel-2)] p-1.5 shadow-[var(--shadow-pop)]"
                  : "anim-pop composer-pop absolute bottom-full left-0 z-10 mb-2 w-72 max-w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] p-1.5 shadow-[var(--shadow-pop)]"} role="menu"
                  aria-label={slashOpen ? "命令提示" : "选择要 @ 的成员"}>
                  {slashOpen
                    ? slashCandidates.map((c, i) => (
                      <button key={c.cmd} type="button" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setMenuIndex(i)}
                        onClick={() => { setDraft(""); runCommand(c.cmd); }}
                        className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left ${i === menuIndex ? "bg-[var(--hover)]" : "hover:bg-[var(--hover)]"}`}>
                        <span className="text-[13px] font-medium text-[var(--text)]">{c.cmd}</span>
                        <span className="truncate text-[12px] text-[var(--dim)]">{c.desc}</span>
                      </button>
                    ))
                    : mentionCandidates.map((c, i) => c.kind === "all" ? (
                      <button key="mention-all" type="button" aria-label="所有bot：房内已配置 bot 依次回复，未配置跳过"
                        onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setMenuIndex(i)} onClick={() => pickMention(c)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left ${i === menuIndex ? "bg-[var(--hover)]" : "hover:bg-[var(--hover)]"}`}>
                        <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-alt)] text-[var(--dim)]"><Users size={15} /></span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">所有bot</span>
                          <span className="block text-[11px] text-[var(--faint)]">
                            房内已配置 {roomMembers.filter(botConfigured).length} 位依次回复
                            {roomMembers.some((m) => !botConfigured(m))
                              ? ` · 未配置 ${roomMembers.filter((m) => !botConfigured(m)).length} 位跳过` : ""}
                          </span>
                        </span>
                      </button>
                    ) : (
                      <button key={c.m.id} type="button" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setMenuIndex(i)} onClick={() => pickMention(c)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left ${i === menuIndex ? "bg-[var(--hover)]" : "hover:bg-[var(--hover)]"}`}>
                        <Avatar member={c.m} size={28} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13px] font-medium">{c.m.name}</span>
                          {botConfigured(c.m)
                            ? <span className="block text-[11px] text-[var(--faint)]">{hasFullAccess ? `${connLabel(c.m)} · ${accessLabel(c.m)}` : connLabel(c.m)}</span>
                            : <span className="block text-[11px] text-[var(--amber)]">{hasFullAccess ? `未配置 · ${missingText(c.m)}` : "未配置"}</span>}
                        </span>
                      </button>
                    ))}
                </div>
              )}
              {plusOpen && (
                  <div data-composer-pop onContextMenu={(e) => e.preventDefault()} className={isNarrow
                    ? "anim-sheet composer-sheet composer-pop absolute bottom-full left-0 z-20 mb-2 w-[min(220px,68%)] max-w-[68%] rounded-3xl border border-[var(--border-strong)] bg-[var(--panel-2)] p-1.5 shadow-[var(--shadow-pop)]"
                    : "anim-pop composer-pop absolute bottom-full left-0 z-20 mb-2 w-60 rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] p-1.5 shadow-[var(--shadow-pop)]"} role="menu" aria-label="添加附件与更多操作">
                    <div className="menu-stagger">
                      <button type="button" style={{ "--i": 0 } as CSSProperties} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                        onClick={() => { setPlusOpen(false); fileRef.current?.click(); }}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--hover)]">
                        <Paperclip size={14} className="text-[var(--dim)]" />添加图片或文件
                      </button>
                      <button type="button" style={{ "--i": 1 } as CSSProperties} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()} onClick={pasteLongText}
                        className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-[var(--text)] hover:bg-[var(--hover)]">
                        <ClipboardPaste size={14} className="text-[var(--dim)]" />粘贴长文本
                      </button>
                    </div>
                  </div>
              )}
              {composerPop && (
                  /* 弹层收窄贴触发按钮：移动端宽度硬上限为输入栏宽的 68%
                   * （百分比不受界面缩放 uiScale 影响，125% 缩放也不会撑满屏）；
                   * 模型列表按最长模型名自适应宽（w-max，封顶截断），
                   * 右缘对齐模型按钮右缘（右偏 60px = 发送钮+间距+内边距）。 */
                  <div data-composer-pop onContextMenu={(e) => e.preventDefault()} className={isNarrow
                    ? composerPop === "effort"
                      ? "anim-sheet composer-sheet composer-pop absolute right-0 bottom-full z-20 mb-2 w-[248px] max-w-[68%] touch-none rounded-3xl border border-[var(--border-strong)] bg-[var(--panel-2)] shadow-[var(--shadow-pop)]"
                      : "anim-sheet composer-sheet composer-pop slim-scroll absolute right-[60px] bottom-full z-20 mb-2 max-h-[calc(var(--app-h,100dvh)*0.55/var(--ui-scale,1))] w-max min-w-[min(180px,68%)] max-w-[68%] overflow-y-auto rounded-3xl border border-[var(--border-strong)] bg-[var(--panel-2)] shadow-[var(--shadow-pop)]"
                    : composerPop === "effort"
                      ? "anim-pop-r composer-pop absolute right-0 bottom-full z-20 mb-2 w-[272px] max-w-[calc((100vw-2rem)/var(--ui-scale,1))] rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] shadow-[var(--shadow-pop)]"
                      : "anim-pop-r composer-pop slim-scroll absolute right-0 bottom-full z-20 mb-2 max-h-[calc(60dvh/var(--ui-scale,1))] w-max min-w-[240px] max-w-[min(340px,calc((100vw-2rem)/var(--ui-scale,1)))] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] shadow-[var(--shadow-pop)]"}
                    role="menu" aria-label={composerPop === "model" ? "选择模型" : "选择推理强度"}>
                    {composerPop === "model" ? (
                      <div className="p-1.5">
                        {modelGroups.length === 0 && (
                          <p className="px-2.5 py-2 text-[12px] text-[var(--dim)]">还没有 bot</p>
                        )}
                        {modelGroups.map((m) => {
                          const expanded = expandedModelBotId === m.id;
                          // 官网拉到的模型 + 当前已配置/已选模型（拉不到也保留已配置的能选）
                          const fetched = expanded && modelsQuery.data?.ok ? modelsQuery.data.models : [];
                          const models = [...new Set([
                            ...fetched, m.model,
                            ...(m.id === currentBot?.id ? [selectedModel] : []),
                          ].filter(Boolean))];
                          return (
                            <div key={m.id}>
                              <button type="button" aria-expanded={expanded}
                                aria-label={`${expanded ? "收起" : "展开"} ${m.name} 的模型`}
                                onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                                onClick={() => setExpandedModelBotId(expanded ? -1 : m.id)}
                                className="focus-ring-inset no-hover-tint flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[var(--hover)]">
                                <span className={`min-w-0 flex-1 truncate text-[13px] ${m.id === currentBot?.id ? "font-semibold text-[var(--text)]" : "text-[var(--dim)]"}`}>{m.name}</span>
                                {!botConfigured(m) && <span className="shrink-0 text-[11px] text-[var(--amber)]">未配置</span>}
                                <ChevronDown size={14} aria-hidden="true"
                                  className={`shrink-0 text-[var(--faint)] transition-transform duration-200 ${expanded ? "rotate-180" : ""}`} />
                              </button>
                              {expanded && (
                                <>
                                  {modelsQuery.isPending && (
                                    <p className="flex items-center gap-2 px-2.5 py-2 text-[12px] text-[var(--dim)]" role="status">
                                      <Loader2 size={13} className="animate-spin" aria-hidden="true" />
                                      正在向官网拉模型列表…
                                    </p>
                                  )}
                                  {!modelsQuery.isPending && modelsQuery.data && !modelsQuery.data.ok && (
                                    <div className="px-2.5 py-1.5">
                                      <p className="text-[12px] leading-relaxed text-[var(--amber)]">{modelsQuery.data.message}</p>
                                      <button type="button" onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => modelsQuery.refetch()}
                                        className="pressable mt-1 rounded-full border border-[var(--border)] px-2.5 py-1 text-[11px] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">重新拉取</button>
                                    </div>
                                  )}
                                  {models.length > 0 ? models.map((model) => {
                                    const active = m.id === currentBot?.id && selectedModel === model;
                                    return (
                                      <button key={model} type="button" aria-pressed={active}
                                        onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                                        onClick={() => {
                                          if (activeRoom && !activeConv && !botConfigured(m)) {
                                            setNotice(hasFullAccess
                                              ? `${m.name} 还没配置好（${missingText(m)}），配好前不能在房间里回复。点左侧他的编辑先去配置。`
                                              : `${m.name} 还没配置好，配好前不能在房间里回复。等主人配好再聊。`);
                                            setComposerPop(null);
                                            return;
                                          }
                                          updateCfg({ targetId: m.id, model }); setComposerPop(null);
                                        }}
                                        className={`focus-ring-inset no-hover-tint flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left ${active ? "bg-[var(--surface-alt)]" : "hover:bg-[var(--hover)]"}`}>
                                        <span className="flex w-4 shrink-0 justify-center" aria-hidden="true">
                                          {active && <Check size={14} className="text-[var(--text)]" />}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate text-[13px] text-[var(--text)]">{model}</span>
                                        {model === m.model && <span className="shrink-0 text-[10px] text-[var(--faint)]">已配置</span>}
                                      </button>
                                    );
                                  }) : !modelsQuery.isPending && (
                                    <p className="px-2.5 py-1.5 text-[12px] text-[var(--dim)]">还没有可用模型</p>
                                  )}
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <EffortSlider value={cfg.effort} onChange={(effort) => updateCfg({ effort })} />
                    )}
                  </div>
              )}
              <input ref={fileRef} type="file" multiple className="hidden" aria-label="选择要添加的图片或文件"
                accept="image/*,.txt,.md,.json,.csv,.log,.py,.js,.ts,.tsx,.jsx,.java,.html,.css,.xml,.yml,.yaml,.toml,.sh,.sql,.c,.cpp,.h,.go,.rs,.ini"
                onChange={(e) => { if (e.target.files) void addFiles(e.target.files); e.target.value = ""; }} />
              <div
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); void addFiles(e.dataTransfer.files); }}
                className={`composer-shell glass-card${glassBlurCls} rounded-3xl border px-4 pt-3 pb-2 shadow-[var(--shadow-card)] ${dragOver ? "border-[color-mix(in_srgb,var(--text)_40%,transparent)]" : "border-[var(--border)]"}`}>
                {attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 pb-2">
                    {attachments.map((a) => (
                      <span key={a.id} className="anim-chip relative">
                        {a.kind === "image" && a.preview ? (
                          <button type="button" aria-label={`查看大图 ${a.name}`}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => previewImage(a.preview ?? "", a.name)}
                            className="pressable block cursor-zoom-in">
                            <img src={a.preview} alt={a.name} className="h-14 w-14 rounded-xl border border-[var(--border)] object-cover" />
                          </button>
                        ) : (
                          <span className="flex h-14 items-center gap-2 rounded-xl bg-[var(--surface-alt)] pr-7 pl-3">
                            <FileText size={16} className="shrink-0 text-[var(--dim)]" />
                            <span className="min-w-0">
                              <span className="block max-w-[150px] truncate text-[12px] font-medium text-[var(--text)]">{a.name}</span>
                              <span className="tnum block text-[11px] text-[var(--faint)]">{fmtSize(a.size)}</span>
                            </span>
                          </span>
                        )}
                        <button type="button" aria-label={`移除附件 ${a.name}`} onMouseDown={(e) => e.preventDefault()}
                          onClick={() => setAttachments((prev) => prev.filter((x) => x.id !== a.id))}
                          className="pressable touch-exempt absolute -top-1.5 -right-1.5 flex h-6 w-6 md:h-5 md:w-5 items-center justify-center rounded-full bg-[var(--surface-alt)] text-[var(--dim)] shadow-[var(--shadow-tip)] hover:text-[var(--text)]">
                          <X size={11} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
                <textarea ref={inputRef} {...FIELDS.sendMessage.content} aria-label="发送消息" rows={1} value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value); setMenuIndex(0); setMenuDismissed(false);
                    e.target.style.height = "auto";
                    e.target.style.height = `${Math.min(e.target.scrollHeight, 160)}px`;
                  }}
                  onKeyDown={onDraftKey}
                  onFocus={() => {
                    if (composerBlurTimer.current !== null) {
                      window.clearTimeout(composerBlurTimer.current);
                      composerBlurTimer.current = null;
                    }
                    setComposerFocused(true);
                    if (isNarrow) setUsageOpen(false);
                    window.setTimeout(() => {
                      const el = scrollRef.current;
                      if (el) el.scrollTo({ top: el.scrollHeight });
                    }, 320);
                  }}
                  onBlur={() => {
                    if (composerBlurTimer.current !== null) window.clearTimeout(composerBlurTimer.current);
                    composerBlurTimer.current = window.setTimeout(() => {
                      composerBlurTimer.current = null;
                      setComposerFocused(false);
                    }, 220);
                  }}
                  onPaste={(e) => {
                    const files = Array.from(e.clipboardData.files);
                    if (files.length > 0) { e.preventDefault(); void addFiles(files); }
                  }}
                  placeholder={landingBot ? "随便说点什么…" : activeConv ? `和 ${activeConvBot?.name ?? "bot"} 聊…` : activeRoom ? `在「${activeRoom.name}」发消息…` : "发消息…"}
                  className="composer-input max-h-40 w-full resize-none border-0 bg-transparent p-0 text-[14px] leading-relaxed text-[var(--text)] shadow-none outline-none placeholder:text-[var(--faint)] focus:outline-none" />
                <div className="mt-1 flex items-center gap-1">
                    <button type="button" data-composer-trigger aria-label="添加图片、文件等" aria-expanded={plusOpen} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { setComposerPop(null); setPlusOpen((v) => !v); }}
                      className={`pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[var(--dim)] select-none [-webkit-touch-callout:none] md:h-8 md:w-8 transition-transform duration-200 hover:bg-[var(--hover)] hover:text-[var(--text)] ${plusOpen ? "rotate-45" : ""}`}>
                      <Plus size={17} />
                    </button>
                  {draft.length > 3000 && (
                    <span className="tnum shrink-0 text-[11px] text-[var(--faint)]" aria-label={`已输入 ${draft.length} 字，最多 4000 字`}>
                      {draft.length}/4000
                    </span>
                  )}
                  <span className="ml-auto flex min-w-0 items-center gap-1">
                    <button type="button" data-composer-trigger aria-label="选择推理强度" aria-expanded={composerPop === "effort"} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { setPlusOpen(false); setComposerPop(composerPop === "effort" ? null : "effort"); }}
                      className={`pressable no-hover-tint flex shrink-0 items-center gap-1 rounded-full px-2 py-1.5 text-[12px] select-none [-webkit-touch-callout:none] hover:bg-[var(--hover)] ${composerPop === "effort" ? "bg-[var(--surface-alt)] text-[var(--text)]" : cfg.effort !== "off" ? "text-[var(--text)]" : "text-[var(--dim)]"}`}>
                      <Lightbulb size={13} aria-hidden="true" className={cfg.effort === "high" ? "text-[#a78bfa]" : ""} />
                      <span className={cfg.effort === "high" ? "font-semibold text-[#a78bfa]" : ""}>{EFFORTS.find((e) => e.id === cfg.effort)?.en ?? "Off"}</span>
                      <ChevronDown size={12} aria-hidden="true" className={`shrink-0 text-[var(--faint)] transition-transform duration-200 ${composerPop === "effort" ? "rotate-180" : ""}`} />
                    </button>
                    <button type="button" data-composer-trigger aria-label="选择模型" aria-expanded={composerPop === "model"} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { setPlusOpen(false); setExpandedModelBotId(currentBot?.id ?? -1); setComposerPop(composerPop === "model" ? null : "model"); }}
                      className={`pressable no-hover-tint flex min-w-0 items-center gap-1.5 rounded-full px-2 py-1.5 text-[12px] select-none [-webkit-touch-callout:none] hover:bg-[var(--hover)] ${composerPop === "model" ? "bg-[var(--surface-alt)] text-[var(--text)]" : "text-[var(--dim)]"}`}>
                      <span className="max-w-[104px] truncate sm:max-w-[170px]">{selectedModel || currentBot?.name || "选模型"}</span>
                      <ChevronDown size={12} aria-hidden="true" className={`shrink-0 text-[var(--faint)] transition-transform duration-200 ${composerPop === "model" ? "rotate-180" : ""}`} />
                    </button>
                    <button type="button" aria-label="发送" onMouseDown={(e) => e.preventDefault()}
                      disabled={anySending || createConversation.isPending || (!draft.trim() && attachments.length === 0)} onClick={() => void submitDraft()}
                      className={`pressable focus-ring-inset no-hover-tint relative flex h-11 min-h-0 w-11 shrink-0 md:h-9 md:w-9 items-center justify-center overflow-hidden rounded-full transition-all duration-200 disabled:opacity-40 ${draft.trim() || attachments.length > 0 ? "send-ready bg-[var(--btn-bg)] text-[var(--btn-text)]" : "bg-[var(--surface-alt)] text-[var(--faint)]"}`}>
                      {anySending || createConversation.isPending ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={17} />}
                    </button>
                  </span>
                </div>
              </div>
              {(() => {
                const soloBot = landingBot ?? activeConvBot;
                if (soloBot && !botConfigured(soloBot)) {
                  return <p role="status" className="anim-toast mt-1 text-[12px] text-[var(--amber)]">{hasFullAccess
                    ? `${soloBot.name} 还没配置好（${missingText(soloBot)}），配好才能真实回复。点左侧他的编辑去配置。`
                    : `${soloBot.name} 还没配置好，配好才能真实回复。等主人配好再聊。`}</p>;
                }
                if (activeRoom && !activeConv && roomMembers.length > 0 && !roomMembers.some(botConfigured)) {
                  return <p role="status" className="anim-toast mt-1 text-[12px] text-[var(--amber)]">{hasFullAccess
                    ? "这个房间里的 bot 都还没配置好，配好后才能回复。点左侧 bot 的编辑去配置。"
                    : "这个房间里的 bot 都还没配置好，配好后才能回复。等主人配好再聊。"}</p>;
                }
                return null;
              })()}
              {draftError && <p className="anim-toast mt-1 text-[12px] text-[var(--red)]">{draftError}</p>}
            </div>
          </div>
          )}
    </>
  );

  // 移动端打字（输入框聚焦）时底部用量栏折叠收起，桌面端常显
  const hideUsageBar = !hasFullAccess || (isNarrow && composerFocused);

  return (
    <div style={rootStyle} className={`app-root relative flex flex-col overflow-hidden bg-[var(--bg)] text-[var(--text)] ${draggingSide ? "cursor-col-resize select-none" : ""} ${composerPop || plusOpen || (isNarrow && (slashOpen || mentionCandidates.length > 0)) ? "pop-lock" : ""}`}
      onTouchStart={onEdgeTouchStart} onTouchEnd={onEdgeTouchEnd}>
      {/* 壁纸层：铺满窗口底层，聊天区透出；透明度是与主题底色的混合，模糊放大一圈防边缘露白 */}
      {wallpaperBackground && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
          <div className="absolute -inset-8 transition-opacity duration-300"
            style={{ background: wallpaperBackground, opacity: settings.wallpaperOpacity / 100, filter: settings.wallpaperBlur > 0 ? `blur(${settings.wallpaperBlur}px)` : undefined }} />
        </div>
      )}
      {/* 桌面壳（Tauri）应用内顶栏：浏览器/移动端不渲染，见 desktop-shell.tsx */}
      <DesktopTitleBar />
      {/* 移动端抽屉打开时主区抬到余额栏（z-20）之上：抽屉在主区容器内，
          不抬层的话余额栏会压住抽屉底部，左栏「设置」被挡住点不到。
          顶部安全区不放这一层（会在标签栏上方留空隙），收进标签栏内部
          （.tab-bar-top），栏背景铺满到屏幕顶边贴紧顶部。 */}
      <div className={`relative ${isNarrow && (leftOpen || rightOpen === true || roomHistoryOpen) ? "z-30" : "z-10"} flex min-h-0 flex-1 pr-safe pl-safe`}>
        {/* 输入栏弹层全屏遮罩：必须挂在这一层，不能放进 composerBlock——
         * 落地页 landing-composer 的入场动画 transform 会成为 fixed 的
         * containing block，把遮罩困在输入栏宽度内只盖下半截，上半屏
         * 下层仍可点可选（真机「下层被选中」真因）。模型/推理/+ 全尺寸
         * 都拦（桌面透明）；命令/@ 打字中出现，只在移动端拦。 */}
        {(composerPop || plusOpen || (isNarrow && (slashOpen || mentionCandidates.length > 0))) && (
          <button type="button" aria-label="关闭弹层" tabIndex={-1} data-composer-scrim
            className={`anim-fade app-fixed fixed inset-x-0 z-[15] touch-none select-none [-webkit-touch-callout:none] [-webkit-user-select:none] ${isNarrow ? "bg-[var(--scrim)]" : "bg-transparent"}`}
            onPointerDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onPointerUp={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
            onContextMenu={(e) => e.preventDefault()}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); setComposerPop(null); setPlusOpen(false); setMenuDismissed(true); }} />
        )}
        {!isNarrow && (
          <aside className={`sidebar-width glass-panel${glassBlurCls} shrink-0 overflow-hidden border-r border-[var(--border)]`}
            style={{ width: leftCollapsed ? 64 : leftWidth }}>
            {leftCollapsed ? railPanel : <div className="h-full" style={{ width: leftWidth }}>{leftPanel}</div>}
          </aside>
        )}
        {!isNarrow && !leftCollapsed && resizeHandle("left")}

        {leftOpen && (
          <div className="app-fixed fixed inset-x-0 z-40 overscroll-none md:hidden" role="dialog" aria-label="bot 列表">
            <button type="button" aria-label="关闭面板" className="anim-fade absolute inset-0 touch-none bg-[var(--scrim)] backdrop-blur-[2px]" onClick={() => setLeftOpen(false)} />
            <aside className={`anim-drawer-l glass-panel${glassBlurCls} absolute inset-y-0 left-0 h-full w-[86%] max-w-[340px] overflow-hidden overscroll-none shadow-2xl`}>
              <button type="button" aria-label="关闭" onClick={() => setLeftOpen(false)}
                className="absolute top-safe-offset-2 right-2 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-[var(--surface-alt)]"><X size={16} /></button>
              {leftPanel}
            </aside>
          </div>
        )}

        <main className="flex min-w-0 flex-1 flex-col">
          <div className={`glass-bar${glassBlurCls} tab-bar-top flex items-center gap-1 border-b border-[var(--border)] px-2 pb-1.5 select-none [-webkit-touch-callout:none]`}>
            <button type="button" aria-label="打开 bot 列表" onClick={() => setLeftOpen(true)}
              className={`${iconBtnCls} shrink-0 md:hidden`}><Users size={16} /></button>
            <button type="button" aria-label="搜索 bot、房间与聊天记录" aria-expanded={searchOpen}
              onClick={() => {
                setSearchOpen(true);
                setLeftOpen(true);
                window.setTimeout(() => document.querySelector<HTMLInputElement>("[data-search-input]")?.focus(), 160);
              }}
              className={`${iconBtnCls} shrink-0 md:hidden ${searchOpen ? "bg-[var(--surface-alt)] text-[var(--text)]" : ""}`}><Search size={16} /></button>
            <div ref={tabListRef} className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" role="tablist" aria-label="对话页签">
            {[...new Set([...(activeRoom ? [activeRoom.id] : []), ...openRoomIds])].map((id) => {
              const room = data.rooms.find((x) => x.id === id);
              if (!room) return null;
              return (
                <span key={`room:${id}`} className={`anim-tab flex shrink-0 items-center gap-1 rounded-lg pr-1 pl-2 text-[12px] ${activeTab === `room:${id}` ? "bg-[var(--surface-alt)] text-[var(--text)]" : "text-[var(--dim)] hover:bg-[var(--hover)]"}`}>
                  <button type="button" role="tab" aria-selected={activeTab === `room:${id}`} aria-label={`房间 ${room.name}`}
                    onClick={() => enterRoom(room)} className="focus-ring-inset no-hover-tint flex max-w-[170px] items-center gap-1.5 rounded-md py-1">
                    <RoomAvatar members={roomMemberList(room)} size={20} />
                    <span className="truncate">{room.name}</span>
                  </button>
                  <button type="button" aria-label={`关闭房间页签 ${room.name}`} onClick={() => closeRoomTab(id)}
                    className="focus-ring-inset no-hover-tint flex h-6 w-9 shrink-0 items-center justify-center rounded-md hover:bg-[var(--hover)] md:w-6"><X size={12} /></button>
                </span>
              );
            })}
            {[...new Set([...(activeConv ? [activeConv.id] : []), ...openConvIds])].map((id) => {
              const c = data.conversations.find((x) => x.id === id);
              if (!c) return null;
              const bot = memberById(c.memberId);
              return (
                <span key={`conv:${id}`} title={canUse ? "右键重命名会话" : undefined}
                  onContextMenu={(e) => { if (canUse) { e.preventDefault(); setConvRename(c); } }}
                  className={`anim-tab flex shrink-0 items-center gap-1 rounded-lg pr-1 pl-2 text-[12px] ${activeTab === `conv:${id}` ? "bg-[var(--surface-alt)] text-[var(--text)]" : "text-[var(--dim)] hover:bg-[var(--hover)]"}`}>
                  <button type="button" role="tab" aria-selected={activeTab === `conv:${id}`} aria-label={`单聊 ${bot?.name ?? ""}`}
                    onClick={() => { setMsgAnchor(null); setHighlightMsgId(null); setOpenConvIds((ids) => ids.includes(id) ? ids : [...ids, id]); setActiveTab(`conv:${id}`); setSelSource("conv"); if (bot) setDetailBotId(bot.id); }}
                    className="focus-ring-inset no-hover-tint flex max-w-[170px] items-center gap-1.5 rounded-md py-1.5">
                    <Avatar member={bot} size={18} />
                    <span className="truncate">{bot?.name ?? "单聊"}</span>
                  </button>
                  <button type="button" aria-label={`关闭单聊页签 ${bot?.name ?? ""}`} onClick={() => closeConvTab(id)}
                    className="focus-ring-inset no-hover-tint flex h-6 w-9 shrink-0 items-center justify-center rounded-md hover:bg-[var(--hover)] md:w-6"><X size={12} /></button>
                </span>
              );
            })}
            {[...new Set([...(landingBot ? [landingBot.id] : []), ...openLandingIds])].map((id) => {
              const bot = data.members.find((x) => x.id === id && isBot(x));
              if (!bot) return null;
              return (
                <span key={`landing:${id}`} className={`anim-tab flex shrink-0 items-center gap-1 rounded-lg pr-1 pl-2 text-[12px] ${activeTab === `landing:${id}` ? "bg-[var(--surface-alt)] text-[var(--text)]" : "text-[var(--dim)] hover:bg-[var(--hover)]"}`}>
                  <button type="button" role="tab" aria-selected={activeTab === `landing:${id}`} aria-label={`${bot.name} 落地页`}
                    onClick={() => { setMsgAnchor(null); setHighlightMsgId(null); setOpenLandingIds((ids) => ids.includes(id) ? ids : [...ids, id]); setActiveTab(`landing:${id}`); setSelSource("bot"); setDetailBotId(id); }}
                    className="focus-ring-inset no-hover-tint flex max-w-[170px] items-center gap-1.5 rounded-md py-1.5">
                    <Avatar member={bot} size={18} />
                    <span className="truncate">{bot.name}</span>
                  </button>
                  <button type="button" aria-label={`关闭 ${bot.name} 落地页页签`}
                    onClick={() => closeLandingTab(id)}
                    className="focus-ring-inset no-hover-tint flex h-6 w-9 shrink-0 items-center justify-center rounded-md hover:bg-[var(--hover)] md:w-6"><X size={12} /></button>
                </span>
              );
            })}
            </div>
            <span className="shrink-0 pl-1">{topControls}</span>
          </div>

          {notice && (
            <div role={notice.kind === "error" ? "alert" : "status"}
              className={`anim-toast flex items-center justify-between gap-2 notice-bar${notice.kind === "success" ? " notice-bar-success" : notice.kind === "error" ? " notice-bar-error" : ""} px-4 py-2 text-[13px]`}>
              <span>{notice.text}</span>
              <button type="button" aria-label="关闭提示" onClick={() => setNotice("")} className="flex h-11 w-11 shrink-0 items-center justify-center md:h-8 md:w-8"><X size={15} /></button>
            </div>
          )}

          {activeRoom && !activeConv && (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto px-3 py-2" aria-label="房间成员">
              {roomMembers.map((m) => {
                const configured = botConfigured(m);
                return (
                <button key={m.id} type="button" aria-pressed={configured && currentBot?.id === m.id}
                  aria-label={configured ? `设 ${m.name} 为回复 bot` : `${m.name} 未配置，${missingText(m)}`}
                  title={configured ? m.name : `${m.name} 未配置 · ${missingText(m)}`}
                  onClick={() => {
                    if (!configured) {
                      setNotice(hasFullAccess
                        ? `${m.name} 还没配置好（${missingText(m)}），配好前不能在房间里回复。点左侧他的编辑先去配置。`
                        : `${m.name} 还没配置好，配好前不能在房间里回复。等主人配好再聊。`);
                      return;
                    }
                    updateCfg({ targetId: m.id, model: m.model || "" }); setDetailBotId(m.id);
                  }}
                  className={`focus-ring-inset no-hover-tint flex shrink-0 items-center gap-1.5 rounded-full border py-1 pr-3 pl-1.5 text-[12px] transition-colors duration-200 ${configured && currentBot?.id === m.id ? "border-[var(--border-strong)] bg-[var(--surface-alt)] font-medium text-[var(--text)]" : "border-[var(--border)] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]"} ${configured ? "" : "opacity-70"}`}>
                  <Avatar member={m} size={20} />
                  {m.name}
                  {!configured && <span className="text-[11px] text-[var(--amber)]">未配置</span>}
                </button>
                );
              })}
              {roomMembers.length === 0 && (
                <span className="shrink-0 text-[12px] text-[var(--faint)]">房间里还没有 bot</span>
              )}
              {canUse && (
              <button type="button" aria-label="添加房间成员" onClick={() => setRoomForm(activeRoom)}
                className="focus-ring-inset no-hover-tint flex shrink-0 items-center gap-1 rounded-full bg-[var(--surface-alt)] px-3 py-1.5 text-[12px] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
                <Plus size={13} aria-hidden="true" />成员
              </button>
              )}
              <button type="button" aria-label="查看房间聊天记录" aria-expanded={roomHistoryOpen}
                title="聊天记录（按日期跳转）"
                onClick={() => setRoomHistoryOpen((v) => !v)}
                className={`focus-ring-inset no-hover-tint ml-auto flex shrink-0 items-center gap-1 rounded-full px-3 py-1.5 text-[12px] transition-colors duration-200 ${roomHistoryOpen ? "bg-[var(--surface-alt)] font-medium text-[var(--text)]" : "text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]"}`}>
                <History size={13} aria-hidden="true" />聊天记录
              </button>
            </div>
          )}
          {landingBot ? (
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* ASCII 鲨鱼氛围层（ascii-sharks，MIT）：铺满底层、不拦截点击，
                  内容浮于上层；离开落地页即卸载停播。 */}
              <AsciiOcean theme={theme} />
              <div key={landingBot.id} className="slim-scroll relative z-10 flex flex-1 flex-col items-center justify-center overflow-y-auto px-4 py-4 md:py-8">
                <div className="landing-avatar-wrap relative">
                  <span aria-hidden="true" className="landing-halo" />
                  <Avatar member={landingBot} size={96} />
                </div>
                <div key={`${greetingPick.titleIdx}-${greetingPick.subIdx}-${landingBot.id}`}>
                  <h1 className="landing-title pt-5 text-center text-[22px] font-semibold tracking-tight text-[var(--text)]">{greetingTitle}</h1>
                  <p className="landing-subtitle pt-1.5 text-center text-[13px] text-[var(--dim)]">{greetingSubtitle}</p>
                </div>
                <div className="landing-composer w-full max-w-2xl pt-7">{composerBlock}</div>
              </div>
              <a href="https://github.com/stackedlol/ascii-sharks" target="_blank" rel="noreferrer"
                aria-label="ASCII 鲨鱼动画来自 ascii-sharks（作者 drewdi，MIT 协议）"
                className="landing-credit absolute right-3 bottom-2 z-10 text-[10px] leading-none text-[var(--faint)] opacity-60 transition-opacity duration-200 hover:opacity-100">
                ascii sharks · drewdi
              </a>
            </div>
          ) : (
            <>
              {/* 滚动区负边距延伸到输入框下方：消息在输入框周围透明区可见，
                  只被输入框圆角框本身挡住，不再被一整块方形区域横切遮住；
                  底部留白 = 输入框实际高度 + 间距，滚到底最后一条完整可见。 */}
              <div className="relative flex min-h-0 flex-1 flex-col" style={{ marginBottom: -composerH }}>
              <div ref={scrollRef} onScroll={onMessagesScroll}
                style={{ paddingBottom: composerH + 16 }}
                className={`chat-no-select slim-scroll flex-1 overflow-y-auto ${compact ? "space-y-2.5 pt-3" : "space-y-5 pt-5"}`}>
                {messagesMatchTab && messagesQuery.hasNextPage && (
                  <div className="flex justify-center px-4">
                    <button type="button" aria-label="加载更早的消息"
                      disabled={messagesQuery.isFetchingNextPage} onClick={fetchOlder}
                      className="pressable focus-ring-inset no-hover-tint flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--panel-2)] px-3.5 py-1.5 text-[12px] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)] disabled:opacity-60">
                      {messagesQuery.isFetchingNextPage
                        ? <><Loader2 size={13} className="animate-spin" aria-hidden="true" />加载中…</>
                        : "加载更早的消息"}
                    </button>
                  </div>
                )}
                {visibleMessages.map((msg, idx) => {
                  const isFailure = msg.kind === "member" && msg.content.startsWith("⚠️ 调用");
                  const prevUser = isFailure
                    ? [...visibleMessages.slice(0, idx)].reverse().find((x) => x.kind === "user")
                    : undefined;
                  return (
                  <div key={msg.id} data-msg-id={msg.id}
                    className={highlightMsgId === msg.id ? "msg-highlight" : undefined}>
                    <MessageRow msg={msg} sender={memberById(msg.senderId)}
                      memberNames={memberNames} fontSize={settings.fontSize} bubblePad={bubblePad} />
                    {isFailure && prevUser && (
                      <div className="anim-toast flex px-4 pt-1.5 sm:px-8" style={{ paddingLeft: "calc(1rem + 46px + 0.625rem)" }}>
                        <button type="button" aria-label={`重新发送上一条消息给 ${msg.senderName}`}
                          disabled={anySending}
                          onClick={() => resendPrevious(prevUser.content, msg.senderId)}
                          className="pressable focus-ring-inset no-hover-tint rounded-full border border-[var(--border)] bg-[var(--panel-2)] px-3 py-1 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--hover)] disabled:opacity-50">
                          重新发送
                        </button>
                      </div>
                    )}
                  </div>
                  );
                })}
                {visiblePending.map(renderPendingSend)}
                {messagesLoading && visibleMessages.length === 0 && visiblePending.length === 0 && (
                  <div className="space-y-4 px-4 sm:px-8" role="status" aria-label="正在加载消息">
                    <div className="skeleton h-4 w-2/5" />
                    <div className="skeleton ml-auto h-4 w-1/3" />
                    <div className="skeleton h-4 w-1/2" />
                  </div>
                )}
                {!messagesLoading && visibleMessages.length === 0 && visiblePending.length === 0 && (
                  activeTab === "none" ? (
                    <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                      <p className="text-[17px] font-semibold tracking-tight text-[var(--text)]">还没有 bot</p>
                      <p className="pt-1.5 max-w-[320px] text-[13px] leading-relaxed text-[var(--dim)]">
                        {hasFullAccess
                          ? "从预设库选一个 AI，填上 API Key 就能聊；房间等需要群聊时再建。"
                          : "等主人添加并配置好 bot，就能在这里聊天。"}
                      </p>
                      {hasFullAccess && (
                        <button type="button" aria-label="添加 bot"
                          onClick={() => setMemberForm("new")}
                          className="pressable focus-ring-inset mt-5 flex items-center gap-1.5 rounded-full bg-[var(--btn-bg)] px-4 py-2 text-[13px] font-medium text-[var(--btn-text)] transition-colors duration-200 hover:bg-[var(--btn-hover)]">
                          <Plus size={15} aria-hidden="true" />添加 bot
                        </button>
                      )}
                    </div>
                  ) : (
                    <p className="px-4 text-center text-[13px] text-[var(--faint)]">还没有消息</p>
                  )
                )}
              </div>
              {showJumpBottom && anchorId === null && (
                <button type="button" aria-label="回到底部看最新消息"
                  onClick={() => {
                    const el = scrollRef.current;
                    el?.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
                    nearBottomRef.current = true;
                    setShowJumpBottom(false);
                  }}
                  style={{ bottom: composerH + 12 }}
                  className="anim-toast pressable focus-ring-inset no-hover-tint absolute right-4 z-10 flex items-center gap-1 rounded-full border border-[var(--border-strong)] bg-[var(--panel-2)] px-3 py-1.5 text-[12px] font-medium text-[var(--text)] shadow-[var(--shadow-pop)] hover:bg-[var(--hover)]">
                  <ChevronDown size={13} aria-hidden="true" />回到底部
                </button>
              )}
              {anchorId !== null && (
                <div className="anim-toast pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4"
                  style={{ bottom: composerH + 8 }}>
                  <button type="button" aria-label="回到最新消息" onClick={backToLatest}
                    className="pressable focus-ring-inset no-hover-tint pointer-events-auto flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--panel-2)] px-3.5 py-1.5 text-[12px] font-medium text-[var(--text)] shadow-[var(--shadow-tip)] hover:bg-[var(--hover)]">
                    <ChevronDown size={13} aria-hidden="true" />正在看历史 · 回到最新
                  </button>
                </div>
              )}
              </div>
              <div ref={composerWrapRef} className="composer-overlay relative z-20 shrink-0">{composerBlock}</div>
            </>
          )}
        </main>

        {showRightDesktop && !isNarrow && (
          <>
            {resizeHandle("right")}
            <aside className={`glass-panel${glassBlurCls} hidden shrink-0 border-l border-[var(--border)] md:block`} style={{ width: rightWidth }}>{rightPanel}</aside>
          </>
        )}
        {rightOpen === true && isNarrow && !isRoomPage && (
          <div className="app-fixed fixed inset-x-0 z-40 overscroll-none md:hidden" role="dialog" aria-label="成员详情">
            <button type="button" aria-label="关闭面板" className="anim-fade absolute inset-0 touch-none bg-[var(--scrim)] backdrop-blur-[2px]" onClick={() => setRightOpen(false)} />
            <aside className={`anim-drawer-r glass-panel${glassBlurCls} absolute inset-y-0 right-0 h-full w-[86%] max-w-[360px] overflow-hidden overscroll-none shadow-2xl`}>{rightPanel}</aside>
          </div>
        )}
        {roomHistoryOpen && isRoomPage && !isNarrow && (
          <aside aria-label="房间聊天记录" className={`glass-panel${glassBlurCls} hidden shrink-0 border-l border-[var(--border)] md:block`} style={{ width: rightWidth }}>{roomHistoryPanel}</aside>
        )}
        {roomHistoryOpen && isNarrow && isRoomPage && (
          <div className="app-fixed fixed inset-x-0 z-40 overscroll-none md:hidden" role="dialog" aria-label="房间聊天记录">
            <button type="button" aria-label="关闭面板" className="anim-fade absolute inset-0 touch-none bg-[var(--scrim)] backdrop-blur-[2px]" onClick={() => setRoomHistoryOpen(false)} />
            <aside className={`anim-drawer-r glass-panel${glassBlurCls} absolute inset-y-0 right-0 h-full w-[86%] max-w-[360px] overflow-hidden overscroll-none shadow-2xl`}>{roomHistoryPanel}</aside>
          </div>
        )}
      </div>

      {/* 底部用量栏：各 bot 图标 + 剩余额度/已用，点开看大致额度，悬停看明细；
          移动端打字时折叠收起（hideUsageBar），给消息区让位 */}
      {data.members.some(isBot) && (
        <div className="relative z-20 shrink-0">
          {usageOpen && !hideUsageBar && (
            <>
              <button type="button" aria-label="关闭用量面板" tabIndex={-1}
                className="anim-fade fixed inset-0 cursor-default" onClick={() => setUsageOpen(false)} />
              <div role="dialog" aria-label="使用量 · 所有智能体"
                className="anim-pop absolute bottom-full left-2 z-10 mb-2 w-[min(430px,calc((100vw-1rem)/var(--ui-scale,1)))] overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] shadow-[var(--shadow-pop)]">
                <div className="flex items-center justify-between px-4 py-3">
                  <span className="text-[14px] font-semibold text-[var(--text)]">使用量 <span className="font-normal text-[var(--faint)]">· 所有智能体</span></span>
                  <span className="flex items-center gap-1">
                    <button type="button" aria-label="刷新额度" title="刷新额度" disabled={usageRefreshing}
                      onClick={() => void refreshUsage()}
                      className="pressable flex h-8 w-8 items-center justify-center rounded-full text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)] disabled:opacity-50">
                      <RefreshCw size={14} className={usageRefreshing ? "animate-spin" : ""} aria-hidden="true" />
                    </button>
                    <button type="button" aria-label="关闭用量面板"
                      onClick={() => setUsageOpen(false)}
                      className="pressable flex h-8 w-8 items-center justify-center rounded-full text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
                      <X size={15} aria-hidden="true" />
                    </button>
                  </span>
                </div>
                <ul className="slim-scroll max-h-[calc(var(--app-h,100dvh)*0.5/var(--ui-scale,1))] overflow-y-auto pb-1.5">
                  {data.members.filter(isBot).map((m) => {
                    const info = usageById.get(m.id);
                    const expanded = usageExpandedId === m.id;
                    const dimmed = quotaDimmed(m);
                    return (
                      <li key={m.id}>
                        <button type="button" aria-expanded={expanded}
                          aria-label={`${m.name} 额度 ${info?.headline ?? "查询中"}，点开详情`}
                          title={info ? info.detail.join("\n") : undefined}
                          onClick={() => setUsageExpandedId(expanded ? null : m.id)}
                          className="focus-ring-inset no-hover-tint flex min-h-0 w-full items-center gap-2.5 px-4 py-2 text-left hover:bg-[var(--hover)]">
                          <Avatar member={m} size={24} showDot={false} dimmed={dimmed} />
                          <span className={`min-w-0 flex-1 truncate text-[13px] font-medium ${dimmed ? "text-[var(--faint)]" : "text-[var(--text)]"}`}>{m.name}</span>
                          {info?.percent !== null && info?.percent !== undefined && (
                            <>
                              <span aria-hidden="true" className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-[var(--surface-alt)]">
                                <span className="block h-full rounded-full bg-[var(--dim)]" style={{ width: `${info.percent}%` }} />
                              </span>
                              <span className="tnum shrink-0 text-[12px] text-[var(--dim)]">{info.percent}%</span>
                            </>
                          )}
                          <span className={`tnum shrink-0 text-[12px] ${info?.status === "ok" ? "text-[var(--text)]" : info?.status === "unconfigured" ? "text-[var(--amber)]" : info?.status === "insufficient" ? "text-[var(--faint)]" : "text-[var(--dim)]"}`}>
                            {info?.headline ?? "查询中…"}
                          </span>
                          <ChevronRight size={14} aria-hidden="true"
                            className={`shrink-0 text-[var(--faint)] transition-transform duration-200 ${expanded ? "rotate-90" : ""}`} />
                        </button>
                        {expanded && info && (
                          <div className="anim-fade px-4 pb-2.5 pl-[52px]">
                            {info.detail.map((line, i) => (
                              <p key={i} className="text-[12px] leading-relaxed text-[var(--dim)]">{line}</p>
                            ))}
                            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1">
                              <span className="tnum text-[11px] text-[var(--faint)]">
                                更新于 {new Date(info.updatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}
                              </span>
                              {info.rechargeUrl && (
                                <a href={info.rechargeUrl} target="_blank" rel="noreferrer noopener"
                                  aria-label={`${m.name} ${info.rechargeLabel || "去续费"}（新窗口打开官网）`}
                                  className="pressable inline-flex items-center gap-1 rounded-full bg-[var(--btn-bg)] px-2.5 py-1 text-[11px] font-medium text-[var(--btn-text)] hover:bg-[var(--btn-hover)]">
                                  {info.rechargeLabel || "去续费"}
                                  <ExternalLink size={11} aria-hidden="true" />
                                </a>
                              )}
                            </p>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {usageQuery.isError && (
                  <p role="alert" className="px-4 pb-3 text-[12px] text-[var(--red)]">额度没查到，点右上角刷新重试。</p>
                )}
                <p className="tnum border-t border-[var(--border)] px-4 py-2 text-[11px] text-[var(--faint)]">
                  每 10 分钟自动刷新{usageQuery.dataUpdatedAt > 0
                    ? ` · 上次 ${new Date(usageQuery.dataUpdatedAt).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}`
                    : ""}
                </p>
              </div>
            </>
          )}
          <div className="collapse-grid" data-open={!hideUsageBar || undefined} aria-hidden={hideUsageBar} inert={hideUsageBar}>
            <div className="collapse-inner">
          <div className={`balance-bar glass-bar${glassBlurCls} flex items-center gap-1 border-t border-[var(--border)] px-2 pb-safe sm:px-3`}>
            <button type="button" aria-expanded={usageOpen} aria-label="查看各 bot 剩余额度"
              onClick={() => setUsageOpen((v) => !v)}
              className="pressable shrink-0 rounded-md px-1.5 py-1 text-[12px] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
              剩余
            </button>
            <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto">
              {data.members.filter(isBot).map((m) => {
                const info = usageById.get(m.id);
                const dimmed = quotaDimmed(m);
                return (
                  <button key={m.id} type="button"
                    aria-label={`${m.name} 额度 ${info?.headline ?? "查询中"}`}
                    title={info ? `${m.name}\n${info.detail.join("\n")}` : m.name}
                    onClick={() => { setUsageOpen(true); setUsageExpandedId(m.id); }}
                    className="pressable no-hover-tint flex shrink-0 items-center gap-1.5 rounded-md px-1.5 py-1 hover:bg-[var(--hover)]">
                    <Avatar member={m} size={16} showDot={false} dimmed={dimmed} />
                    <span className={`tnum text-[12px] ${info?.status === "ok" ? "text-[var(--text)]" : info?.status === "unconfigured" ? "text-[var(--amber)]" : info?.status === "insufficient" ? "text-[var(--faint)]" : "text-[var(--dim)]"}`}>
                      {info?.headline ?? "…"}
                    </span>
                  </button>
                );
              })}
            </div>
            <button type="button" aria-label="刷新额度" title="刷新额度" disabled={usageRefreshing}
              onClick={() => void refreshUsage()}
              className="pressable flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--faint)] hover:bg-[var(--hover)] hover:text-[var(--text)] disabled:opacity-50">
              <RefreshCw size={13} className={usageRefreshing ? "animate-spin" : ""} aria-hidden="true" />
            </button>
          </div>
            </div>
          </div>
        </div>
      )}

      {dragOverlays}
      {tip && (
        <div role="tooltip"
          className="anim-fade pointer-events-none fixed z-[60] flex items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)] px-2.5 py-1.5 text-[12px] whitespace-nowrap text-[var(--text)] shadow-[var(--shadow-tip)]"
          style={{ left: tip.x, top: tip.y, transform: "translateY(-50%)" }}>
          {tip.label}
          {tip.kbd && <span className="text-[11px] text-[var(--faint)]">{tip.kbd}</span>}
        </div>
      )}
      <ImageLightbox />
      {authPreview && (
        <div className="app-fixed fixed inset-0 z-[70]">
          <AuthPage onClose={() => setAuthPreview(false)}
            onDone={() => { setAuthPreview(false); setNotice("已登录（预览）", "success"); void state.refetch(); }} />
        </div>
      )}
      {settingsOpen && hasFullAccess && (
        <Modal title="设置" autoFocusField={false}
          onClose={() => { flushSettingsSave(); setSettingsOpen(false); setConfirmClear(false); setConfirmPrune(false); }}
          onDismiss={() => { if (confirmClear) setConfirmClear(false); else if (confirmPrune) setConfirmPrune(false); else { flushSettingsSave(); setSettingsOpen(false); } }}>
          {settingsSaveError && <p role="alert" className="pb-2 text-[12px] text-[var(--red)]">{settingsSaveError}</p>}
          <div role="tablist" aria-label="设置分类"
            className="sticky top-0 z-20 -mx-5 bg-[var(--panel-2)] px-5 pt-1 pb-3"
            onKeyDown={(e) => {
              if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
              const tabs = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
              const cur = tabs.findIndex((t) => t.getAttribute("aria-selected") === "true");
              const next = tabs[(cur + (e.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length];
              next?.focus();
              next?.click();
            }}>
            <div className="flex rounded-lg bg-[var(--field-bg)] p-0.5">
              {SETTINGS_TABS.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={settingsTab === t.id}
                  aria-label={`设置分类：${t.label}`}
                  onClick={(e) => {
                    setSettingsTab(t.id);
                    e.currentTarget.closest(".modal-panel")?.scrollTo({ top: 0 });
                  }}
                  className={`focus-ring-inset no-hover-tint min-h-0 flex-1 rounded-md px-1 py-1.5 text-[13px] whitespace-nowrap transition-colors duration-200 ${settingsTab === t.id ? "bg-[var(--seg-thumb)] font-medium text-[var(--text)] shadow-[var(--shadow-tip)]" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  {t.label}
                </button>
              ))}
            </div>
          </div>
          <div role="tabpanel" aria-label="外观" className={settingsTab === "appearance" ? "divide-y divide-[var(--border)]" : "hidden"}>
            {settingRow("外观", segControl("外观", settings.appearance, [
                { value: "dark", label: "Dark" },
                { value: "light", label: "Light" },
                { value: "system", label: "跟随系统" },
              ], (v) => updateSettings({ appearance: v as Appearance })))}
              {settingRow("界面缩放", segControl("界面缩放", String(settings.uiScale), [
                { value: "90", label: "90%" },
                { value: "100", label: "100%" },
                { value: "110", label: "110%" },
                { value: "125", label: "125%" },
              ], (v) => updateSettings({ uiScale: Number(v) as AppSettings["uiScale"] })))}
              {settingRow("强调色", segControl("强调色", settings.accent, [
                { value: "neutral", label: "中性" },
                { value: "ocean", label: "深海蓝" },
                { value: "violet", label: "紫" },
              ], (v) => updateSettings({ accent: v as AccentId })))}
              <div className="py-2.5">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[13px] text-[var(--text)]">壁纸</span>
                  {settings.wallpaper !== "none" && (
                    <button type="button" aria-label="清除壁纸" onClick={clearWallpaper}
                      className="focus-ring-inset no-hover-tint min-h-0 rounded-md px-1.5 py-0.5 text-[12px] text-[var(--dim)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)]">
                      清除
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-4 gap-2" role="group" aria-label="壁纸">
                  <button type="button" aria-label="无壁纸" aria-pressed={settings.wallpaper === "none"}
                    onClick={() => { setWallpaperError(""); updateSettings({ wallpaper: "none" }); }}
                    className="focus-ring-inset no-hover-tint group min-h-0 text-left">
                    <span className={`flex h-12 items-center justify-center rounded-lg border bg-[var(--field-bg)] text-[var(--faint)] transition-shadow ${settings.wallpaper === "none" ? "border-[var(--text)] ring-1 ring-[var(--text)]" : "border-[var(--border)] group-hover:border-[var(--border-strong)]"}`}>
                      <X size={15} aria-hidden="true" />
                    </span>
                    <span className="mt-1 block text-center text-[11px] text-[var(--dim)]">无</span>
                  </button>
                  {WALLPAPER_PRESETS.map((p) => (
                    <button key={p.id} type="button" aria-label={`壁纸 ${p.name}`} aria-pressed={settings.wallpaper === p.id}
                      onClick={() => { setWallpaperError(""); updateSettings({ wallpaper: p.id }); }}
                      className="focus-ring-inset no-hover-tint group min-h-0 text-left">
                      <span className={`block h-12 rounded-lg border transition-shadow ${settings.wallpaper === p.id ? "border-[var(--text)] ring-1 ring-[var(--text)]" : "border-[var(--border)] group-hover:border-[var(--border-strong)]"}`}
                        style={{ background: p[theme] }} />
                      <span className="mt-1 block text-center text-[11px] text-[var(--dim)]">{p.name}</span>
                    </button>
                  ))}
                  <button type="button" aria-label={customWallpaper ? "自定义壁纸，点按更换" : "上传壁纸图片"}
                    aria-pressed={settings.wallpaper === "custom"}
                    onClick={() => wallpaperFileRef.current?.click()}
                    className="focus-ring-inset no-hover-tint group min-h-0 text-left">
                    {customWallpaper ? (
                      <span className={`block h-12 rounded-lg border bg-cover bg-center transition-shadow ${settings.wallpaper === "custom" ? "border-[var(--text)] ring-1 ring-[var(--text)]" : "border-[var(--border)] group-hover:border-[var(--border-strong)]"}`}
                        style={{ backgroundImage: `url("${customWallpaper}")` }} />
                    ) : (
                      <span className="flex h-12 items-center justify-center rounded-lg border border-dashed border-[var(--border-strong)] text-[var(--dim)] group-hover:text-[var(--text)]">
                        <ImagePlus size={16} aria-hidden="true" />
                      </span>
                    )}
                    <span className="mt-1 block text-center text-[11px] text-[var(--dim)]">{customWallpaper ? "自定义" : "上传"}</span>
                  </button>
                </div>
                <input ref={wallpaperFileRef} type="file" accept="image/*" className="hidden" aria-label="选择壁纸图片"
                  onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void onWallpaperFile(f); }} />
                {wallpaperError && <p role="alert" className="pt-1.5 text-[12px] text-[var(--red)]">{wallpaperError}</p>}
              </div>
              {sliderRow("壁纸透明度", settings.wallpaperOpacity, 10, 100, "%",
                (v) => updateSettings({ wallpaperOpacity: v }))}
              {sliderRow("壁纸模糊", settings.wallpaperBlur, 0, 24, "px",
                (v) => updateSettings({ wallpaperBlur: v }))}
              {sliderRow("侧边栏透明度", settings.sidebarOpacity, 40, 100, "%",
                (v) => updateSettings({ sidebarOpacity: v }))}

          </div>
          <div role="tabpanel" aria-label="聊天" className={settingsTab === "chat" ? "divide-y divide-[var(--border)]" : "hidden"}>
            {settingRow("消息密度", segControl("消息密度", settings.density, [
                { value: "compact", label: "紧凑" },
                { value: "cozy", label: "宽松" },
              ], (v) => updateSettings({ density: v as AppSettings["density"] })))}
              {settingRow("气泡圆角", segControl("气泡圆角", settings.bubbleRadius, [
                { value: "small", label: "小" },
                { value: "medium", label: "中" },
                { value: "large", label: "大" },
              ], (v) => updateSettings({ bubbleRadius: v as AppSettings["bubbleRadius"] })))}
              {settingRow("消息字号", segControl("消息字号", String(settings.fontSize), [
                { value: "13", label: "小" },
                { value: "14", label: "中" },
                { value: "16", label: "大" },
              ], (v) => updateSettings({ fontSize: Number(v) as AppSettings["fontSize"] })))}
            {settingRow("默认推理强度", segControl("默认推理强度", settings.defaultEffort,
                EFFORTS.map((e) => ({ value: e.id, label: e.en })),
                (v) => { updateSettings({ defaultEffort: v as Effort }); updateCfg({ effort: v as Effort }); }))}
              <div className="py-2.5">
                <span className="mb-1.5 block text-[13px] text-[var(--text)]">默认回复 bot</span>
                <SimpleSelect ariaLabel="默认回复 bot" value={String(settings.defaultBotId ?? "")}
                  options={[
                    { value: "", label: "列表最上方" },
                    ...data.members.filter(isBot).map((m) => ({
                      value: String(m.id),
                      label: botConfigured(m) ? m.name : `${m.name}（未配置）`,
                    })),
                  ]}
                  onChange={(v) => {
                    const id = v === "" ? null : Number(v);
                    updateSettings({ defaultBotId: id });
                    const bot = id !== null ? memberById(id) : firstBot;
                    if (bot && botConfigured(bot) && (!activeRoom || roomMembers.some((m) => m.id === bot.id))) {
                      updateCfg({ targetId: bot.id, model: bot.model || "" });
                    }
                  }} />
              </div>
              {settingRow("侧边栏默认", segControl("侧边栏默认", settings.sidebarDefault, [
                { value: "expanded", label: "展开" },
                { value: "collapsed", label: "收起" },
              ], (v) => updateSettings({ sidebarDefault: v as AppSettings["sidebarDefault"] })))}
              {settingRow("发送快捷键", segControl("发送快捷键", settings.sendKey, [
                { value: "enter", label: "Enter" },
                { value: "ctrl-enter", label: "Ctrl+Enter" },
              ], (v) => updateSettings({ sendKey: v as AppSettings["sendKey"] })))}

          </div>
          <div role="tabpanel" aria-label="Key 池" className={settingsTab === "keys" ? "" : "hidden"}>
            <KeyPoolPanel onNotice={setNotice} />

          </div>
          <div role="tabpanel" aria-label="账号" className={settingsTab === "account" ? "" : "hidden"}>
              <div className="border-b border-[var(--border)]">
            {settingRow("你的名字", (
                  <input type="text" aria-label="你的名字" value={settings.userName} maxLength={16}
                    placeholder="怎么称呼你" autoComplete="off"
                    onChange={(e) => updateSettings({ userName: e.target.value })}
                    className="focus-glow w-36 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-1.5 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]" />
                ))}

              </div>
            <AccountAdminPanel
              mode={data.viewer.mode} username={data.viewer.username} viewerName={data.viewer.name} isAdmin={data.viewer.isAdmin}
              onNotice={setNotice}
              onPreviewAuth={() => { setSettingsOpen(false); setAuthPreview(true); }}
              onLoggedOut={() => {
                setSettingsOpen(false);
                try { localStorage.removeItem(META_CACHE_KEY); localStorage.removeItem(MSG_CACHE_KEY); } catch { /* 忽略 */ }
                queryClient.clear();
                void state.refetch();
              }} />

          </div>
          <div role="tabpanel" aria-label="数据" className={settingsTab === "data" ? "" : "hidden"}>
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
              <span className="text-[13px] text-[var(--text)]">用量</span>
              <span className="tnum text-[12px] text-[var(--dim)]">
                {storageStats.data?.allowed
                  ? `${storageStats.data.messages} 条消息 · ${storageStats.data.conversations} 个单聊 · ${storageStats.data.rooms} 个房间 · ${storageStats.data.attachments} 个附件 · 图片 ${fmtSize(storageStats.data.blobBytes)}`
                  : storageStats.data ? "只读身份不能看"
                  : storageStats.isError ? "没读到" : "…"}
              </span>
            </div>
            <button type="button" aria-label="导出全部聊天记录为 JSON 文件" disabled={exportChats.isPending}
              onClick={async () => {
                try {
                  const payload = await exportChats.mutateAsync();
                  if (!payload.allowed) throw new Error(payload.error || "只读身份不能导出聊天记录");
                  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = `tomo-chats-${new Date().toISOString().slice(0, 10)}.json`;
                  a.click();
                  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
                  setNotice("聊天记录已导出", "success");
                } catch (e) { setNotice(localizeError(e), "error"); }
              }}
              className="pressable-soft mt-1 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)] disabled:opacity-50">
              {exportChats.isPending ? "导出中…" : "导出聊天记录"}
            </button>
            {confirmPrune ? (
              <div className="mt-2 flex gap-2">
                <button type="button" aria-label="确认清理 90 天前的消息" disabled={pruneOldMessages.isPending}
                  onClick={async () => {
                    try {
                      const r = await pruneOldMessages.mutateAsync(90);
                      setConfirmPrune(false);
                      void storageStats.refetch();
                      setNotice(r.deleted > 0 ? `已清理 ${r.deleted} 条旧消息` : "没有可清理的旧消息", r.deleted > 0 ? "success" : "warn");
                    } catch (e) { setNotice(localizeError(e), "error"); setConfirmPrune(false); }
                  }}
                  className="pressable-soft flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)] py-2.5 text-[13px] font-semibold text-[var(--red)] hover:bg-[var(--surface-alt)] disabled:opacity-50">
                  {pruneOldMessages.isPending ? "清理中…" : "确认清理"}
                </button>
                <button type="button" aria-label="取消清理" onClick={() => setConfirmPrune(false)}
                  className="pressable-soft flex-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)]">
                  取消
                </button>
              </div>
            ) : (
              <button type="button" aria-label="清理 90 天前的消息（每个对话最近 50 条保留）" onClick={() => setConfirmPrune(true)}
                className="pressable-soft mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)]">
                清理 90 天前的消息
              </button>
            )}
            {confirmClear ? (
              <div className="mt-3 flex gap-2">
                <button type="button" aria-label="确认清空所有聊天记录" disabled={clearAllChats.isPending}
                  onClick={async () => {
                    try {
                      await clearAllChats.mutateAsync();
                      setPendingSends([]);
                      setDraftMap({}); setAttachMap({});
                      setMsgAnchor(null); setHighlightMsgId(null);
                      setOpenConvIds([]);
                      queryClient.removeQueries({ queryKey: ["messages"] });
                      try { localStorage.removeItem(MSG_CACHE_KEY); } catch { /* 忽略 */ }
                      setConfirmClear(false);
                      setSettingsOpen(false);
                      setNotice("聊天记录已清空", "success");
                    } catch (e) { setNotice(localizeError(e), "error"); setConfirmClear(false); }
                  }}
                  className="pressable-soft flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)] py-2.5 text-[13px] font-semibold text-[var(--red)] hover:bg-[var(--surface-alt)] disabled:opacity-50">
                  {clearAllChats.isPending ? "清空中…" : "确认清空"}
                </button>
                <button type="button" aria-label="取消清空" onClick={() => setConfirmClear(false)}
                  className="pressable-soft flex-1 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)]">
                  取消
                </button>
              </div>
            ) : (
              <button type="button" aria-label="清空所有聊天记录" onClick={() => setConfirmClear(true)}
                className="pressable-soft mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--red)] hover:bg-[var(--surface-alt)]">
                <Trash2 size={14} aria-hidden="true" />清空所有聊天记录
              </button>
            )}
          </div>
        </Modal>
      )}
      {convRename && canUse && (
        <RenameConvModal conv={convRename} saving={renameConversation.isPending}
          onClose={() => setConvRename(null)}
          onSave={(title) => renameConversation.mutate({ id: convRename.id, title }, { onSuccess: () => setConvRename(null) })} />
      )}
      {roomForm && canUse && (
        <RoomModal room={roomForm === "new" ? null : roomForm}
          members={data.members.filter(isBot)}
          canConfigure={hasFullAccess}
          saving={createRoom.isPending || updateRoom.isPending}
          onClose={() => setRoomForm(null)}
          onSave={async (name, memberIds) => {
            if (roomForm === "new") {
              const r = await createRoom.mutateAsync({ name, memberIds });
              setRoomForm(null);
              setOpenRoomIds((ids) => ids.includes(r.id) ? ids : [...ids, r.id]);
              setActiveTab(`room:${r.id}`);
              setSelSource("room");
              setLeftOpen(false);
            } else {
              await updateRoom.mutateAsync({
                id: roomForm.id, name, memberIds,
                // 打开编辑时的名+成员作版本，期间别人改过服务端拒绝并刷新
                expectedVersion: `${roomForm.name}\u0000${roomForm.memberIds.join(",")}`,
              });
              setRoomForm(null);
            }
          }}
          onDelete={roomForm !== "new" && hasFullAccess ? async () => {
            await deleteRoom.mutateAsync(roomForm.id);
            closeRoomTab(roomForm.id);
            pruneTabState([`room:${roomForm.id}`]);
            setRoomHistoryOpen(false);
            if (msgAnchor?.tab === `room:${roomForm.id}`) { setMsgAnchor(null); setHighlightMsgId(null); }
            setRoomForm(null);
          } : undefined} />
      )}
      {memberForm && hasFullAccess && (
        <MemberModal member={memberForm === "new" ? null : memberForm} saving={saveMember.isPending}
          onTest={(v) => testConnection.mutateAsync(v)}
          onClose={() => setMemberForm(null)}
          onSave={async (v) => { await saveMember.mutateAsync(v); setMemberForm(null); }}
          onDelete={memberForm !== "new" && !(memberForm.kind === "owner" && memberForm.agentType !== "chat")
            ? async () => { await deleteBot(memberForm.id); setMemberForm(null); } : undefined} />
      )}
    </div>
  );
}

/* 点击逻辑：点空白区或 Esc 不直接关——走 onDismiss，由弹窗自己决定
 * （编辑类默认保存完成、删除确认默认返回不删）；右上 × 是明确的返回，走 onClose。 */
function Modal({ title, onClose, onDismiss, children, wide = false, autoFocusField = true }: {
  title: string; onClose: () => void; onDismiss?: () => void; children: ReactNode; wide?: boolean;
  autoFocusField?: boolean;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // onClose 每次父组件渲染都是新函数，若进 effect 依赖，App 一重渲染（点测试连接、
  // 8 秒轮询刷新）effect 就重跑、把焦点抢回第一个输入框（名称）。用 ref 存最新
  // onClose，effect 只在弹窗打开时跑一次：聚焦一次，关闭时还焦点给触发按钮。
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onDismiss ?? onClose;
  useEffect(() => {
    const trigger = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") { onCloseRef.current(); return; }
      // 焦点陷阱：Tab 只在弹窗内循环，不落到背景页面
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([type="file"]), textarea, select, a[href], [tabindex]:not([tabindex="-1"])',
      )).filter((el) => el.offsetParent !== null || el === document.activeElement);
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener("keydown", onKey);
    if (autoFocusField) {
      panelRef.current?.querySelector<HTMLElement>('input:not([type="range"]):not([type="file"]), textarea, select')?.focus();
    } else {
      panelRef.current?.focus({ preventScroll: true });
    }
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      trigger?.focus?.();
    };
  }, []);
  return (
    <div className="modal-wrap app-fixed fixed inset-x-0 z-50 flex items-stretch justify-center md:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="关闭弹窗" className="anim-fade absolute inset-0 bg-[var(--scrim-strong)] backdrop-blur-[3px]" onClick={() => (onDismiss ?? onClose)()} />
      <div ref={panelRef} tabIndex={-1} className={`modal-panel anim-sheet slim-scroll relative h-full w-full overflow-y-auto outline-none bg-[var(--panel-2)] px-5 pt-safe-offset-5 pb-safe-offset-5 shadow-[var(--shadow-modal)] md:h-auto md:max-h-[calc(92dvh/var(--ui-scale,1))] md:rounded-2xl md:border md:border-[var(--border)] md:p-5 ${wide ? "md:w-[min(920px,calc(100vw-3rem))] md:max-w-[920px] md:p-7" : "md:max-w-md"}`}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[var(--text)]">{title}</h2>
          <button type="button" aria-label="关闭" onClick={onClose}
            className="pressable flex h-11 min-h-0 w-11 shrink-0 items-center justify-center rounded-full text-[var(--dim)] hover:bg-[var(--surface-alt)] hover:text-[var(--text)] md:h-8 md:w-8"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

/* 模态框统一样式（简约中性风）：输入浅灰底细边、主按钮主题色
 * （亮黑底白字 / 暗白底黑字）、删除红字 + 与面板同色背景，不用蓝色/粉红底 */
const inputCls = "focus-glow w-full rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-2 text-[13px] text-[var(--text)] outline-none placeholder:text-[var(--faint)]";
const labelCls = "mb-1 block text-[12px] font-medium text-[var(--dim)]";
const saveBtnCls = "pressable-soft mt-4 w-full rounded-lg bg-[var(--btn-bg)] py-2.5 text-[13px] font-medium text-[var(--btn-text)] hover:bg-[var(--btn-hover)] disabled:opacity-50";
const deleteBtnCls = "pressable-soft mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--red)] hover:bg-[var(--surface-alt)]";
const confirmDeleteBtnCls = "pressable-soft mt-2 w-full rounded-lg border border-[var(--border-strong)] bg-[var(--panel-2)] py-2.5 text-[13px] font-semibold text-[var(--red)] hover:bg-[var(--surface-alt)]";

/* 简约下拉（与聊天输入栏模型下拉同款）：触发框同输入框样式，弹层圆角卡片 +
 * 选中行浅灰底 + 勾选；不用原生 select（系统弹层风格不统一）。
 * 点外关闭且不拦截点击本身，Esc 只关下拉（不触发弹窗的保存/返回），
 * 靠近视口底部时向上展开。 */
function SimpleSelect<T extends string>({ ariaLabel, value, options, onChange, placeholder }: {
  ariaLabel: string; value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [dropUp, setDropUp] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(0, options.findIndex((o) => o.value === value));
  const selected = options[selectedIndex];

  const toggle = () => {
    if (!open) {
      const r = triggerRef.current?.getBoundingClientRect();
      if (r) {
        /* 键盘弹起时按 visualViewport 高度算，弹层不展开到键盘后面 */
        const vh = window.visualViewport?.height ?? window.innerHeight;
        const needed = Math.min(vh * 0.5, options.length * 38 + 16);
        setDropUp(vh - r.bottom < needed && r.top > vh - r.bottom);
      }
    }
    setOpen((v) => !v);
  };
  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    optionRefs.current[selectedIndex]?.focus();
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close(true);
    };
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const moveFocus = (from: number, delta: number) => {
    const next = Math.min(options.length - 1, Math.max(0, from + delta));
    optionRefs.current[next]?.focus();
  };

  return (
    <div ref={rootRef} className="relative">
      <button type="button" ref={triggerRef} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open}
        onClick={toggle}
        onKeyDown={(e) => { if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !open) { e.preventDefault(); toggle(); } }}
        className={`${inputCls} focus-ring-inset no-hover-tint flex items-center justify-between gap-2 text-left`}>
        <span className={`min-w-0 flex-1 truncate ${selected && selected.value === value ? "" : "text-[var(--faint)]"}`}>
          {selected && selected.value === value ? selected.label : placeholder ?? selected?.label ?? ""}
        </span>
        <ChevronDown size={14} aria-hidden="true"
          className={`shrink-0 text-[var(--faint)] transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div role="listbox" aria-label={ariaLabel}
          className={`${dropUp ? "anim-pop bottom-full mb-1.5" : "anim-pop-tl top-full mt-1.5"} slim-scroll absolute right-0 left-0 z-30 max-h-[calc(var(--app-h,100dvh)*0.5/var(--ui-scale,1))] overflow-y-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--panel-2)] p-1.5 shadow-[var(--shadow-pop)]`}>
          {options.map((o, i) => {
            const active = o.value === value;
            return (
              <button key={o.value} type="button" role="option" aria-selected={active}
                ref={(el) => { optionRefs.current[i] = el; }}
                onClick={() => { onChange(o.value); close(true); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); moveFocus(i, 1); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); moveFocus(i, -1); }
                  else if (e.key === "Home") { e.preventDefault(); moveFocus(i, -i); }
                  else if (e.key === "End") { e.preventDefault(); moveFocus(i, options.length - 1 - i); }
                  else if (e.key === "Tab") close(false);
                }}
                className={`focus-ring-inset no-hover-tint flex min-h-0 w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] ${active ? "bg-[var(--surface-alt)] font-medium text-[var(--text)]" : "text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]"}`}>
                <span className="flex w-4 shrink-0 justify-center" aria-hidden="true">
                  {active && <Check size={14} className="text-[var(--text)]" />}
                </span>
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* 性格角色设定选项（聊天 bot）：id 存服务端，服务端映射成系统提示指令 */
const PERSONA_PRESET_OPTIONS = [
  { value: "", label: "不设定" },
  { value: "warm", label: "温和亲切" },
  { value: "sharp", label: "犀利直接" },
  { value: "humorous", label: "幽默轻松" },
  { value: "rigorous", label: "严谨专业" },
  { value: "lively", label: "活泼元气" },
  { value: "steady", label: "沉稳可靠" },
  { value: "tsundere", label: "毒舌吐槽" },
];
const SPEAKING_STYLE_OPTIONS = [
  { value: "", label: "不设定" },
  { value: "concise", label: "简洁直接 · 先结论" },
  { value: "detailed", label: "详细展开 · 讲透原理" },
  { value: "casual", label: "口语自然 · 像聊天" },
  { value: "formal", label: "正式专业" },
  { value: "examples", label: "善用比喻和例子" },
];
/* 工作设定选项（工作 agent） */
const WORK_STYLE_OPTIONS = [
  { value: "", label: "不设定" },
  { value: "plan_first", label: "先计划后执行" },
  { value: "hands_on", label: "直接动手少问" },
  { value: "careful", label: "谨慎复核 · 改完自测" },
  { value: "report_often", label: "多汇报进度" },
  { value: "fast", label: "追求速度 · 先交付" },
];
type TestResult = { ok: boolean; message: string; latencyMs: number | null };
function MemberModal({ member, saving, onClose, onSave, onDelete, onTest }: {
  member: Member | null; saving: boolean; onClose: () => void;
  onSave: (v: Parameters<typeof api.saveMember>[0]) => Promise<void>; onDelete?: () => Promise<void>;
  onTest: (v: Parameters<typeof api.testConnection>[0]) => Promise<TestResult>;
}) {
  const matchedPreset = member && !member.endpoint && !member.command
    ? findPresetByName(member.name)
    : undefined;
  const [name, setName] = useState(member?.name ?? "");
  const [role, setRole] = useState(member?.role ?? "");
  const [description, setDescription] = useState(member?.description ?? "");
  const [agentType, setAgentType] = useState<Member["agentType"]>(matchedPreset?.agentType ?? member?.agentType ?? "chat");
  const [accessType, setAccessType] = useState<Member["accessType"]>(matchedPreset?.accessType ?? member?.accessType ?? "vendor");
  const [endpoint, setEndpoint] = useState(member?.endpoint || matchedPreset?.endpoint || "");
  /* 模型不手填：填好 baseURL + Key 后点「拉取模型」从官网 GET /models 拉列表下拉选。
   * suggestedModel = 预设默认/当前已配置模型，拉取成功后若在列表里自动选中；
   * 拉取失败时它作为兜底选项保留（本地 Ollama 服务端够不到也能保存）。 */
  const [model, setModel] = useState(member?.model || "");
  const [suggestedModel, setSuggestedModel] = useState(matchedPreset?.model || member?.model || "");
  const [fetchedModels, setFetchedModels] = useState<string[] | null>(null);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [fetchAttempted, setFetchAttempted] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [clearApiKey, setClearApiKey] = useState(false);
  /* Key 来源：pool = 用 Key 池里该服务商的 Key（建 bot 自动带出，不用逐个填）；
   * own = 这个 bot 单独填。已用池的 bot 打开即 pool；选了厂商预设默认 pool，
   * 池里还没填时可在弹窗里填一次、保存时存入池。 */
  const queryClient = useQueryClient();
  const poolQuery = useQuery({
    queryKey: ["key-pool"], queryFn: () => api.getKeyPool({}), staleTime: 10000,
  });
  const [keySource, setKeySource] = useState<"pool" | "own">(
    member?.keyProvider || (!member?.hasApiKey && matchedPreset?.accessType === "vendor"
      && providerByIdClient(matchedPreset.id)) ? "pool" : "own");
  const [poolKeyInput, setPoolKeyInput] = useState("");
  const [command, setCommand] = useState(member?.command || matchedPreset?.command || "");
  const [workdir, setWorkdir] = useState(member?.workdir ?? "");
  const [machine, setMachine] = useState<Member["machine"]>(member?.machine ?? "");
  const [accessNote, setAccessNote] = useState(member?.accessNote ?? "");
  const [personaPreset, setPersonaPreset] = useState(member?.personaPreset ?? "");
  const [speakingStyle, setSpeakingStyle] = useState(member?.speakingStyle ?? "");
  const [personaCustom, setPersonaCustom] = useState(member?.personaCustom ?? "");
  const [workDuties, setWorkDuties] = useState(member?.workDuties ?? "");
  const [workStyle, setWorkStyle] = useState(member?.workStyle ?? "");
  const [workCustom, setWorkCustom] = useState(member?.workCustom ?? "");
  const [presetId, setPresetId] = useState<string | null>(matchedPreset?.id ?? null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [avatarEmoji, setAvatarEmoji] = useState(
    member?.avatarEmoji.startsWith("brand:") ? member.avatarEmoji
    : matchedPreset && (!member?.avatarEmoji || OLD_GLYPHS.has(member.avatarEmoji)) ? `brand:${matchedPreset.id}`
    : member?.avatarEmoji || "");
  const [avatarColor, setAvatarColor] = useState(member?.avatarColor || matchedPreset?.color || "");
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [avatarBase64, setAvatarBase64] = useState("");
  const [clearAvatarImage, setClearAvatarImage] = useState(false);
  const [showPersonas, setShowPersonas] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const poolProvider = agentType === "chat" && accessType === "vendor"
    ? providerForEndpoint(endpoint) : undefined;
  const poolItem = poolProvider
    ? poolQuery.data?.items.find((x) => x.providerId === poolProvider.id) : undefined;
  const poolHasKey = !!poolItem?.hasKey && poolItem.usable;
  const usingPool = keySource === "pool" && !!poolProvider;
  const hasKeyEffective = accessType === "local" || (usingPool
    ? poolHasKey || !!poolKeyInput.trim()
    : !!apiKey.trim() || (!!member?.hasApiKey && !member.keyProvider && !clearApiKey));

  const pickAvatarImage = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("请选择图片文件作头像"); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      /* 任意比例原图居中裁成 256×256 正方形再存（大头像显示的 2 倍余量），
       * 显示端再 object-cover 兜底，切换 bot 布局不跳 */
      const size = 256;
      const canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const ctx2d = canvas.getContext("2d");
      if (!ctx2d) { setError("图片处理失败，换一张试试"); return; }
      ctx2d.fillStyle = "#ffffff";
      ctx2d.fillRect(0, 0, size, size);
      const scale = Math.max(size / img.width, size / img.height);
      const w = img.width * scale, h = img.height * scale;
      ctx2d.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
      setAvatarPreview(dataUrl);
      setAvatarBase64(dataUrl.split(",")[1] ?? "");
      setClearAvatarImage(false);
      URL.revokeObjectURL(url);
    };
    img.onerror = () => { setError("图片读取失败，换一张试试"); URL.revokeObjectURL(url); };
    img.src = url;
  };
  const presetClickedRef = useRef(false);
  const applyPreset = (preset: Preset) => {
    setPresetId(preset.id);
    setTestResult(null);
    setName(preset.name);
    setAgentType(preset.agentType);
    setShowPersonas(false);
    // 预设默认头像是官方品牌图标，虚拟形象由用户在右侧按钮里自己选
    setAvatarEmoji(`brand:${preset.id}`);
    setAvatarColor(preset.color);
    setAvatarPreview(null);
    setAvatarBase64("");
    setClearAvatarImage(true);
    if (!description.trim()) setDescription(preset.hint);
    presetClickedRef.current = true;
    if (preset.agentType === "chat") {
      setAccessType(preset.accessType ?? "vendor");
      setEndpoint(preset.endpoint ?? "");
      // 厂商预设默认用 Key 池（聚合服务一把 Key 建多个 bot）；本地/自定义单独填
      setKeySource(preset.accessType === "vendor" && providerByIdClient(preset.id) ? "pool" : "own");
      setPoolKeyInput("");
      setApiKey("");
      setClearApiKey(false);
      // 模型等填好 Key 拉取后下拉选，预设默认只作拉取后的自动选中建议
      setSuggestedModel(preset.model ?? "");
      setModel("");
      setFetchedModels(null);
      setModelsError("");
      setFetchAttempted(false);
    } else {
      setCommand(preset.command ?? "");
    }
  };
  /* manual=false 是打开弹窗时的自动拉取：失败不红字吓人（尤其本地 Ollama
   * 服务端够不到），等用户自己点「拉取模型」/「测试连接」才显示原因+指引。 */
  const fetchModels = async (manual = true) => {
    if (fetchingModels) return;
    if (!endpoint.trim()) { if (manual) setModelsError("先填 baseURL，再拉取模型"); return; }
    if (accessType !== "local" && !hasKeyEffective) {
      if (manual) setModelsError(usingPool
        ? `先填 ${poolProvider?.name ?? ""} 的 Key（保存后存入 Key 池），再拉取模型`
        : "先填 API Key，再拉取模型");
      return;
    }
    setFetchingModels(true);
    setModelsError("");
    if (manual) setFetchAttempted(true);
    const applyModels = (models: string[]) => {
      setFetchedModels(models);
      // 自动选中：当前已选 > 预设默认/已配置 > 列表只有一个时选它；否则等用户下拉选
      if (model && models.includes(model)) { /* 保持当前 */ }
      else if (suggestedModel && models.includes(suggestedModel)) setModel(suggestedModel);
      else if (models.length === 1) setModel(models[0] ?? "");
      else setModel("");
    };
    try {
      // 本地 Ollama 无需 Key，服务端够不到本机：浏览器直连拉模型
      if (accessType === "local" && isLocalLoopback(endpoint)) {
        try {
          applyModels(await browserFetchModels(endpoint.trim()));
          setFetchAttempted(true);
        } catch {
          setFetchedModels(null);
          if (manual) { setFetchAttempted(true); setModelsError(LOCAL_GUIDANCE); }
        }
        return;
      }
      const r = await api.listModels({
        memberId: member?.id ?? null,
        endpoint: endpoint.trim(),
        apiKey: accessType === "local" ? ""
          : usingPool ? poolKeyInput.trim()
          : clearApiKey ? "" : apiKey.trim(),
        keyProvider: usingPool && poolProvider ? poolProvider.id : "",
        accessType,
      });
      if (r.ok) {
        applyModels(r.models);
      } else {
        setFetchedModels(null);
        if (manual) setModelsError(r.message);
      }
    } catch (e) {
      setFetchedModels(null);
      if (manual) setModelsError(localizeError(e));
    } finally {
      setFetchingModels(false);
    }
  };
  /* 已配置 bot 打开编辑时自动拉一次并选中当前模型（有已存 Key 或本地 Ollama 才拉，
   * 没 Key 时不自动报错，等用户填好 Key 点拉取） */
  const autoFetchedRef = useRef(false);
  useEffect(() => {
    if (autoFetchedRef.current) return;
    autoFetchedRef.current = true;
    if (member && agentType === "chat" && endpoint.trim()
      && (member.hasApiKey || accessType === "local")) {
      void fetchModels(false);
    }
    // 只在弹窗打开时跑一次
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* 点了厂商预设且池里已有 Key：自动拉模型列表，选模型即可，不用再填 Key */
  const presetFetchRef = useRef("");
  useEffect(() => {
    if (!presetClickedRef.current || !presetId) return;
    const key = `${presetId}|${endpoint}`;
    if (presetFetchRef.current === key) return;
    if (usingPool && poolHasKey && endpoint.trim()) {
      presetFetchRef.current = key;
      void fetchModels(false);
    }
    // fetchModels 闭包取当前状态即可，不进依赖防重复拉取
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetId, endpoint, usingPool, poolHasKey]);
  const testBtnRef = useRef<HTMLButtonElement>(null);
  const runTest = async () => {
    if (testing) return;
    // 焦点留在测试按钮上：按钮用 aria-disabled 而非 disabled（disabled 会把焦点甩走），
    // 结果就地显示在按钮下方，不触发表单校验、不跳到名称框。
    testBtnRef.current?.focus();
    setTesting(true); setTestResult(null);
    try {
      // 本地 Ollama 无需 Key：浏览器直连本机测试，服务端不通不算失败
      if (accessType === "local" && isLocalLoopback(endpoint)) {
        if (!model.trim()) {
          setTestResult({ ok: false, message: "先点「拉取模型」，从下拉里选一个模型再测试", latencyMs: null });
          return;
        }
        const started = Date.now();
        try {
          const reply = await browserChat(endpoint.trim(), model.trim(),
            [{ role: "user", content: "只回复两个字：收到" }]);
          setTestResult({
            ok: true,
            message: `通了（浏览器直连本机 Ollama），模型「${model.trim()}」回复：${reply.text.slice(0, 60)}`,
            latencyMs: Date.now() - started,
          });
        } catch {
          setTestResult({ ok: false, message: LOCAL_GUIDANCE, latencyMs: Date.now() - started });
        }
        return;
      }
      const r = await onTest({
        memberId: member?.id ?? null,
        endpoint: endpoint.trim(), model: model.trim(),
        apiKey: accessType === "local" ? ""
          : usingPool ? poolKeyInput.trim()
          : clearApiKey ? "" : apiKey.trim(),
        keyProvider: usingPool && poolProvider ? poolProvider.id : "",
        accessType,
      });
      setTestResult(r);
    } catch (e) {
      setTestResult({ ok: false, message: localizeError(e), latencyMs: null });
    } finally {
      setTesting(false);
      testBtnRef.current?.focus();
    }
  };
  const doSave = async () => {
    if (saving) return;
    if (!name.trim()) { setError("名称不能为空"); return; }
    // baseURL 和 Key 都填了就差选模型：拦下提示先拉取选择；没填 Key 时允许先存为待接入
    if (agentType === "chat" && endpoint.trim() && !model && hasKeyEffective) {
      setError("先点「拉取模型」，从下拉里选一个模型再保存");
      return;
    }
    setError("");
    try {
      // 池里还没填、弹窗里填了：先存入 Key 池（加密存服务端），bot 再引用它
      const inlinePoolKey = poolKeyInput.trim();
      if (usingPool && poolProvider && inlinePoolKey.length > 0) {
        const r = await api.saveProviderKey({
          providerId: poolProvider.id, apiKey: inlinePoolKey,
        });
        if (!r.ok) throw new Error(r.error || "Key 存入池失败");
        setPoolKeyInput("");
        void queryClient.invalidateQueries({ queryKey: ["key-pool"] });
      }
      await onSave({
        id: member?.id ?? null, name: name.trim(), role: role.trim(), description: description.trim(),
        agentType, accessType: agentType === "chat" ? accessType : "manual",
        connectionStatus: member?.connectionStatus ?? "pending",
        endpoint: endpoint.trim(), model: model.trim(),
        apiKey: accessType === "local" || usingPool ? "" : apiKey.trim(),
        clearApiKey: usingPool ? false : clearApiKey,
        keyProvider: usingPool && poolProvider ? poolProvider.id : "",
        command: command.trim(), workdir: workdir.trim(), machine, accessNote: accessNote.trim(),
        personaPreset, speakingStyle, personaCustom: personaCustom.trim(),
        workDuties: workDuties.trim(), workStyle, workCustom: workCustom.trim(),
        usagePercent: member?.usagePercent ?? null,
        avatarEmoji, avatarColor,
        avatarImageBase64: avatarBase64, avatarImageMime: "image/jpeg",
        clearAvatarImage,
      });
    } catch (e) {
      setError(`保存失败：${localizeError(e)}`);
    }
  };
  // 点空白/Esc：删除确认中先返回编辑态不删；其余默认保存完成（新建还没填名称就直接返回）
  const dismiss = () => {
    if (confirmDelete) { setConfirmDelete(false); return; }
    if (!member && !name.trim()) { onClose(); return; }
    void doSave();
  };
  const previewMember = member ? {
    ...member, name: name || member.name, agentType, avatarEmoji, avatarColor,
    avatarUrl: clearAvatarImage ? null : avatarPreview ?? member.avatarUrl,
  } : null;
  /* 虚拟形象选择器当前选中项：只认明确选过的 persona:<id>，
   * 品牌默认头像不预选任何形象；点选后存 persona:<id> 并清掉上传图 */
  const customImageActive = !!avatarPreview || (!!member?.avatarUrl && !clearAvatarImage);
  const selectedPersonaId = agentType !== "chat" || customImageActive ? null
    : avatarEmoji.startsWith("persona:") ? avatarEmoji.slice(8)
    : null;
  const pickPersona = (id: string) => {
    setAvatarEmoji(`persona:${id}`);
    setAvatarPreview(null);
    setAvatarBase64("");
    setClearAvatarImage(true);
  };

  return (
    <Modal wide autoFocusField={false} title={member ? `编辑 · ${member.name}` : "添加 bot"} onClose={onClose} onDismiss={dismiss}>
      {/* 左预设 / 右接入设置；手机上下堆叠，预设列表限高自滚 */}
      <div className="grid items-start gap-5 md:grid-cols-[300px_minmax(0,1fr)]">
      <div className="min-w-0">
      <span className={labelCls}>预设</span>
      <div className="slim-scroll max-h-[200px] overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--field-bg)] p-1.5 md:max-h-[calc(92dvh/var(--ui-scale,1)-170px)]" role="listbox" aria-label="AI 预设库">
        <p className="px-2 pt-1 pb-1 text-[11px] font-medium text-[var(--faint)]">聊天 AI</p>
        {CHAT_PRESETS.map((preset) => (
          <Fragment key={preset.id}>
          {preset.id === "openrouter" && (
            <p key="agg-head" className="px-2 pt-2.5 pb-1 text-[11px] font-medium text-[var(--faint)]">聚合服务 · 一把 Key</p>
          )}
          {preset.id === "ollama" && (
            <p key="local-head" className="px-2 pt-2.5 pb-1 text-[11px] font-medium text-[var(--faint)]">本地 / 自定义</p>
          )}
          <button key={preset.id} type="button" role="option" aria-selected={presetId === preset.id}
            aria-label={`选择预设 ${preset.name}`} onClick={() => applyPreset(preset)}
            className={`focus-ring-inset no-hover-tint flex min-h-0 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${presetId === preset.id ? "bg-[var(--hover)]" : "hover:bg-[var(--hover)]"}`}>
            <PresetAvatar preset={preset} size={28} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] leading-tight font-medium text-[var(--text)]">{preset.name}</span>
              {preset.endpoint && <span className="block truncate text-[11px] leading-tight text-[var(--faint)]">{preset.endpoint}</span>}
            </span>
          </button>
          </Fragment>
        ))}
        <p className="px-2 pt-2.5 pb-1 text-[11px] font-medium text-[var(--faint)]">工作 agent</p>
        {WORK_PRESET_LIST.map((preset) => (
          <button key={preset.id} type="button" role="option" aria-selected={presetId === preset.id}
            aria-label={`选择预设 ${preset.name}`} onClick={() => applyPreset(preset)}
            className={`focus-ring-inset no-hover-tint flex min-h-0 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${presetId === preset.id ? "bg-[var(--hover)]" : "hover:bg-[var(--hover)]"}`}>
            <PresetAvatar preset={preset} size={28} />
            <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--text)]">{preset.name}</span>
            {preset.command && <span className="shrink-0 text-[11px] text-[var(--faint)]">{preset.command}</span>}
          </button>
        ))}
      </div>
      </div>

      <div className="min-w-0">
      <span className={labelCls}>类型</span>
      <div className="seg-track grid grid-cols-3 gap-1 rounded-lg bg-[var(--field-bg)] p-1" role="group" aria-label="成员类型"
        style={{ "--seg-count": 3, "--seg-index": agentType === "chat" ? 0 : agentType === "work" ? 1 : 2 } as CSSProperties}>
        <span className="seg-thumb rounded-md bg-[var(--seg-thumb)] shadow-sm" aria-hidden="true" />
        {([
          { key: "chat" as const, label: "聊天 AI" },
          { key: "work" as const, label: "工作 agent" },
          { key: "manual" as const, label: "手动" },
        ]).map(({ key, label }) => (
          <button key={key} type="button" aria-pressed={agentType === key}
            onClick={() => {
              setAgentType(key);
              if (key !== "chat") {
                setShowPersonas(false);
                // 虚拟形象只给聊天 bot：切走时换回对应品牌图标（没对应预设的清掉）
                if (avatarEmoji.startsWith("persona:")) {
                  const presetIdForPersona = Object.entries(PRESET_PERSONA)
                    .find(([, personaId]) => personaId === avatarEmoji.slice(8))?.[0];
                  setAvatarEmoji(presetIdForPersona ? `brand:${presetIdForPersona}` : "");
                }
              }
            }}
            className={`relative z-10 min-h-0 rounded-md py-1.5 text-[13px] font-medium ${agentType === key ? "text-[var(--text)]" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>{label}</button>
        ))}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="member-name">名称</label>
          <input id="member-name" {...FIELDS.saveMember.name} value={name} onChange={(e) => setName(e.target.value)} placeholder="如：DeepSeek" className={inputCls} />
        </div>
        <div>
          <label className={labelCls} htmlFor="member-role">角色</label>
          <input id="member-role" {...FIELDS.saveMember.role} value={role} onChange={(e) => setRole(e.target.value)} placeholder="如：顾问" className={inputCls} />
        </div>
      </div>
      <label className={`${labelCls} mt-3`} htmlFor="member-desc">说明</label>
      <input id="member-desc" {...FIELDS.saveMember.description} value={description} onChange={(e) => setDescription(e.target.value)}
        placeholder="如：写代码 · 查问题" className={inputCls} />

      {agentType === "chat" && (
        <div className="anim-fade">
          <span className={`${labelCls} mt-4`}>性格角色设定</span>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <span className={labelCls}>性格</span>
              <SimpleSelect ariaLabel="性格预设" value={personaPreset}
                options={PERSONA_PRESET_OPTIONS} onChange={setPersonaPreset} />
            </div>
            <div>
              <span className={labelCls}>说话风格</span>
              <SimpleSelect ariaLabel="说话风格" value={speakingStyle}
                options={SPEAKING_STYLE_OPTIONS} onChange={setSpeakingStyle} />
            </div>
          </div>
          <label className={`${labelCls} mt-3`} htmlFor="member-persona-custom">自定义性格补充</label>
          <input id="member-persona-custom" {...FIELDS.saveMember.personaCustom} value={personaCustom}
            onChange={(e) => setPersonaCustom(e.target.value)}
            placeholder="如：自称小助手，爱用短句，偶尔带个 emoji" className={inputCls} />
        </div>
      )}
      {agentType === "work" && (
        <div className="anim-fade">
          <span className={`${labelCls} mt-4`}>工作设定</span>
          <label className={labelCls} htmlFor="member-work-duties">工作职责</label>
          <input id="member-work-duties" {...FIELDS.saveMember.workDuties} value={workDuties}
            onChange={(e) => setWorkDuties(e.target.value)}
            placeholder="如：负责写代码与修 bug，先看仓库结构再动手" className={inputCls} />
          <div className="mt-3">
            <span className={labelCls}>工作风格</span>
            <SimpleSelect ariaLabel="工作风格" value={workStyle}
              options={WORK_STYLE_OPTIONS} onChange={setWorkStyle} />
          </div>
          <label className={`${labelCls} mt-3`} htmlFor="member-work-custom">自定义工作补充</label>
          <input id="member-work-custom" {...FIELDS.saveMember.workCustom} value={workCustom}
            onChange={(e) => setWorkCustom(e.target.value)}
            placeholder="如：提交前跑一遍测试，汇报只说结论和风险" className={inputCls} />
        </div>
      )}

      <span className={`${labelCls} mt-4`}>头像</span>
      <div className="flex items-center gap-3">
        {previewMember
          ? <Avatar member={previewMember} size={56} />
          : (
            <span className="relative inline-flex h-14 w-14 flex-none items-center justify-center overflow-hidden rounded-[16px] leading-none font-bold whitespace-nowrap text-white select-none"
              style={{
                background: (avatarEmoji.startsWith("brand:") || selectedPersonaId) && !avatarPreview ? "transparent" : avatarColor || AVATAR_COLORS[0],
                fontSize: avatarEmoji.length > 1 ? 20 : 28,
              }} aria-hidden="true">
              {avatarPreview
                ? <img src={avatarPreview} alt="" width={56} height={56} draggable={false}
                    className="absolute inset-0 block h-full w-full object-cover object-center" />
                : selectedPersonaId
                  ? <PersonaMark id={selectedPersonaId} size={56} />
                  : avatarEmoji.startsWith("brand:")
                    ? <BrandMark id={avatarEmoji.slice(6)} size={56} />
                    : avatarEmoji && !avatarEmoji.startsWith("persona:")
                      ? avatarEmoji
                      : (name || "?").slice(0, 1)}
            </span>
          )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap gap-1.5">
            <label className="pressable flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1.5 text-[12px] text-[var(--text)] hover:bg-[var(--hover)]">
              <ImagePlus size={13} />上传图片
              <input type="file" accept="image/*" aria-label="上传头像图片" className="hidden"
                onChange={(e) => pickAvatarImage(e.target.files?.[0])} />
            </label>
            {agentType === "chat" && (
              <button type="button" aria-expanded={showPersonas}
                aria-label={selectedPersonaId
                  ? `AI 虚拟形象头像，当前 ${PERSONA_BY_ID[selectedPersonaId]?.name ?? ""}，点开更换`
                  : "AI 虚拟形象头像，点开选择"}
                title="从 15 张 AI 虚拟形象里选一张作头像（仅聊天 bot）"
                onClick={() => setShowPersonas((v) => !v)}
                className={`pressable flex items-center gap-1 rounded-full border px-3 py-1.5 text-[12px] font-medium text-[var(--text)] hover:bg-[var(--hover)] ${showPersonas ? "border-[var(--border-strong)] bg-[var(--hover)]" : "border-[var(--border)]"}`}>
                AI 虚拟形象{selectedPersonaId ? ` · ${PERSONA_BY_ID[selectedPersonaId]?.name ?? ""}` : "（选头像）"}
                <ChevronDown size={13} aria-hidden="true" className={`transition-transform duration-200 ${showPersonas ? "rotate-180" : ""}`} />
              </button>
            )}
            {(avatarPreview || member?.avatarUrl) && !clearAvatarImage && (
              <button type="button" onClick={() => { setAvatarPreview(null); setAvatarBase64(""); setClearAvatarImage(true); }}
                className="pressable rounded-full border border-[var(--border)] px-3 py-1.5 text-[12px] text-[var(--dim)] hover:bg-[var(--hover)]">清除图片</button>
            )}
          </div>
        </div>
      </div>
      {agentType === "chat" && showPersonas && (
        <>
        <p className="anim-fade mt-3 text-[12px] font-medium text-[var(--dim)]">AI 虚拟形象头像 · 点一张设为头像</p>
        <div className="anim-fade mt-1.5 grid grid-cols-5 gap-1.5" role="group" aria-label="选择 AI 虚拟形象头像">
          {PERSONA_AVATARS.map((persona) => {
            const selected = selectedPersonaId === persona.id;
            return (
              <button key={persona.id} type="button" aria-pressed={selected}
                aria-label={`选择虚拟形象 ${persona.name}`} onClick={() => pickPersona(persona.id)}
                className={`focus-ring-inset no-hover-tint relative flex min-h-0 flex-col items-center gap-1 rounded-xl border p-1.5 ${selected ? "border-[var(--text)] bg-[var(--hover)]" : "border-transparent hover:bg-[var(--hover)]"}`}>
                <img src={persona.src} alt="" draggable={false} loading="lazy" decoding="async"
                  className="block aspect-square w-full rounded-lg bg-white object-cover object-center" />
                <span className={`w-full truncate text-center text-[10px] leading-tight tracking-tight md:text-[11px] ${selected ? "font-semibold text-[var(--text)]" : "text-[var(--dim)]"}`}>
                  {persona.name}
                </span>
                {selected && (
                  <span className="absolute top-2 right-2 flex rounded-full bg-[var(--btn-bg)] p-0.5 text-[var(--btn-text)]" aria-hidden="true">
                    <Check size={11} strokeWidth={3} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        </>
      )}

      {agentType === "chat" && (
        <div className="anim-fade">
          <span className={`${labelCls} mt-3`}>接入方式</span>
          <SimpleSelect ariaLabel="接入方式" value={accessType}
            options={[
              { value: "vendor", label: "厂商 API" },
              { value: "local", label: "本地 Ollama" },
              { value: "manual", label: "手动无接口" },
            ]}
            onChange={(v) => {
              setAccessType(v);
              setFetchedModels(null); setModelsError(""); setFetchAttempted(false);
              if (v === "local" && !endpoint) { setEndpoint("http://localhost:11434/v1"); setSuggestedModel("qwen3:8b"); }
            }} />
          <label className={`${labelCls} mt-3`} htmlFor="member-endpoint">baseURL</label>
          <input id="member-endpoint" {...FIELDS.saveMember.endpoint} value={endpoint}
            onChange={(e) => {
              setEndpoint(e.target.value); setTestResult(null);
              // 地址变了，之前拉的模型列表作废，重新拉取再选；原模型留作自动选中建议
              if (model) setSuggestedModel(model);
              setFetchedModels(null); setModelsError(""); setFetchAttempted(false); setModel("");
            }}
            placeholder={accessType === "local" ? "http://localhost:11434/v1" : "https://api.deepseek.com/v1"}
            className={inputCls} />
          {accessType === "local" ? (
            <p className="mt-2 text-[12px] leading-relaxed text-[var(--dim)]">
              本地 Ollama 无需 Key；localhost 时拉取模型、测试和聊天都由浏览器直连你电脑。
            </p>
          ) : (
            <>
              <div className="mt-3 flex items-center justify-between gap-2">
                <label className={labelCls} htmlFor={usingPool ? "member-poolkey" : "member-apikey"}>API Key</label>
                {poolProvider && (
                  <div className="flex rounded-lg bg-[var(--field-bg)] p-0.5" role="group" aria-label="API Key 来源">
                    {([
                      { key: "pool" as const, label: "Key 池" },
                      { key: "own" as const, label: "单独填写" },
                    ]).map(({ key, label }) => (
                      <button key={key} type="button" aria-pressed={keySource === key}
                        aria-label={`API Key 来源：${label}`}
                        onClick={() => {
                          setKeySource(key); setTestResult(null);
                          setFetchedModels(null); setModelsError(""); setFetchAttempted(false);
                          if (model) setSuggestedModel(model);
                          setModel("");
                        }}
                        className={`min-h-0 rounded-md px-2.5 py-1 text-[12px] font-medium ${keySource === key ? "bg-[var(--seg-thumb)] text-[var(--text)] shadow-sm" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {usingPool && poolProvider ? (
                <div>
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-2.5 py-2">
                    <BrandMark id={poolProvider.id} size={24} />
                    <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--text)]">{poolProvider.name}</span>
                    <span className={`shrink-0 text-[12px] ${poolHasKey ? "text-[var(--green)]" : "text-[var(--amber)]"}`}>
                      {poolQuery.isLoading ? "读取中…" : poolHasKey ? "Key 池已填" : poolItem?.hasKey ? "需重填" : "Key 池未填"}
                    </span>
                  </div>
                  {!poolHasKey && (
                    <input id="member-poolkey" {...FIELDS.saveProviderKey.apiKey} type="password" autoComplete="off"
                      value={poolKeyInput} aria-label={`${poolProvider.name} API Key（存入 Key 池）`}
                      onChange={(e) => {
                        setPoolKeyInput(e.target.value); setTestResult(null);
                        setFetchedModels(null); setModelsError("");
                      }}
                      placeholder={`填入 ${poolProvider.name} Key，保存后存入 Key 池`}
                      className={`${inputCls} mt-2`} />
                  )}
                </div>
              ) : (
                <input id="member-apikey" {...FIELDS.saveMember.apiKey} type="password" autoComplete="off" value={apiKey}
                  onChange={(e) => {
                    setApiKey(e.target.value); setTestResult(null);
                    setFetchedModels(null); setModelsError("");
                  }}
                  placeholder={member?.hasApiKey && !member.keyProvider ? "已保存，留空不修改" : "sk-…"}
                  className={inputCls} />
              )}
            </>
          )}
          <span className={`${labelCls} mt-3`}>模型</span>
          <div className="flex items-stretch gap-2">
            <div className="min-w-0 flex-1">
              <SimpleSelect ariaLabel="模型" value={model}
                placeholder={fetchingModels ? "正在拉取模型…" : fetchedModels ? "选择模型" : "先点「拉取模型」"}
                options={(() => {
                  const list = fetchedModels
                    ?? (fetchAttempted && (model || suggestedModel) ? [model || suggestedModel] : []);
                  const withCurrent = model && !list.includes(model) ? [model, ...list] : list;
                  return withCurrent.length > 0
                    ? withCurrent.map((m) => ({ value: m, label: m }))
                    : [{ value: "", label: "先点「拉取模型」" }];
                })()}
                onChange={(v) => { if (v) { setModel(v); setTestResult(null); } }} />
            </div>
            <button type="button" aria-label="拉取模型列表" aria-disabled={fetchingModels}
              onClick={() => void fetchModels()}
              className={`pressable-soft flex shrink-0 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] px-3.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)] ${fetchingModels ? "opacity-50" : ""}`}>
              {fetchingModels
                ? <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                : <RefreshCw size={14} aria-hidden="true" />}
              {fetchingModels ? "拉取中…" : "拉取模型"}
            </button>
          </div>
          {modelsError && (
            <p role="status" className="anim-toast mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed text-[var(--red)]">
              <XCircle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              <span>{modelsError}</span>
            </p>
          )}
          {accessType !== "local" && !usingPool && member?.hasApiKey && !member.keyProvider && (
            <label className="mt-2 flex items-center gap-2 text-[12px] text-[var(--dim)]">
              <input type="checkbox" checked={clearApiKey} onChange={(e) => setClearApiKey(e.target.checked)} className="accent-[var(--btn-bg)]" />
              清除已保存的 API Key
            </label>
          )}
          <button type="button" ref={testBtnRef} aria-disabled={testing} onClick={runTest}
            className={`pressable-soft mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--panel-2)] py-2.5 text-[13px] font-medium text-[var(--text)] hover:bg-[var(--surface-alt)] ${testing ? "opacity-50" : ""}`}>
            {testing ? <Loader2 size={15} className="animate-spin" /> : <PlugZap size={15} />}
            {testing ? "正在测试连接…" : "测试连接"}
          </button>
          {testResult && (
            <p role="status" className={`anim-toast mt-2 flex items-start gap-1.5 text-[12px] leading-relaxed ${testResult.ok ? "text-[var(--green)]" : "text-[var(--red)]"}`}>
              {testResult.ok ? <CheckCircle2 size={14} className="mt-0.5 shrink-0" /> : <XCircle size={14} className="mt-0.5 shrink-0" />}
              <span>{testResult.message}{testResult.latencyMs !== null ? `（${(testResult.latencyMs / 1000).toFixed(1)}s）` : ""}</span>
            </p>
          )}
        </div>
      )}

      {agentType === "work" && (
        <div className="anim-fade">
          <label className={`${labelCls} mt-3`} htmlFor="member-command">启动命令</label>
          <input id="member-command" {...FIELDS.saveMember.command} value={command} onChange={(e) => setCommand(e.target.value)}
            placeholder="如：claude / codex / gemini" className={inputCls} />
          <label className={`${labelCls} mt-3`} htmlFor="member-workdir">工作目录</label>
          <input id="member-workdir" {...FIELDS.saveMember.workdir} value={workdir} onChange={(e) => setWorkdir(e.target.value)}
            placeholder="如：F:\\LocalPilot" className={inputCls} />
          <span className={`${labelCls} mt-3`}>机器</span>
          <SimpleSelect ariaLabel="机器" value={machine}
            options={[
              { value: "", label: "未定" },
              { value: "local", label: "本机" },
              { value: "server", label: "服务器" },
            ]}
            onChange={setMachine} />
          <label className={`${labelCls} mt-3`} htmlFor="member-note">备注</label>
          <textarea id="member-note" {...FIELDS.saveMember.accessNote} rows={2} value={accessNote}
            onChange={(e) => setAccessNote(e.target.value)}
            placeholder="如：本机终端运行"
            className={`${inputCls} resize-none`} />
        </div>
      )}

      {error && <p role="status" className="anim-toast mt-2 text-[12px] text-[var(--red)]">{error}</p>}
      <button type="button" aria-disabled={saving} onClick={() => void doSave()}
        className={`${saveBtnCls} ${saving ? "opacity-50" : ""}`}>{saving ? "保存中…" : "保存"}</button>
      {onDelete && (confirmDelete ? (
        <button type="button" onClick={async () => {
            try { await onDelete(); } catch (e) { setError(`删除失败：${localizeError(e)}`); setConfirmDelete(false); }
          }} className={confirmDeleteBtnCls}>确认删除</button>
      ) : (
        <button type="button" onClick={() => setConfirmDelete(true)}
          className={deleteBtnCls}>
          <Trash2 size={15} />删除
        </button>
      ))}
      </div>
      </div>
    </Modal>
  );
}

function RenameConvModal({ conv, saving, onClose, onSave }: {
  conv: Conversation; saving: boolean; onClose: () => void; onSave: (title: string) => void;
}) {
  const [title, setTitle] = useState(conv.title);
  const [error, setError] = useState("");
  const doSave = () => {
    if (saving) return;
    if (!title.trim()) { setError("名称不能为空"); return; }
    onSave(title.trim());
  };
  return (
    <Modal title="重命名会话" onClose={onClose} onDismiss={doSave}>
      <label className={labelCls} htmlFor="conv-title">名称</label>
      <input id="conv-title" {...FIELDS.renameConversation.title} value={title} onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); doSave(); } }}
        placeholder="如：聊聊本地模型" className={inputCls} />
      {error && <p className="mt-2 text-[12px] text-[var(--red)]">{error}</p>}
      <button type="button" disabled={saving} onClick={doSave}
        className={saveBtnCls}>保存</button>
    </Modal>
  );
}

function RoomModal({ room, members, canConfigure, saving, onClose, onSave, onDelete }: {
  room: Room | null; members: Member[]; canConfigure: boolean; saving: boolean;
  onClose: () => void;
  onSave: (name: string, memberIds: number[]) => Promise<void>;
  onDelete?: () => Promise<void>;
}) {
  const [name, setName] = useState(room?.name ?? "");
  // 新建房间默认只选已配置的 bot；未配置的不能加入（置灰不可选）
  const [memberIds, setMemberIds] = useState<number[]>(
    (room?.memberIds ?? members.filter(botConfigured).map((m) => m.id))
      .filter((id) => members.some((m) => m.id === id)));
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const toggle = (m: Member) => {
    // 未配置且不在房内：不可选，点了说明差什么；已在房内变未配置的可以移出，移出后不能再加
    if (!botConfigured(m) && !memberIds.includes(m.id)) {
      setError(canConfigure
        ? `${m.name} 还没配置好（${missingText(m)}），不能加入房间。先点左侧他的编辑配好，再加进来。`
        : `${m.name} 还没配置好，不能加入房间。等主人配好再加进来。`);
      return;
    }
    setError("");
    setMemberIds((ids) => ids.includes(m.id) ? ids.filter((x) => x !== m.id) : [...ids, m.id]);
  };
  const doSave = async () => {
    if (saving) return;
    if (!name.trim()) { setError("房间名称不能为空"); return; }
    // 兜底校验（服务端同样拒绝）：新加入的成员必须已配置
    const originalIds = new Set(room?.memberIds ?? []);
    const bad = members.filter((m) => memberIds.includes(m.id) && !originalIds.has(m.id) && !botConfigured(m));
    if (bad.length > 0) {
      setError(canConfigure
        ? `${bad.map((m) => `「${m.name}」${missingText(m)}`).join("；")}，还没配置好，不能加入房间。先配好再加进来。`
        : `${bad.map((m) => `「${m.name}」`).join("、")}还没配置好，不能加入房间。等主人配好再加进来。`);
      return;
    }
    setError("");
    try { await onSave(name.trim(), memberIds); }
    catch (e) { setError(`保存失败：${localizeError(e)}`); }
  };
  const dismiss = () => {
    if (confirmDelete) { setConfirmDelete(false); return; }
    if (!room && !name.trim()) { onClose(); return; }
    void doSave();
  };
  return (
    <Modal title={room ? `编辑房间 · ${room.name}` : "新建房间"} onClose={onClose} onDismiss={dismiss}>
      <label className={labelCls} htmlFor="room-name">房间名称</label>
      <input id="room-name" {...FIELDS.createRoom.name} value={name} onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) { e.preventDefault(); void doSave(); } }}
        placeholder="如：代码评审 / 闲聊" className={inputCls} />
      <span className={`${labelCls} mt-4`}>参与的 bot · 已选 {memberIds.length} 位</span>
      {members.length > 0 ? (
        <ul className="slim-scroll max-h-[300px] space-y-0.5 overflow-y-auto rounded-lg border border-[var(--border)] bg-[var(--field-bg)] p-1">
          {members.map((m) => {
            const checked = memberIds.includes(m.id);
            const configured = botConfigured(m);
            // 未配置且不在房内：置灰不可选；已在房内变未配置：可移出，标注未配置
            const blocked = !configured && !checked;
            return (
              <li key={m.id}>
                <button type="button" role="checkbox" aria-checked={checked} aria-disabled={blocked || undefined}
                  aria-label={blocked
                    ? canConfigure ? `${m.name} 未配置，${missingText(m)}，不能加入房间` : `${m.name} 未配置，不能加入房间`
                    : `${checked ? "移出" : "加入"} ${m.name}${configured ? "" : "（未配置）"}`}
                  title={blocked ? (canConfigure ? `${m.name} 未配置 · ${missingText(m)}` : `${m.name} 未配置`) : undefined}
                  onClick={() => toggle(m)}
                  className={`focus-ring-inset no-hover-tint flex min-h-0 w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left ${checked ? "bg-[var(--hover)]" : blocked ? "cursor-not-allowed opacity-50" : "hover:bg-[var(--hover)]/60"}`}>
                  <Avatar member={m} size={24} />
                  <span className={`min-w-0 flex-1 truncate text-[13px] ${checked && configured ? "font-medium text-[var(--text)]" : "text-[var(--dim)]"}`}>{m.name}</span>
                  {!configured && (
                    <span className="shrink-0 text-[11px] text-[var(--amber)]">{canConfigure ? `未配置 · ${missingText(m)}` : "未配置"}</span>
                  )}
                  <span aria-hidden="true" title={connLabel(m)}
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ background: m.connectionStatus === "connected" ? "#22c55e" : "#71717a" }} />
                  <span aria-hidden="true"
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${checked ? "border-[var(--btn-bg)] bg-[var(--btn-bg)] text-[var(--btn-text)]" : "border-[var(--border-strong)] text-[var(--faint)]"}`}>
                    {checked ? <Check size={12} strokeWidth={3} /> : <Plus size={12} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-lg border border-[var(--border)] bg-[var(--field-bg)] px-3 py-2.5 text-[12px] text-[var(--dim)]">还没有 bot</p>
      )}
      {members.some((m) => !botConfigured(m)) && (
        <p className="mt-2 text-[12px] text-[var(--dim)]">未配置的 bot 不能加入房间，配好后再加；已在房间里的可以移出，配好前 @ 他不会回复。</p>
      )}
      {error && <p role="status" className="anim-toast mt-2 text-[12px] text-[var(--red)]">{error}</p>}
      <button type="button" aria-disabled={saving} onClick={() => void doSave()}
        className={`${saveBtnCls} ${saving ? "opacity-50" : ""}`}>
        {saving ? "保存中…" : room ? "保存" : "创建房间"}
      </button>
      {onDelete && (confirmDelete ? (
        <button type="button" onClick={async () => {
            try { await onDelete(); } catch (e) { setError(`删除失败：${localizeError(e)}`); setConfirmDelete(false); }
          }} className={confirmDeleteBtnCls}>
          确认删除房间（含消息）
        </button>
      ) : (
        <button type="button" onClick={() => setConfirmDelete(true)}
          className={deleteBtnCls}>
          <Trash2 size={15} />删除房间
        </button>
      ))}
    </Modal>
  );
}
