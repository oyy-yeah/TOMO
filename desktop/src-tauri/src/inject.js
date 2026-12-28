// TOMO 桌面壳注入脚本：右键菜单 + Esc 关弹窗 + 壳更新提示。
// 由 Rust initialization_script 注入。远程网页只有窗口控制权限
// （capabilities/remote-window.json），顶栏走 window.__TAURI__，其余 API 不授予。
(function () {
  if (window.__TOMO_DESKTOP__) return;
  window.__TOMO_DESKTOP__ = true;

  var menu = null;

  function closeMenu() {
    if (menu) { menu.remove(); menu = null; }
  }

  function isEditable(el) {
    return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" ||
      el.isContentEditable);
  }

  function item(label, enabled, fn) {
    var b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    b.disabled = !enabled;
    b.style.cssText =
      "display:block;width:100%;padding:7px 14px;border:0;background:transparent;" +
      "color:inherit;font:inherit;text-align:left;cursor:pointer;border-radius:6px;" +
      (enabled ? "" : "opacity:.35;cursor:default;");
    if (enabled) {
      b.addEventListener("mouseenter", function () { b.style.background = "rgba(255,255,255,.09)"; });
      b.addEventListener("mouseleave", function () { b.style.background = "transparent"; });
      b.addEventListener("click", function () { closeMenu(); fn(); });
    }
    return b;
  }

  function divider() {
    var d = document.createElement("div");
    d.style.cssText = "height:1px;margin:5px 8px;background:rgba(255,255,255,.12);";
    return d;
  }

  function openMenu(x, y, target) {
    closeMenu();
    var sel = String(window.getSelection() || "");
    var editable = isEditable(target) || isEditable(document.activeElement);

    menu = document.createElement("div");
    menu.setAttribute("role", "menu");
    menu.style.cssText =
      "position:fixed;z-index:2147483647;min-width:168px;padding:5px;" +
      "background:#17181c;color:#e8e6e1;border:1px solid rgba(255,255,255,.14);" +
      "border-radius:10px;box-shadow:0 12px 36px rgba(0,0,0,.45);" +
      "font:13px/1.5 'Segoe UI','Microsoft YaHei',sans-serif;user-select:none;";

    menu.appendChild(item("后退", true, function () { history.back(); }));
    menu.appendChild(item("前进", true, function () { history.forward(); }));
    menu.appendChild(item("刷新", true, function () { location.reload(); }));
    menu.appendChild(divider());
    if (editable) {
      menu.appendChild(item("剪切", !!sel, function () { document.execCommand("cut"); }));
    }
    menu.appendChild(item("复制", !!sel, function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(sel).catch(function () { document.execCommand("copy"); });
      } else { document.execCommand("copy"); }
    }));
    if (editable) {
      menu.appendChild(item("粘贴", true, function () {
        if (navigator.clipboard && navigator.clipboard.readText) {
          navigator.clipboard.readText().then(function (t) {
            document.execCommand("insertText", false, t);
          }).catch(function () { document.execCommand("paste"); });
        } else { document.execCommand("paste"); }
      }));
    }
    menu.appendChild(item("全选", true, function () { document.execCommand("selectAll"); }));
    menu.appendChild(divider());
    menu.appendChild(item("复制页面链接", true, function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(location.href).catch(function () {});
      }
    }));

    document.body.appendChild(menu);
    var r = menu.getBoundingClientRect();
    menu.style.left = Math.max(4, Math.min(x, innerWidth - r.width - 4)) + "px";
    menu.style.top = Math.max(4, Math.min(y, innerHeight - r.height - 4)) + "px";
  }

  // 冒泡阶段监听：网页自己的右键菜单（bot/房间等）先处理，
  // 它 preventDefault 过就不再弹壳菜单，避免双菜单。
  document.addEventListener("contextmenu", function (e) {
    if (e.defaultPrevented) return;
    e.preventDefault();
    openMenu(e.clientX, e.clientY, e.target);
  });

  document.addEventListener("pointerdown", function (e) {
    if (menu && !menu.contains(e.target)) closeMenu();
  }, true);
  window.addEventListener("blur", closeMenu);
  window.addEventListener("resize", closeMenu);

  document.addEventListener("keydown", function (e) {
    if ((e.ctrlKey || e.metaKey) && (e.key === "r" || e.key === "R")) {
      e.preventDefault(); location.reload(); return;
    }
    if (e.key !== "Escape" || e.defaultPrevented) return;
    // 中文输入法组词中按 Esc 只取消组词，不关弹窗
    if (e.isComposing || e.keyCode === 229) return;
    if (menu) { e.preventDefault(); closeMenu(); return; }
    // 网页弹窗若有明确关闭按钮，Esc 代点；没有就只失焦，不乱关
    var dialogs = document.querySelectorAll(
      '[role="dialog"], [aria-modal="true"], .modal, .dialog');
    for (var i = dialogs.length - 1; i >= 0; i--) {
      var d = dialogs[i];
      if (!d.offsetParent && getComputedStyle(d).position !== "fixed") continue;
      var btn = d.querySelector(
        '[aria-label*="关闭"], [aria-label*="Close" i], [data-close], .close');
      if (btn) { e.preventDefault(); btn.click(); return; }
    }
  });

  // ---- 壳更新提示 ----
  // 启动查一次服务器 desktop-version.json（与安卓 android-version.json 同机制）：
  // { versionName, versionCode, exeUrl, notes, force }
  // 本机版本由 Rust 注入 window.__TOMO_DESKTOP_VERSION__。
  // 查不到/超时/解析失败一律静默，不打扰使用。
  function parseVer(v) {
    var parts = String(v || "").replace(/^v/i, "").split(".");
    var out = [];
    for (var i = 0; i < 3; i++) {
      var n = parseInt(parts[i], 10);
      out.push(isNaN(n) ? 0 : n);
    }
    return out;
  }
  function isNewer(remote, local) {
    var r = parseVer(remote), l = parseVer(local);
    for (var i = 0; i < 3; i++) {
      if (r[i] !== l[i]) return r[i] > l[i];
    }
    return false;
  }

  function showUpdate(info) {
    if (!document.body || document.getElementById("tomo-update")) return;
    var force = info.force === true;
    var overlay = document.createElement("div");
    overlay.id = "tomo-update";
    overlay.setAttribute("role", "alertdialog");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:2147483646;display:flex;" +
      "align-items:center;justify-content:center;background:rgba(0,0,0,.45);" +
      "font:14px/1.6 'Segoe UI','Microsoft YaHei',sans-serif;";
    var box = document.createElement("div");
    box.style.cssText =
      "width:min(380px,calc(100vw - 48px));padding:22px 24px;" +
      "background:#17181c;color:#e8e6e1;border:1px solid rgba(255,255,255,.14);" +
      "border-radius:14px;box-shadow:0 16px 48px rgba(0,0,0,.5);user-select:none;";
    var title = document.createElement("div");
    title.textContent = "发现新版本 v" + String(info.versionName).replace(/^v/i, "");
    title.style.cssText = "font-size:16px;font-weight:600;margin-bottom:8px;";
    box.appendChild(title);
    if (info.notes) {
      var notes = document.createElement("div");
      notes.textContent = String(info.notes);
      notes.style.cssText =
        "color:rgba(232,230,225,.75);white-space:pre-wrap;margin-bottom:16px;";
      box.appendChild(notes);
    }
    var row = document.createElement("div");
    row.style.cssText = "display:flex;justify-content:flex-end;gap:10px;";
    function btn(label, primary, fn) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.style.cssText =
        "padding:7px 18px;border-radius:8px;cursor:pointer;font:inherit;" +
        (primary
          ? "border:0;background:#e8e6e1;color:#17181c;font-weight:600;"
          : "border:1px solid rgba(255,255,255,.25);background:transparent;color:inherit;");
      b.addEventListener("click", fn);
      return b;
    }
    if (!force) {
      row.appendChild(btn("稍后", false, function () { overlay.remove(); }));
    }
    row.appendChild(btn("立即更新", true, function () {
      // 安装包链接由壳的导航拦截交系统浏览器下载
      var a = document.createElement("a");
      a.href = info.exeUrl;
      document.body.appendChild(a);
      a.click();
      a.remove();
      if (!force) overlay.remove();
    }));
    box.appendChild(row);
    overlay.appendChild(box);
    document.body.appendChild(overlay);
  }

  function checkUpdate() {
    var local = window.__TOMO_DESKTOP_VERSION__;
    if (!local || !window.fetch) return;
    // 同一会话只查一次（刷新/切页不重复弹）；强制更新不受此限
    var seen = false;
    try { seen = sessionStorage.getItem("tomo-update-checked") === "1"; } catch (e) {}
    // 更新文件走 https 防篡改；路径跟随当前页面目录（默认 /tomo/）
    var dir = location.pathname.replace(/[^/]*$/, "");
    if (!/\/$/.test(dir)) dir += "/";
    var url = "https://" + location.host + dir + "desktop-version.json";
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 5000) : null;
    fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) {
        if (timer) clearTimeout(timer);
        if (!r.ok) throw new Error("http " + r.status);
        return r.json();
      })
      .then(function (info) {
        if (!info || !info.versionName || !info.exeUrl) return;
        if (!/^https?:\/\//i.test(String(info.exeUrl))) return;
        if (!isNewer(info.versionName, local)) return;
        if (seen && info.force !== true) return;
        try { sessionStorage.setItem("tomo-update-checked", "1"); } catch (e) {}
        if (document.body) showUpdate(info);
        else document.addEventListener("DOMContentLoaded", function () {
          showUpdate(info);
        });
      })
      .catch(function () { /* 静默 */ });
  }
  checkUpdate();
})();
