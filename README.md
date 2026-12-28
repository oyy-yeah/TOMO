# TOMO

把多个 AI 放进同一个聊天界面：单聊、群聊房间、`@某个bot`、`@所有bot` 一起回复，不用在各个 AI 的网页之间来回切。

支持 DeepSeek、OpenAI（GPT）、Claude、Gemini、Kimi、通义千问、智谱 GLM、MiniMax、Grok 等厂商 API，也支持本机 Ollama。每个 bot 可以单独设性格、说话风格、头像和文件夹分类；底部能看各家剩余额度（能查到的厂商）或已用 token。

> 本仓库只有代码和教程，不含任何人的 API Key、聊天记录、余额或个人配置。你的数据只存在你自己的 TOMO 里。

## 先说清楚：它在哪里运行

TOMO 是一个 **Muse Space**（TypeScript 全栈应用：React 前端 + 服务端 actions + SQLite），靠 Muse 的 Space 运行时提供 `@hatch/space-sdk`、数据库和文件存储。

所以：

- **想直接用（推荐）**：在 Muse 里打开已有的 TOMO；或者把本仓库地址发给 Muse，让它照着仓库代码为你建一个 TOMO Space。建好后按下面「填 API Key、加 bot」操作即可，不用装任何东西。
- **想看代码 / 二次开发**：按下面克隆到本地看。普通电脑上 `bun install` 会卡在 `@hatch/space-sdk`（它不在公开 npm 上，由 Muse 运行时提供），这不是你操作错了；本地独立启动走下面「独立部署（Docker）」。

## 克隆

