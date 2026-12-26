// TOMO 独立部署构建：同一套源码，构建时把 Muse 专属模块换成替身。
// - @hatch/space-sdk -> standalone/sdk-shim.ts（defineAction/z/Ctx）
// - @hatch/space-sdk/client -> standalone/client-shim.ts（action 客户端/viewer）
// - @hatch/space-sdk/fields（macro）-> standalone/fields-shim.ts
// - server/src/actions.ts 的 ./schema -> standalone/schema-pg.ts（Postgres）
//   本地冒烟 TOMO_STANDALONE_DB=sqlite 时保留原 SQLite schema
// 产物：client/dist（静态）+ standalone/dist/main.js（服务端）
import { readFile, rm } from "node:fs/promises";
import { basename, join } from "node:path";
import tailwindPlugin from "bun-plugin-tailwind";

const root = join(import.meta.dir, "..");
const sqliteSmoke = process.env.TOMO_STANDALONE_DB === "sqlite";

const redirect = {
  name: "tomo-standalone-redirect",
  setup(build) {
    build.onResolve({ filter: /^@hatch\/space-sdk$/ }, () => ({
      path: join(root, "standalone/sdk-shim.ts"),
    }));
    build.onResolve({ filter: /^@hatch\/space-sdk\/client$/ }, () => ({
      path: join(root, "standalone/client-shim.ts"),
    }));
    build.onResolve({ filter: /^@hatch\/space-sdk\/fields$/ }, () => ({
      path: join(root, "standalone/fields-shim.ts"),
    }));
    if (!sqliteSmoke) {
      build.onResolve({ filter: /^\.\/schema$/ }, (args) => {
        if (args.importer.endsWith("server/src/actions.ts")) {
          return { path: join(root, "standalone/schema-pg.ts") };
        }
        return undefined;
      });
    }
    // App.tsx 的 fields 是 macro import，插件拦不到，改源码文本替换
    build.onLoad({ filter: /client\/src\/App\.tsx$/ }, async (args) => {
      const text = await readFile(args.path, "utf8");
      return {
        contents: text.replace(
          'import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };',
          'import { actionFields } from "../../standalone/fields-shim";',
        ),
        loader: "tsx",
      };
    });
  },
};

await rm(join(root, "client/dist"), { force: true, recursive: true });
const client = await Bun.build({
  entrypoints: [join(root, "client/index.html")],
  outdir: join(root, "client/dist"),
  minify: true,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  naming: {
    asset: "assets/[name]-[hash].[ext]",
    chunk: "assets/[name]-[hash].[ext]",
    entry: "[name].[ext]",
  },
  plugins: [redirect, tailwindPlugin],
});
if (!client.success) {
  for (const log of client.logs) console.error(log);
  process.exit(1);
}
// 与 Muse 构建同理：导入资产 URL 是裸 ./<file>，补 assets/ 前缀
const assetFiles = client.outputs
  .filter((o) => o.kind === "asset")
  .map((o) => basename(o.path));
for (const output of client.outputs) {
  if (!/\.(js|css|html)$/.test(output.path)) continue;
  let text = await output.text();
  let changed = false;
  for (const name of assetFiles) {
    const bare = `./${name}`;
    if (text.includes(bare)) {
      text = text.split(bare).join(`./assets/${name}`);
      changed = true;
    }
  }
  if (changed) await Bun.write(output.path, text);
}

await rm(join(root, "standalone/dist"), { force: true, recursive: true });
const server = await Bun.build({
  entrypoints: [join(root, "standalone/main.ts")],
  outdir: join(root, "standalone/dist"),
  target: "bun",
  minify: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  plugins: [redirect],
});
if (!server.success) {
  for (const log of server.logs) console.error(log);
  process.exit(1);
}
console.log(`standalone build ok (db=${sqliteSmoke ? "sqlite-smoke" : "postgres"})`);
