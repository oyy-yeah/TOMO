// 独立部署用的 @hatch/space-sdk/client 替身。
// 协议与 Muse 空间一致：POST ./actions {action, args} -> {data} / {error}。
// 没有 Muse viewer 上下文，useSpaceViewer 返回 null，界面以服务端
// getState.viewer 为准（独立部署即注册账号身份）。
import { QueryClient } from "@tanstack/react-query";

export const spaceQueryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 10_000, refetchOnWindowFocus: true },
    mutations: { retry: 0 },
  },
});

export class SpaceActionError extends Error {
  readonly status: number;
  readonly issues: readonly unknown[] = [];
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export function setFailureNoticeText(): void { /* 独立部署无外壳提示条，错误就地显示 */ }

export function createActionClient(): any {
  return new Proxy({}, {
    get(_target, name) {
      if (typeof name !== "string" || name === "then" || name === "catch" || name === "finally") {
        return undefined;
      }
      return async (args: Record<string, unknown> = {}) => {
        const endpoint = new URL("./actions", window.location.href).toString();
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "same-origin",
          body: JSON.stringify({ action: name, args: args ?? {} }),
        });
        const body = (await res.json().catch(() => null)) as
          | { data?: unknown; error?: string }
          | null;
        if (!res.ok || (body && body.error)) {
          throw new SpaceActionError(body?.error || `请求失败（${res.status}），稍后再试`, res.status);
        }
        return body?.data;
      };
    },
  });
}

export function useSpaceViewer(): null {
  return null;
}

export type ApiRequest<C extends Record<string, (args: never) => Promise<unknown>>, K extends keyof C> =
  Parameters<C[K]>[0];
export type ApiResponse<C extends Record<string, (args: never) => Promise<unknown>>, K extends keyof C> =
  Awaited<ReturnType<C[K]>>;
