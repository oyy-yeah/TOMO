# TOMO Windows（原生桌面版）

原生界面（C# WinForms）直连 TOMO 服务器 API：登录/注册（邀请码）、bot 管理
（预设、拉取模型、测试连接）、房间、单聊/群聊、@所有bot、图片附件、推理强度、
本地 Ollama 直连（连电脑本机 Ollama）、额度查询、管理员生成邀请码。
账号与数据在服务端，与网页版、安卓版同一套。

下载安装包：[GitHub Releases](https://github.com/oyy-yeah/TOMO/releases)
里的 `TOMO-Setup-vX.Y.Z.exe`（Windows 10/11 64 位）。

## 安装

双击 EXE 即可，免装 .NET（自包含打包），每用户安装免管理员，
装到 `%LocalAppData%\Programs\TOMO`，开始菜单有快捷方式，
可选桌面快捷方式。覆盖升级直接装新版；卸载在「设置 → 应用」里，
卸载保留 `%AppData%\TOMO` 配置（服务器地址与登录信息），重装免登录。

安装包未做代码签名（证书要花钱），首次运行 SmartScreen 可能提示
「Windows 已保护你的电脑」，点「更多信息 → 仍要运行」即可。
介意的话先核对 Release 里的 `.sha256` 校验文件。

## 版本管理

与安卓版共用版本号：仓库根 `app-version.properties` 是唯一来源，
一个版本一个 Release（APK + EXE 各一个），旧版留着可回滚，用户下最新版。
发版流程见 [android/README.md](../android/README.md) 的「发新版」。

## 本地构建（可选）

需要 .NET 8 SDK：

```powershell
# 生成图标（需要 Python + Pillow）
python -m pip install pillow
python windows/make-icon.py
# 发布自包含单文件
dotnet publish windows/TOMO/TOMO.csproj -c Release -r win-x64 `
  --self-contained true -p:PublishSingleFile=true `
  -p:IncludeNativeLibrariesForSelfExtract=true -o windows/publish
# 打 EXE 安装包（需要 Inno Setup 6）
ISCC /DMyAppVersion=0.1.0 windows\installer\TOMO.iss
# 产物：dist\TOMO-Setup-v0.1.0.exe
```

CI（`.github/workflows/apps-release.yml`）在 windows-latest 上自动完成以上步骤。

## 行为说明

- 默认服务器 `http://115.29.166.209/tomo/`，登录页可改成自建服务器地址；
  配置存 `%AppData%\TOMO\config.json`。
- Enter 发送，Ctrl+Enter 换行；双击消息复制；点图片放大看。
- 默认服务器目前是 http 明文（IP 直连无证书），登录信息传输未加密；
  介意的话自建 HTTPS 服务器再在登录页改地址。
- 消息为原生文本渲染（Markdown 不排版）。
