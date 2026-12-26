// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// 注册登录会话：独立部署（AUTH_MODE=account）登录后服务端签发会话 token，
// 客户端存 cookie（tomo_session）+ localStorage 兜底，每次 action 自动带上
// sessionToken 由服务端校验哈希。Muse 空间内凭运行时可信身份跳过登录，
// token 为空也不影响；前端传参永远不能自称主人/管理员，身份以服务端为准。

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

const SESSION_KEY = "tomo-session-token";

export function getSessionToken(): string {
  try {
    const fromCookie = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith("tomo_session="))
      ?.slice("tomo_session=".length);
    if (fromCookie) return decodeURIComponent(fromCookie);
  } catch { /* cookie 不可用时走 localStorage */ }
  try { return localStorage.getItem(SESSION_KEY) ?? ""; } catch { return ""; }
}

export function setSessionToken(token: string) {
  try {
    if (token) localStorage.setItem(SESSION_KEY, token);
    else localStorage.removeItem(SESSION_KEY);
  } catch { /* 存不下就只靠 cookie */ }
  try {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = token
      ? `tomo_session=${encodeURIComponent(token)}; Path=/; Max-Age=${30 * 24 * 3600}; SameSite=Lax${secure}`
      : `tomo_session=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
  } catch { /* 沙箱 iframe 里 cookie 可能被拦，localStorage 兜底 */ }
}

const rawApi = createActionClient<typeof Actions>();

/** 自动注入 sessionToken 的 action 客户端，调用处不用逐个传。 */
export const api = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver) as unknown;
    if (typeof value !== "function") return value;
    return (args: Record<string, unknown> = {}) => {
      const token = getSessionToken();
      const merged = token && !args.sessionToken ? { ...args, sessionToken: token } : args;
      return (value as (a: Record<string, unknown>) => unknown).call(target, merged);
    };
  },
}) as typeof rawApi;

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
