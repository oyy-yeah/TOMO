# TOMO Desktop（Tauri 套壳）

Tauri 2 套壳 TOMO 网页版（默认 `http://115.29.166.209/tomo/`），界面与功能
和网页完全一致，账号与数据在服务端。桌面壳只加系统集成，不改网页本身；
与 TOMO-study 参赛项目完全隔离。

## 行为

- **无边框顶栏**：没有系统标题白条，顶栏由网页自绘（拖拽区 +
  最小化/最大化/关闭，参考 Alma 的简洁顶栏）；关闭按钮与关窗一致，
  仍是最小化到托盘。窗口边缘照常拖拽缩放。
- **托盘**：关窗 = 最小化到系统托盘（不退出）；托盘左键显示/隐藏，
  右键菜单「显示 TOMO / 退出」。
- **全局快捷键**：`Ctrl+Shift+T` 显示/隐藏主窗口（被占用时静默失效，
  用托盘唤起）。
- **右键菜单**：后退/前进/刷新/复制/粘贴/全选/复制页面链接；
  网页自己的右键菜单（bot、房间等）优先，不叠双菜单。
- **Esc**：关右键菜单、关网页弹窗；中文输入法组词时按 Esc 只取消组词。
- **更新提示**：启动时查一次服务器 `desktop-version.json`（与安卓
  `android-version.json` 同机制），有新版弹窗提示，点「立即更新」
  交系统浏览器下载新安装包覆盖安装；查不到静默，不打扰。
- **单实例**：重复启动只唤起已有窗口。
- **外链**交系统浏览器打开；本地 Ollama（`localhost:11434`）在壳内直连，
  页面是 http 明文，无混合内容拦截。
- 换服务器：启动前设环境变量 `TOMO_SERVER_URL=https://你的域名/tomo/`。

## 本地打包（Windows，欧阳本地打）

前置：Rust（rustup，MSVC 工具链）、Visual Studio Build Tools（C++ 桌面开发）、
Node.js、Python + Pillow。WebView2 运行时 Win11 自带，Win10 由安装包引导下载。

在仓库根目录的 PowerShell 里逐行执行：

```powershell
cd desktop
npm install
python -m pip install pillow
# 把珍珠轨道原图复制为 desktop\tomo-icon-1024.png（或给脚本传原图路径）
python make-icons.py
npm run build
```

产物：`src-tauri\target\release\bundle\nsis\TOMO_0.2.2_x64-setup.exe`
（每用户安装、免管理员；版本号与仓库根 `app-version.properties` 对齐，
发新版时三处一起改：`package.json`、`src-tauri/Cargo.toml`、
`src-tauri/tauri.conf.json`）。

开发调试：`npm run dev`（首次编译较久，之后增量）。

## 发新版（维护者）

网页功能更新不用发版：壳加载的是服务器网页，服务端更新后打开就是新版。
只有壳本身改了（顶栏、托盘、更新提示等）才发新 EXE。发版步骤：

1. 改仓库根 `app-version.properties`：`VERSION_NAME` 升版（如 `0.2.2`），
   `VERSION_CODE` +1；桌面三处版本同步改齐：`desktop/package.json`、
   `desktop/src-tauri/Cargo.toml`、`desktop/src-tauri/tauri.conf.json`
   （与 `VERSION_NAME` 一致）。提交并推 `main`。
2. 本地打包（见上），产物 `TOMO_<版本号>_x64-setup.exe`。
3. 把 EXE 上传到服务器 `/opt/tomo/downloads/TOMO-setup.exe`（覆盖旧文件），
   即 `https://115.29.166.209/tomo/TOMO-setup.exe` 能直接下载。
4. 改服务器 `/opt/tomo/downloads/desktop-version.json`：`versionName`
   填新版本号，`versionCode` 填 `VERSION_CODE`，`notes` 写更新说明，
   `exeUrl` 保持 `https://115.29.166.209/tomo/TOMO-setup.exe`；
   强制更新时把 `force` 设为 `true`（弹窗无「稍后」）。
   先传 EXE 再改这个文件，避免用户点了下载却拿到旧包。
5. 用户下次打开桌面版收到更新提示，点「立即更新」下载覆盖安装，
   登录态保留。

## 安装说明（未签名）

安装包未做代码签名（证书要花钱），小圈子使用。首次运行 SmartScreen
可能提示「Windows 已保护你的电脑」，点「更多信息 → 仍要运行」即可；
只从熟人手里拿包。卸载在「设置 → 应用」里，登录态随 WebView2
数据目录保留，重装免登录。

## 说明

- 远程网页只授予窗口控制权限（`capabilities/remote-window.json`：
  拖拽/最小化/最大化切换/关闭，仅限服务器与 localhost origin），
  其余 Tauri API 不授予；右键/Esc 由 Rust 注入脚本实现，网页被攻破
  也摸不到本地文件。用 `TOMO_SERVER_URL` 换其他域名时，要把新 origin
  加进该文件的 `remote.urls` 重新打包，否则顶栏按钮无效。
- 图标不存仓库：`make-icons.py` 直接缩放珍珠轨道原图 PNG 生成各尺寸，
  不重画；原图放 `desktop/tomo-icon-1024.png` 或作为参数传入，
  产物已在 `.gitignore` 排除。
- 默认服务器目前是 http 明文（IP 直连），登录信息传输未加密；
  服务器换域名 + HTTPS 后改 `src-tauri/src/lib.rs` 的 `DEFAULT_SERVER`。
