; TOMO Windows EXE 安装包（Inno Setup 6）
; CI 打包：ISCC /DMyAppVersion=0.1.0 windows\installer\TOMO.iss
; 前置：dotnet publish 产物在 windows\publish\TOMO.exe（自包含单文件），
;       图标 windows\TOMO\icon.ico 由 windows\make-icon.py 生成。
; 每用户安装（免管理员），装到 %LocalAppData%\Programs\TOMO，
; 覆盖升级直接装新版即可；卸载保留 %AppData%\TOMO 配置（登录信息）。

#ifndef MyAppVersion
  #define MyAppVersion "0.1.0"
#endif

#define MyAppName "TOMO"
#define MyAppExeName "TOMO.exe"
#define MyAppPublisher "oyy-yeah"
#define MyAppURL "https://github.com/oyy-yeah/TOMO"

[Setup]
AppId={{696FC7BF-8959-423D-903B-A9A66B7E55FB}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}/issues
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=..\..\dist
OutputBaseFilename=TOMO-Setup-v{#MyAppVersion}
SetupIconFile=..\TOMO\icon.ico
UninstallDisplayIcon={app}\{#MyAppExeName}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0

[Languages]
Name: "chinesesimplified"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "创建桌面快捷方式"; GroupDescription: "快捷方式："; Flags: unchecked

[Files]
Source: "..\publish\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Run]
Filename: "{app}\{#MyAppExeName}"; Description: "立即打开 TOMO"; Flags: nowait postinstall skipifsilent
