import { useCallback, useEffect, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Minus, Square, X } from "lucide-react";

/* ---------- 桌面壳（Tauri）应用内顶栏 ----------
 * PC 桌面版去掉系统白色标题条后，网页侧补一条与主题融合的简洁顶栏：
 * 整条可拖拽移动窗口（双击最大化/还原），右侧最小化/最大化/关闭。
 * 只在检测到 Tauri 环境时渲染，浏览器/移动端/Muse 空间里不出现。
 * 窗口控制依次尝试：Tauri v2 全局 API（__TAURI__.window.getCurrentWindow）、
 * v1 全局 API（__TAURI__.window.appWindow）、内部 invoke 插件命令
 * （__TAURI_INTERNALS__.invoke 的 plugin:window|*，需壳侧开对应权限）。
 * API 全不可用时只留拖拽条、隐藏按钮，任何失败都静默不报错。 */

type WindowAction = "minimize" | "toggleMaximize" | "close" | "startDragging" | "isMaximized";

const PLUGIN_COMMANDS: Record<WindowAction, string> = {
  minimize: "plugin:window|minimize",
  toggleMaximize: "plugin:window|toggle_maximize",
  close: "plugin:window|close",
  startDragging: "plugin:window|start_dragging",
  isMaximized: "plugin:window|is_maximized",
};

function asRecord(v: unknown): Record<string, unknown> | null {
  return v !== null && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function shellGlobals(): { tauri: Record<string, unknown> | null; internals: Record<string, unknown> | null } {
  if (typeof window === "undefined") return { tauri: null, internals: null };
  const w = window as unknown as Record<string, unknown>;
  return { tauri: asRecord(w.__TAURI__), internals: asRecord(w.__TAURI_INTERNALS__) };
}

/** 是否运行在 Tauri 桌面壳里（__TOMO_DESKTOP__ 是壳侧可主动打的标记）。 */
export function isDesktopShell(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as Record<string, unknown>;
  return Boolean(w.__TAURI__ || w.__TAURI_INTERNALS__ || w.__TAURI_METADATA__ || w.__TOMO_DESKTOP__);
}

/** 取当前窗口对象（v2 getCurrentWindow / v1 appWindow），拿不到返回 null。 */
function currentWindowObject(): Record<string, unknown> | null {
  const { tauri } = shellGlobals();
  const win = asRecord(tauri?.window);
  if (!win) return null;
  if (typeof win.getCurrentWindow === "function") {
    try { return asRecord((win.getCurrentWindow as () => unknown)()); } catch { return null; }
  }
  return asRecord(win.appWindow);
}

function hasWindowApi(): boolean {
  if (currentWindowObject()) return true;
  const { tauri, internals } = shellGlobals();
  return typeof internals?.invoke === "function" || typeof tauri?.invoke === "function";
}

/** 调用窗口动作；所有路径失败都静默（壳侧没开权限时不打扰用户）。 */
async function callWindow(action: WindowAction): Promise<unknown> {
  const obj = currentWindowObject();
  const method = obj?.[action];
  if (typeof method === "function") {
    try { return await (method as () => Promise<unknown>).call(obj); } catch { /* 落到 invoke 兜底 */ }
  }
  const { tauri, internals } = shellGlobals();
  const invoke = (typeof internals?.invoke === "function" ? internals.invoke : tauri?.invoke) as
    | ((cmd: string, args?: Record<string, unknown>) => Promise<unknown>)
    | undefined;
  if (invoke) {
    try { return await invoke(PLUGIN_COMMANDS[action], { label: "main" }); } catch { /* 静默 */ }
  }
  return undefined;
}

function RestoreGlyph() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <rect x="3.5" y="0.5" width="8" height="8" rx="1" stroke="currentColor" />
      <path d="M8.5 11.5h-8v-8" stroke="currentColor" strokeLinejoin="round" />
    </svg>
  );
}

const ctrlBtnCls = "touch-exempt flex h-full min-h-0 w-11 shrink-0 items-center justify-center text-[var(--dim)] transition-colors duration-150 hover:bg-[var(--hover)] hover:text-[var(--text)]";

export function DesktopTitleBar() {
  const [visible] = useState(isDesktopShell);
  const [apiReady] = useState(hasWindowApi);
  const [maximized, setMaximized] = useState(false);

  const refreshMaximized = useCallback(async () => {
    const v = await callWindow("isMaximized");
    if (typeof v === "boolean") setMaximized(v);
  }, []);

  useEffect(() => {
    if (!visible || !apiReady) return;
    void refreshMaximized();
    const onResize = () => { void refreshMaximized(); };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [visible, apiReady, refreshMaximized]);

  if (!visible) return null;

  const onDragMouseDown = (e: ReactMouseEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest("button")) return;
    void callWindow("startDragging");
  };
  const onDragDoubleClick = (e: ReactMouseEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    void callWindow("toggleMaximize").then(refreshMaximized);
  };

  return (
    <header
      data-tauri-drag-region
      aria-label="窗口标题栏"
      onMouseDown={onDragMouseDown}
      onDoubleClick={onDragDoubleClick}
      className="relative z-[75] flex h-9 shrink-0 items-stretch justify-end bg-[color-mix(in_srgb,var(--bg)_85%,transparent)] text-[var(--dim)] select-none [-webkit-touch-callout:none]"
    >
      <div data-tauri-drag-region className="min-w-0 flex-1" aria-hidden="true" />
      {apiReady && (
        <>
          <button type="button" aria-label="最小化窗口" title="最小化"
            onClick={() => { void callWindow("minimize"); }} className={ctrlBtnCls}>
            <Minus size={15} aria-hidden="true" />
          </button>
          <button type="button" aria-label={maximized ? "还原窗口" : "最大化窗口"} title={maximized ? "还原" : "最大化"}
            onClick={() => { void callWindow("toggleMaximize").then(refreshMaximized); }} className={ctrlBtnCls}>
            {maximized ? <RestoreGlyph /> : <Square size={12} aria-hidden="true" />}
          </button>
          <button type="button" aria-label="关闭窗口" title="关闭"
            onClick={() => { void callWindow("close"); }}
            className={`${ctrlBtnCls} hover:bg-[#c42b1c] hover:text-white`}>
            <X size={16} aria-hidden="true" />
          </button>
        </>
      )}
    </header>
  );
}
