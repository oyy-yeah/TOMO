; TOMO Windows EXE 安装包（NSIS 3，本地 Linux/Windows 与 CI 同一脚本）
; 打包：makensis /DVERSION=0.1.1 windows/installer/TOMO.nsi
; 前置：dotnet publish 产物在 windows/publish/TOMO.exe（自包含单文件），
;       图标 windows/TOMO/icon.ico 由 windows/make-icon.py 生成。
; 每用户安装（免管理员），装到 %LocalAppData%\Programs\TOMO，
; 覆盖升级直接装新版；卸载保留 %AppData%\TOMO 配置（登录信息）。

Unicode True
!include "MUI2.nsh"

!ifndef VERSION
  !define VERSION "0.1.1"
!endif

Name "TOMO"
OutFile "${__FILEDIR__}/../../dist/TOMO-Setup-v${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\TOMO"
InstallDirRegKey HKCU "Software\TOMO" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
BrandingText "TOMO v${VERSION}"

VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "TOMO"
VIAddVersionKey "FileDescription" "TOMO Windows 原生桌面版安装包"
VIAddVersionKey "FileVersion" "${VERSION}.0"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "oyy-yeah"

!define MUI_ICON "${__FILEDIR__}/../TOMO/icon.ico"
!define MUI_UNICON "${__FILEDIR__}/../TOMO/icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\TOMO.exe"
!define MUI_FINISHPAGE_RUN_TEXT "立即打开 TOMO"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "SimpChinese"
!insertmacro MUI_LANGUAGE "English"

Section "TOMO" SecMain
  SetOutPath "$INSTDIR"
  File "${__FILEDIR__}/../publish/TOMO.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\TOMO"
  CreateShortcut "$SMPROGRAMS\TOMO\TOMO.lnk" "$INSTDIR\TOMO.exe"
  CreateShortcut "$DESKTOP\TOMO.lnk" "$INSTDIR\TOMO.exe"
  WriteRegStr HKCU "Software\TOMO" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO" \
    "DisplayName" "TOMO"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO" \
    "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO" \
    "Publisher" "oyy-yeah"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO" \
    "DisplayIcon" "$INSTDIR\TOMO.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO" \
    "UninstallString" "$INSTDIR\Uninstall.exe"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO" \
    "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO" \
    "NoRepair" 1
SectionEnd

Section "Uninstall"
  Delete "$INSTDIR\TOMO.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  Delete "$SMPROGRAMS\TOMO\TOMO.lnk"
  RMDir "$SMPROGRAMS\TOMO"
  Delete "$DESKTOP\TOMO.lnk"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\TOMO"
  DeleteRegKey HKCU "Software\TOMO"
  ; %AppData%\TOMO 配置保留，重装免登录
SectionEnd
