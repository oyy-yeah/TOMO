// 独立部署用的 @hatch/space-sdk 服务端替身。
// Muse 空间里 actions 由运行时提供 ctx（db/blobs/viewer）；独立部署时
// standalone/main.ts 自己组装同样的 ctx，defineAction 只做登记，
// 请求/响应仍用同一套 zod schema 校验，业务代码一行不改。
import { z } from "zod";

export { z };

export type Viewer = {
  isOwner?: boolean;
  museId?: string;
  userId?: string;
  shareId?: string;
  name?: string;
  role?: string;
  onBehalfOf?: { museId?: string; name?: string; role?: string };
};

export type BlobHead = { sizeBytes: number; size: number; contentType: string };

export type Ctx = {
  // 独立部署没有 Muse 可信身份：viewer 恒为 undefined，
  // 身份只认服务端签发的会话 token（AUTH_MODE=account）。
  viewer?: Viewer;
  db: <T = unknown>() => any;
  blobs: {
    put: (key: string, bytes: Uint8Array, opts?: { contentType?: string }) => Promise<void>;
    getUrl: (key: string) => Promise<string>;
    delete: (key: string) => Promise<void>;
    head: (key: string) => Promise<BlobHead | null>;
    list: () => Promise<BlobHead[]>;
  };
  invalidateQueries: () => void;
  // Key 池加密主密钥（TOMO_KEY_ENCRYPTION_SECRET），独立部署注入；未设则服务端随机生成存 key_vault
  keyEncryptionSecret?: string;
};

export type ActionDef = {
  description?: string;
  request: z.ZodType;
  response: z.ZodType;
  handler: (ctx: Ctx, args: any) => Promise<any>;
};

export function defineAction(def: ActionDef): ActionDef {
  return def;
}

export type ActionsModule = Record<string, ActionDef>;