需要先装 [Git](https://git-scm.com/)。打开终端（Windows 用 PowerShell 或 Git Bash，Mac 用「终端」）：

```bash
git clone https://github.com/oyy-yeah/TOMO.git
cd TOMO
```

## 安装与启动（二次开发）

需要 [Bun](https://bun.sh/)：

```bash
bun install
bun run typecheck   # 类型检查
bun run build       # 构建前后端
```

再提醒一次：`@hatch/space-sdk` 由 Muse Space 运行时提供，本地没有这个环境时安装/构建会失败。真正运行请在 Muse 里建 Space（见上）。

项目结构：

```text
client/src/App.tsx      主界面（单聊 / 房间 / 设置 / 用量栏都在这里）
client/src/markdown.tsx Markdown 渲染（代码块、表格、任务列表）
client/src/theme.css    双主题（暗 / 亮）
client/src/motion.css   动效
server/src/actions.ts   服务端：聊天调用、余额查询、权限、存储
server/src/schema.ts    数据库表结构（含账号/邀请码/会话表）
drizzle/                数据库迁移
space.json              Muse Space 元信息
standalone/             独立部署运行时（Bun 服务端 + Postgres schema + SDK 替身）
Dockerfile              独立部署镜像（app + Postgres + 可选 Caddy）
docker-compose.yml      独立部署编排
Caddyfile               反向代理 + 自动 HTTPS（--profile caddy）
.env.example            环境变量模板（复制为 .env 填，勿提交）
android/                安卓原生 App（直连服务器 API，见 android/README.md）
windows/                Windows 原生桌面版 + EXE 安装包（见 windows/README.md）
app-version.properties  原生 App 版本号（安卓/Windows 共用）
.github/workflows/      APK + EXE 云端打包并发布到 Releases
```

## 小白教程：从零到聊上

### 1. 准备一个 API Key（任选一家，先一家就够）

API Key 相当于你调用 AI 的钥匙，按用量扣费，和网页版会员不是一回事。去任意一家厂商的开放平台注册、充值一点、创建 Key，复制保存好：

- DeepSeek：<https://platform.deepseek.com/>
- Kimi（月之暗面）：<https://platform.moonshot.cn/>
- 通义千问（阿里云百炼）：<https://bailian.console.aliyun.com/>
- 智谱 GLM：<https://open.bigmodel.cn/>
- OpenAI：<https://platform.openai.com/>

**Key 不要发给任何人，不要截图外发，不要提交到 GitHub。** 谁拿到 Key，谁就能花你的额度。

### 2. 加第一个 bot

1. 打开 TOMO，左栏 **Bot** 右侧点 `+`。
2. 左侧预设列表里选你刚注册的那家（比如 DeepSeek），地址（baseURL）会自动填好，不用改。
3. **API Key** 处默认选「Key 池」：第一次填 Key 时粘贴进去，保存后这把 Key 就存进 Key 池，以后建同一家的 bot 自动带出，不用再填。也可以切到「单独填写」，只给这个 bot 用。
4. 点 **拉取模型**，从下拉里选一个模型（模型列表实时从厂商官网拉；不确定就选默认的那个）。
5. 点 **测试连接**，看到回复说明通了。
6. 点 **保存**。左栏出现这个 bot，头像旁是绿点，就是配好了。

顺手可以给它设性格（温和亲切 / 犀利直接 / 毒舌吐槽……）、说话风格，头像处点「AI 虚拟形象（选头像）」换一张形象图，或上传自己的图。

Key 只保存在服务端，界面上不会回显明文；保存后 Key 框是空的、显示「已保存」，那是正常的，不用重填。

#### Key 池与聚合服务（一把 Key 用所有模型）

- **Key 池**：左栏底部 **设置 → Key 池**，按服务商统一存一份 Key（服务端加密存储、不回显）。每个服务商只填一次，之后建 bot 选该服务商就自动带出；池里换 Key，用它的 bot 全部跟着换；删掉池里的 Key，用它的 bot 会变未配置，重新填入自动恢复。注册用户各自有自己的 Key 池，互不可见；Muse 空间里 use 协作者与主人共用同一池（可增删，Key 明文仍不回显）。
- **聚合服务**：预设列表「聚合服务」里的 **OpenRouter** 和 **硅基流动**，一把 Key 就能选多家模型。把聚合 Key 填进 Key 池后，重复添加 OpenRouter / 硅基流动 bot、每次改个名字、拉取模型选不同模型，即可共用同一把 Key 建一排不同模型的 bot。余额在底部用量栏按聚合账户显示。

### 3. 单聊

点左栏任意 bot 就进它的聊天页，落地页直接打字发送即可。输入框下方可以切模型和推理强度（Off / Low / High / Max，越高想得越久、越费额度）。支持粘贴图片、加附件、Markdown 回复。

### 4. 房间（群聊）和 @所有bot

1. 左栏 **Room** 右侧点 `+`，起名，勾选要进群的 bot，保存。只有**配置好**的 bot 能进房间；灰着选不了的，是还没填 Key / 模型，先去配好。
2. 进房间后，`@某个bot` 就是点名它回复；输入 `@` 会弹出名单，选 **所有bot**（或直接打 `@所有bot`），房内已配置的 bot 会按顺序依次回复，未配置的自动跳过。
3. 谁都不 @ 时，由当前选中的 bot 回复（房间顶部成员条可以切换）。
4. 房间里可以看聊天记录（按日期跳）、全局搜索消息（左上角搜索图标，或 `Ctrl/Cmd + K`）。

小技巧：同一个问题 `@所有bot`，几家 AI 的答案摆在一起对比，挑最好的用。

### 5. 本地 Ollama（免费、离线、不用 Key）

想在本机跑开源模型：

1. 装 [Ollama](https://ollama.com/)，终端拉一个模型并启动：

   ```bash
   ollama pull qwen3:8b
   ollama serve
   ```

2. TOMO 里加 bot，预设选 **本地 Ollama**，地址保持 `http://localhost:11434/v1`，不用填 Key。
3. 点 **拉取模型** 选刚拉的模型，测试连接，保存。

注意：TOMO 的服务端不在你的电脑上，所以 `localhost` 的 Ollama 是由**你的浏览器直连本机**完成拉模型和聊天的。连不上时，按这个顺序排查：确认 Ollama 正在运行；还不行就设置环境变量 `OLLAMA_ORIGINS=*` 后重启 Ollama；再不行把 baseURL 换成内网穿透的 https 地址。本地模型只在你这台电脑的浏览器里可用；协作者触发本地 bot 时连的是他自己电脑的 Ollama，连不上你的，这是正常的。

### 6. 余额和变灰

底部一条是各 bot 的剩余额度：DeepSeek、Kimi 等能查余额的厂商显示剩余金额；查不到的厂商显示「无法查询」和本地统计的已用 token，不编造数字。点开可以看明细和去续费的链接，每 10 分钟自动刷新。

bot 头像**变灰** = 明确余额不足 / 欠费（比如智谱报「余额不足或无可用资源包」）。去厂商控制台充值后，发一条消息调用成功，灰色会自动恢复。仅仅「无法查询」但能正常聊天的 bot 不会变灰。

### 7. 其他常用功能

- **文件夹**：Bot 段标题旁新建文件夹，把 bot 拖进去分类（国外 AI / 国内 AI / 本地……）。
- **设置**：左下角齿轮——外观暗/亮、壁纸、强调色、界面缩放、默认推理、你的昵称（AI 会用这个名字称呼你）、存储统计与清理。
- **手机**：左上角按钮滑出 bot 列表，搜索在顶栏；输入框模型/推理菜单是底部弹层。
- **分享给朋友**：Muse 空间 use 协作者与主人同权、共用同一份数据——聊天、改 bot 配置与 Key、Key 池、删 bot/房间/单聊、余额、设置、邀请码与账号管理全部可用（Key 明文不回显，发言署名本人）。只想让对方看，就给 view 只读权限。

## 注册登录与邀请码（给朋友用）

TOMO 有两种用法，登录方式不一样：

- **在 Muse 空间里用**：凭 Muse 的可信身份直接进，**不用注册登录**。use 协作者与主人等同、共用同一份数据和全部功能（含邀请码/删注册账号）；view 协作者只读。
- **独立部署到自己的服务器**（`AUTH_MODE=account`）：打开先是**登录 / 注册页**。注册**必须凭邀请码**，不开放公开注册——没有邀请码的人注册不了。

### 管理员怎么发邀请码

1. 打开 TOMO，左下角 **设置 → 账号与邀请码**。
2. 填备注（比如朋友的名字），选个数，点 **生成邀请码**。
3. 邀请码形如 `TOMO-XXXX-XXXX-XXXX`，**明文只显示这一次**，马上复制发给朋友。库里只存哈希，关掉页面就找不回来，丢了就重新生成。
4. 邀请码**一次性、30 天过期**。发错了人可以在同一区域点 **撤销**。
5. 朋友注册后会出现在 **注册用户** 列表里；忘密码可以帮他 **重置密码**，不想让他用了点 **停用**（他的登录立刻失效）。

### 朋友怎么注册

1. 打开 TOMO 地址，点 **注册** 页签。
2. 填邀请码、用户名（小写字母/数字/`_ . -`）、昵称（AI 会这样称呼你）、密码（至少 8 位）。
3. 点 **注册并登录**，直接进自己的 TOMO：注册后是空工作区，没有预置 bot 和房间，自己按需加 bot、填自己的 API Key，房间需要群聊时再建；数据和别人完全隔离，看不到管理员和其他人的 bot、Key 和聊天记录。
4. 之后用用户名 + 密码登录即可，会话保持 30 天。改密码在 **设置 → 账号与邀请码**。

安全说明：密码只存 PBKDF2 哈希，邀请码和会话 token 只存 SHA-256 哈希；登录/注册有失败限流，连续输错密码会锁定 15 分钟。邀请码明文不要发到公开群、不要写进代码或提交到仓库。

## 独立部署（Docker，给朋友用）

独立部署是真能跑的：`standalone/` 是独立服务端运行时（Bun + Postgres），
同一套业务代码，构建时把 Muse 专属的 `@hatch/space-sdk` 与 SQLite schema
换成独立替身和 Postgres 版（`standalone/build.mjs`）。`AUTH_MODE=account`：
打开先登录/注册，凭邀请码注册，不开放公开注册，每人数据完全隔离。

```bash
git clone https://github.com/oyy-yeah/TOMO.git
cd TOMO
cp .env.example .env
# 编辑 .env：POSTGRES_PASSWORD 换强密码；
# TOMO_INVITE_CODE_HASHES 填首批邀请码的 SHA-256 哈希（见下）
docker compose up -d --build
curl http://127.0.0.1:3210/healthz   # {"ok":true,...} 就是起来了
```

首批邀请码：自己生成明文（形如 `TOMO-XXXX-XXXX-XXXX`），只把哈希填进 `.env`，
明文线下发给朋友，绝不进仓库：

```bash
printf %s 'TOMO-XXXX-XXXX-XXXX' | sha256sum   # 得到哈希
# .env 里：TOMO_INVITE_CODE_HASHES=<哈希>:admin:90,<哈希>:member:90
# 第一个给管理员自己注册（admin），其余给朋友（member），90 是有效天数
```

对外访问二选一：

- **已有 nginx**：app 只绑 `127.0.0.1:3210`，nginx 加一段反代即可，
  之后访问 `http://你的服务器/tomo/`：

  ```nginx
  location /tomo/ {
      proxy_pass http://127.0.0.1:3210/;
      proxy_set_header Host $host;
      proxy_set_header X-Forwarded-Proto $scheme;
      proxy_read_timeout 240s;
  }
  ```

- **有域名、自动 HTTPS**：`.env` 填 `TOMO_DOMAIN=你的域名`（DNS 先解析到服务器），
  `docker compose --profile caddy up -d --build`，Caddy 自动配证书。

朋友打开地址 → 注册页填邀请码、用户名、昵称、密码 → 进自己的 TOMO，
自己加 bot、填自己的 API Key。管理员之后在设置「账号与邀请码」里生成新码、
停用用户、重置密码，不用再碰 `.env`。

数据都在 Docker 卷里：`tomo-postgres`（账号/bot/Key/聊天）和 `tomo-blobs`
（头像/附件图）。备份就是备份这两个卷。`.env` 里是真实密码和邀请码哈希，
已被 `.gitignore` 排除，**绝不要提交到仓库**。

## 原生 App（安卓 APK / Windows EXE 下载）

安卓和 Windows 都有原生 App（不是网页套壳），直连 TOMO 服务器，
登录/注册、bot、房间、聊天与网页版同一套账号数据：

1. 打开 [Releases](https://github.com/oyy-yeah/TOMO/releases)，下载最新版：
   - 安卓：`TOMO-vX.Y.Z.apk`（安卓 8.0+，通用包），安装时允许「安装未知应用」。
   - Windows：`TOMO-Setup-vX.Y.Z.exe`（Win10/11 64 位，免装 .NET），
     SmartScreen 提示时点「更多信息 → 仍要运行」。
2. 打开登录即可；没账号凭邀请码注册，向管理员要。

说明：

- 一个版本一个 Release（APK + EXE 各一个），下最新版即可；账号、bot、
  聊天记录都在服务器上，换设备登录即同步。
- 自建 TOMO 的：登录页把服务器地址改成自己的服务器。
- 默认服务器目前是 http 明文连接，登录信息传输未加密；介意的话自建 HTTPS 服务器再在 App 里改地址。
- iOS 没有安装包（苹果不允许侧载），iPhone 用浏览器打开网页版，可「添加到主屏幕」。

维护者发版、版本管理与安卓签名配置见 [android/README.md](android/README.md)，
Windows 构建见 [windows/README.md](windows/README.md)。

## 安卓发版（维护者）

网页功能更新不用发版：安卓壳加载的是服务器网页，服务端更新后 App 打开
就是新版。只有壳本身改了（图标、WebView 设置、更新提示等）才发新 APK。
壳启动时会查服务器上的 `android-version.json`，有新版弹窗提示用户下载
覆盖安装。发版步骤：

1. 改仓库根 `app-version.properties`：`VERSION_CODE` +1（必须比上一版大），
   `VERSION_NAME` 升版（如 `0.2.1`）。提交并推 `main`。
2. 打包 APK（Android Studio 或 CI 均可）。**签名必须与上一版完全一致**，
   换签名用户就只能卸载重装；签名配置见 [android/README.md](android/README.md)。
3. 把 APK 上传到服务器网页目录，文件名固定 `TOMO.apk`，即
   `https://115.29.166.209/tomo/TOMO.apk` 能直接下载（覆盖旧文件）。
4. 改服务器上的 `android-version.json`：`versionCode` 填新版的
   `VERSION_CODE`，`versionName` 填新版本号，`notes` 写更新说明，
   `apkUrl` 保持 `https://115.29.166.209/tomo/TOMO.apk`；
   强制更新时把 `force` 设为 `true`（弹窗无「稍后」）。
   先传 APK 再改这个文件，避免用户点了下载却拿到旧包。
5. 用户下次打开 App 收到更新提示，点「立即更新」下载覆盖安装，数据不丢。

## Windows 桌面发版（维护者）

与安卓同理：网页更新不用发版，壳改了才发新 EXE。桌面壳启动时查
服务器上的 `desktop-version.json`，有新版弹窗提示下载覆盖安装。发版步骤：

1. 改仓库根 `app-version.properties`：`VERSION_NAME` 升版、
   `VERSION_CODE` +1；桌面三处版本同步改齐（`desktop/package.json`、
   `desktop/src-tauri/Cargo.toml`、`desktop/src-tauri/tauri.conf.json`）。
   提交并推 `main`。注意安卓的 `android-version.json` 不要跟着改，
   否则安卓用户会收到没有新包的提示；下次打 APK 时再改它。
2. 本地打包 EXE（见 [desktop/README.md](desktop/README.md)）。
3. 把 EXE 上传到服务器，文件名固定 `TOMO-setup.exe`，即
   `https://115.29.166.209/tomo/TOMO-setup.exe` 能直接下载（覆盖旧文件）。
4. 改服务器上的 `desktop-version.json`：`versionName` 填新版本号，
   `versionCode` 填 `VERSION_CODE`，`notes` 写更新说明，`exeUrl` 保持
   `https://115.29.166.209/tomo/TOMO-setup.exe`；强制更新把 `force`
   设为 `true`。先传 EXE 再改这个文件。
5. 用户下次打开桌面版收到更新提示，点「立即更新」下载覆盖安装。

## 常见问题

**测试连接报 401 / 鉴权失败**
Key 填错了，或者 Key 和厂商对不上（比如把 DeepSeek 的 Key 填进了 Kimi 的预设）。重新复制一遍，注意别带空格。

**报余额不足 / 402 / 欠费**
去对应厂商控制台充值。充完发一条消息，变灰会自动恢复。

**报 404 / 模型不存在**
模型名不对。别手打模型名，点「拉取模型」从官网列表里选。

**报 429 / 限流**
短时间调用太频繁，或厂商对当前档位限流。等一会儿再发；`@所有bot` 时每家都会被调用，额度消耗是叠加的。

**拉取模型失败**
先看 baseURL 和 Key 对不对；本地 Ollama 按上面第 5 步排查。拉取失败时预设默认模型仍可保存，但聊天前最好先测试连接。

**bot 灰着选不进房间**
它还没配置好（差 baseURL / 模型 / Key 之一），界面会写明差什么。配好保存后就能进。

**发了消息没回复**
思考提示会显示已等待秒数；超过约 75 秒可以「重新发送」或放弃等待（原调用可能仍在跑，重复发送可能重复扣费，留意一下）。失败消息下方也有「重新发送」。

**我的 Key 和聊天记录存在哪？安全吗？**
存在你自己 TOMO Space 的服务端数据库里：Key 池里的 Key 加密存储，Key 不回显、不进浏览器本地缓存、不进聊天导出，也不在本仓库里。独立部署可用 `TOMO_KEY_ENCRYPTION_SECRET` 环境变量保管加密主密钥（改了旧池 Key 需重填）。分享 Space 给 use 协作者时对方与你同权（能换/删 Key、看全部单聊和余额），但 Key 明文永不回显；不想给全权就只给 view 只读。不要把 Key 写进代码或提交到任何仓库——本仓库的 `.gitignore` 已排除数据库、聊天导出和 `.env` 等数据文件。

**朋友没有邀请码能注册吗**
不能。独立部署不开放公开注册，管理员在设置「账号与邀请码」里生成邀请码发给朋友，朋友凭码注册。邀请码一次性、30 天过期。

**邀请码丢了 / 过期了**
明文只在生成时显示一次，库里只有哈希，找不回来。重新生成一个发过去就行，旧的可以撤销。

**克隆下来 bun install 失败**
见「它在哪里运行」：`@hatch/space-sdk` 由 Muse 提供，本地装不到是预期行为。想用就去 Muse 里建 Space，想改代码就在 Muse 里改完再同步回仓库。

## 许可证与素材来源

代码暂未声明开源许可证，默认保留所有权利。想基于它做自己的版本，先和作者打个招呼。

- **AI 虚拟形象头像**（`client/src/assets/avatars/`）：按 **CC BY-NC-SA 4.0**（署名-非商业性使用-相同方式共享）使用与分发，保留原作者署名；再分发或改编时须以相同许可证共享，且不得用于商业目的。
- **品牌图标**（`client/src/assets/icons/`）：来自 LobeHub Icons 静态 SVG，各品牌商标归其权利人所有，仅作标识对应 AI 服务之用。
- **落地页 ASCII 鲨鱼动画**：来自 [ascii-sharks](https://github.com/stackedlol/ascii-sharks)（作者 drewdi / stackedlol），按 **MIT 协议**使用，感谢作者开源。源码 vendor 在 `client/src/vendor/ascii-sharks/`（含原 `LICENSE` 版权声明），仅做了透明舞台、深海蓝双主题调色、帧率上限与主题热切换等适配，模拟与绘制逻辑未改。
