# TOMO Android（WebView 套网页）

WebView 加载 TOMO 网页版（默认 http://115.29.166.209/tomo/），界面与功能
和网页完全一致：登录/注册、bot 管理、房间、单聊/群聊、图片/文件附件上传、
返回键回退网页。账号与数据在服务端，与网页版同一套。
（v0.1.x 的原生界面版已弃用，Api.java 仅剩空壳。）

下载安装包：[GitHub Releases](https://github.com/oyy-yeah/TOMO/releases)
里的 `TOMO-vX.Y.Z.apk`（安卓 8.0+，通用包）。

## 版本管理（后续维护先看这段）

**不会堆很多安装包。** 规则是：

- **一个版本 = 一个 Release = 一个 APK + 一个 Windows EXE。** 安卓壳没有原生库，
  通用包适配所有机型，不分 arm/x86、不分渠道。旧版本 Release 留着可回滚，
  最新版标 Latest，用户永远下最新那个。
- **版本号只有一个来源**：仓库根 `app-version.properties`，安卓/Windows 共用。
  - `VERSION_NAME` 给人看（语义化版本，如 `0.2.0`），Release 标签就是 `v0.2.0`。
  - `VERSION_CODE` 给安卓看的整数，**每发一个 APK 必须比上一个大**（+1 即可），
    否则用户覆盖升级装不上。
- **签名必须始终同一把钥匙**（见下）。换签名 = 用户必须卸载重装。
- 套网页版跟着服务端/网页版一起更新，界面功能不用发新版；
  只有壳本身（图标、WebView 设置、默认服务器地址）改了才需要发新版。

## 发新版（维护者）

壳启动时会异步查 `https://115.29.166.209/tomo/android-version.json`
（与网页版同目录，字段 `versionCode`/`versionName`/`apkUrl`/`notes`/`force`），
服务器 `versionCode` 大于本机就弹窗提示下载覆盖安装；查不到静默不打扰。
网页功能更新不用发版，只有壳本身改了才发新 APK。发版步骤：

1. 改仓库根 `app-version.properties`：`VERSION_CODE` +1（必须比上一版大），
   `VERSION_NAME` 升版（如 `0.2.1`）。提交并推 `main`。
2. 打包 APK：本地 Android Studio 打，或推 `main` 触发 GitHub Actions
   「Apps Release」云端打包（同时出 Windows EXE 并建 Release）。
   **签名必须与上一版完全一致**（见下），换签名用户只能卸载重装。
3. 把 APK 上传到服务器网页目录，文件名固定 `TOMO.apk`，即
   `https://115.29.166.209/tomo/TOMO.apk` 能直接下载（覆盖旧文件）。
4. 改服务器上的 `android-version.json`：`versionCode` 填新版
   `VERSION_CODE`，`versionName` 填新版本号，`notes` 写更新说明，
   `apkUrl` 保持 `https://115.29.166.209/tomo/TOMO.apk`；
   强制更新时 `force` 设为 `true`（弹窗无「稍后」）。
   先传 APK 再改这个文件，避免用户点了下载却拿到旧包。
5. 用户下次打开 App 收到提示，点「立即更新」下载覆盖安装，数据不丢。

注意：同版本号重复触发会覆盖该 Release 的安装包（versionCode 不变，
用户感知不到升级），所以发版前务必先升版本号。

首次启用（一次性）：Muse 的 GitHub 集成没有 workflows 权限，
`.github/workflows/apps-release.yml` 需仓库主人手动建一次——
在 GitHub 网页打开仓库 → Add file → Create new file，
文件名填 `.github/workflows/apps-release.yml`，
内容复制仓库里的 `docs/apps-release-workflow.yml`，提交即可。
之后每次发版全自动，不用再碰。

## 签名密钥（一次性配置，务必做）

安卓靠签名认「同一个 App 的新版」。没配正式密钥时 CI 用临时 debug 签名，
每次都不一样，用户覆盖升级会失败、只能卸载重装。

维护者本地生成一把密钥（只生成一次，丢了就再也发不了可覆盖升级的包，务必备份）：

```bash
keytool -genkeypair -v -keystore tomo-release.keystore -alias tomo \
  -keyalg RSA -keysize 2048 -validity 10000
# 注意：store 密码与 key 密码设成同一个（PKCS12 格式要求，否则签名工具读不出 key）
base64 -w0 tomo-release.keystore   # 输出填到下面的 Secret
```

然后在 GitHub 仓库 Settings → Secrets and variables → Actions 添加：

| Secret | 内容 |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | keystore 文件的 base64 |
| `ANDROID_KEYSTORE_PASSWORD` | keystore 密码 |
| `ANDROID_KEY_ALIAS` | `tomo` |
| `ANDROID_KEY_PASSWORD` | key 密码 |

keystore 文件和密码**绝不提交到仓库**（`.gitignore` 已排除 `*.keystore`）。
配好后下一次打包自动用正式签名；从 debug 签名版升到正式签名版需卸载重装一次，
之后都可覆盖升级。

## 本地打包（可选）

需要 JDK 17 + Android SDK（platform 35）+ Gradle 8.9：

```bash
cd android
gradle assembleRelease
# 产物：app/build/outputs/apk/release/app-release.apk
# 换默认服务器：TOMO_SERVER_URL=https://你的域名/tomo/ gradle assembleRelease
# 正式签名：再设 ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD /
#           ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD 四个环境变量
```

没有 Gradle wrapper 是刻意的：仓库只存文本文件，CI 用固定版本 Gradle 打包；
用 Android Studio 打开 `android/` 时它会提示生成 wrapper，生成了可以提交。

## 行为说明

- 默认服务器 `http://115.29.166.209/tomo/`，打包时可用环境变量
  `TOMO_SERVER_URL` 覆盖（自建服务器）。
- 登录态靠网页 Cookie（WebView 已开启 Cookie 与 DOM 存储），
  清除 App 数据后需重新登录。
- 启动查一次壳更新（`android-version.json`，见上「发新版」），
  有新版弹窗引导下载覆盖安装，查不到静默；切前台不重复弹。
- 文件/图片附件走系统文件选择器，支持多选；外链交系统浏览器打开；
  返回键先回退网页历史，无历史时退出 App。
- 本地 Ollama：网页在手机上连 `localhost:11434` 指的是手机本身，
  手机上没跑 Ollama 就连不上。
- 默认服务器目前是 http 明文（IP 直连），登录信息传输未加密；
  服务器换域名 + HTTPS 后改默认地址与 `res/xml/network_security_config.xml`
  （关明文）并发新版。
