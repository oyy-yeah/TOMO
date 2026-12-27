import { memo, useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { previewImage } from "./image-lightbox";

/*
 * Markdown 渲染（bot 回答用）：手写解析器，全部拼 React 节点，
 * 永不走 dangerouslySetInnerHTML，原始 HTML 一律按纯文本显示，XSS 安全。
 * 支持：标题 / 段落（保留换行）/ 无序·有序·任务列表（可嵌套）/ 代码块（语言标 + 复制）/
 * 行内代码 / 表格（对齐）/ 引用（可嵌套）/ 分隔线 / 加粗·斜体·删除线 /
 * 链接与图片（仅 http/https/mailto，其余降级纯文本）/ 裸 URL 自动链接 / @提及高亮。
 * 样式走主题变量，简约中性（链接不蓝色，靠下划线区分），亮暗两套自动适配。
 */

const SAFE_URL = /^(https?:\/\/|mailto:)/i;

/** bot 回复里的远程图片不自动加载（防跟踪/外带 URL）：点一下才加载，且不带 referrer。 */
function RemoteImage({ src, alt }: { src: string; alt: string }) {
  const [loaded, setLoaded] = useState(false);
  if (!loaded) {
    let host = "";
    try { host = new URL(src).hostname; } catch { /* 显示通用文案 */ }
    return (
      <button type="button" onClick={() => setLoaded(true)}
        aria-label={`加载图片${alt ? `：${alt}` : ""}${host ? `（来自 ${host}）` : ""}`}
        className="my-1 block rounded-xl border border-[var(--border)] bg-[var(--surface-alt)] px-3 py-2 text-left text-[12px] text-[var(--dim)]">
        图片{alt ? `：${alt}` : ""}{host ? ` · ${host}` : ""}，点一下加载
      </button>
    );
  }
  return (
    <button type="button" onClick={() => previewImage(src, alt)}
      aria-label={`查看大图${alt ? `：${alt}` : ""}`} className="block cursor-zoom-in">
      <img src={src} alt={alt} loading="lazy" referrerPolicy="no-referrer"
        className="my-1 max-h-72 w-auto max-w-full rounded-xl border border-[var(--border)] object-contain" />
    </button>
  );
}
const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/* ---------- 行内解析 ---------- */
function renderInline(text: string, mentions: string[], keyPrefix: string): ReactNode[] {
  const mentionAlt = mentions.length
    ? `|@(?:${[...mentions].sort((a, b) => b.length - a.length).map(escapeRegExp).join("|")})`
    : "";
  const re = new RegExp(
    "(`{1,2})([\\s\\S]+?)\\1" + // 1,2 行内代码
    "|!\\[([^\\]]*)\\]\\(((?:[^()\\s]|\\([^()\\s]*\\))+)(?:\\s+\"[^\"]*\")?\\)" + // 3,4 图片（URL 可带一层括号）
    "|\\[([^\\]]+)\\]\\(((?:[^()\\s]|\\([^()\\s]*\\))+)(?:\\s+\"[^\"]*\")?\\)" + // 5,6 链接
    "|\\*\\*([\\s\\S]+?)\\*\\*|__([\\s\\S]+?)__" + // 7,8 加粗
    "|~~([\\s\\S]+?)~~" + // 9 删除线
    "|\\*([^\\*\\n]+?)\\*|(?<![A-Za-z0-9_])_([^_\\n]+?)_(?![A-Za-z0-9_])" + // 10,11 斜体（下划线版不误伤 snake_case）
    "|(https?:\\/\\/[^\\s<>\"'()\\[\\]]+)" + // 12 裸 URL
    mentionAlt, // 13 @提及
    "g",
  );
  const out: ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;
  const key = () => `${keyPrefix}-${k++}`;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const [whole, , code, imgAlt, imgSrc, linkText, linkHref, bold1, bold2, strike, italic1, italic2, bareUrl] = m;
    if (code !== undefined) {
      out.push(
        <code key={key()} className="mono rounded-md bg-[color-mix(in_srgb,var(--text)_10%,transparent)] px-1.5 py-0.5 text-[0.86em] break-words">
          {code.trim()}
        </code>,
      );
    } else if (imgSrc !== undefined) {
      out.push(SAFE_URL.test(imgSrc) && !imgSrc.startsWith("mailto:")
        ? <RemoteImage key={key()} src={imgSrc} alt={imgAlt ?? ""} />
        : <span key={key()}>{imgAlt || whole}</span>);
    } else if (linkHref !== undefined) {
      out.push(SAFE_URL.test(linkHref)
        ? <a key={key()} href={linkHref} target="_blank" rel="noreferrer noopener"
            className="font-medium text-[var(--text)] underline decoration-[var(--faint)] underline-offset-2 hover:decoration-[var(--text)]">
            {renderInline(linkText ?? "", mentions, key())}
          </a>
        : <span key={key()}>{renderInline(linkText ?? "", mentions, key())}</span>);
    } else if (bold1 !== undefined || bold2 !== undefined) {
      out.push(<strong key={key()} className="font-semibold">{renderInline(bold1 ?? bold2 ?? "", mentions, key())}</strong>);
    } else if (strike !== undefined) {
      out.push(<del key={key()} className="text-[var(--dim)]">{renderInline(strike, mentions, key())}</del>);
    } else if (italic1 !== undefined || italic2 !== undefined) {
      out.push(<em key={key()}>{renderInline(italic1 ?? italic2 ?? "", mentions, key())}</em>);
    } else if (bareUrl !== undefined) {
      const url = bareUrl.replace(/[。．，、；：！？）】》」』.,;:!?]+$/, "");
      const tail = bareUrl.slice(url.length);
      out.push(
        <a key={key()} href={url} target="_blank" rel="noreferrer noopener"
          className="font-medium break-all text-[var(--text)] underline decoration-[var(--faint)] underline-offset-2 hover:decoration-[var(--text)]">
          {url}
        </a>,
      );
      if (tail) out.push(tail);
    } else {
      // @提及高亮（与房间气泡同款）
      out.push(
        <span key={key()} className="rounded-md bg-[var(--surface-alt)] px-1 py-0.5 font-medium text-[var(--text)]">{whole}</span>,
      );
    }
    last = m.index + whole.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/* ---------- 代码块：语言标 + 复制按钮 ---------- */
function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "fail">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied("done");
    } catch {
      // 沙箱 iframe 里 clipboard 可能被拒，退回选中文本的老办法
      try {
        const ta = document.createElement("textarea");
        ta.value = code;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
        setCopied("done");
      } catch { setCopied("fail"); }
    }
    window.setTimeout(() => setCopied("idle"), 1600);
  };
  return (
    <div className="my-2 overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--term-bg)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3 py-1">
        <span className="mono truncate text-[11px] text-[var(--faint)]">{lang || "code"}</span>
        <button type="button" onClick={copy} aria-label={copied === "done" ? "已复制代码" : "复制代码"}
          className="focus-ring-inset no-hover-tint flex min-h-0 shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-[11px] text-[var(--dim)] hover:bg-[var(--hover)] hover:text-[var(--text)]">
          {copied === "done" ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}
          {copied === "done" ? "已复制" : copied === "fail" ? "复制失败" : "复制"}
        </button>
      </div>
      <pre className="slim-scroll overflow-x-auto px-3.5 py-2.5">
        <code className="mono text-[12.5px] leading-relaxed whitespace-pre text-[var(--text)]">{code}</code>
      </pre>
    </div>
  );
}

/* ---------- 列表（嵌套 / 任务） ---------- */
type ListItem = { indent: number; ordered: boolean; num: number; text: string; checked: boolean | null; children: ListItem[] };
function buildListTree(flat: { indent: number; ordered: boolean; num: number; text: string; checked: boolean | null }[]): ListItem[] {
  const roots: ListItem[] = [];
  const stack: ListItem[] = [];
  for (const f of flat) {
    const item: ListItem = { ...f, children: [] };
    while (stack.length && (stack[stack.length - 1]?.indent ?? 0) >= f.indent) stack.pop();
    const parent = stack[stack.length - 1];
    if (parent) parent.children.push(item); else roots.push(item);
    stack.push(item);
  }
  return roots;
}
function renderList(items: ListItem[], mentions: string[], keyPrefix: string): ReactNode {
  if (items.length === 0) return null;
  const ordered = items[0]?.ordered ?? false;
  const Tag = ordered ? "ol" : "ul";
  return (
    <Tag key={keyPrefix} start={ordered ? items[0]?.num : undefined} className={`my-1.5 space-y-1 pl-5 ${ordered ? "list-decimal" : "list-disc"} marker:text-[var(--faint)]`}>
      {items.map((item, i) => (
        <li key={`${keyPrefix}-${i}`} className={item.checked !== null ? "-ml-5 list-none" : undefined}>
          {item.checked !== null && (
            <span aria-hidden="true"
              className={`mr-1.5 inline-flex h-3.5 w-3.5 translate-y-[2px] items-center justify-center rounded-[4px] border text-[9px] leading-none ${item.checked ? "border-[var(--text)] bg-[var(--text)] text-[var(--bg)]" : "border-[var(--border-strong)] text-transparent"}`}>
              ✓
            </span>
          )}
          <span className={item.checked ? "text-[var(--dim)] line-through decoration-[var(--faint)]" : undefined}>
            {renderInline(item.text, mentions, `${keyPrefix}-${i}`)}
          </span>
          {item.children.length > 0 && renderList(item.children, mentions, `${keyPrefix}-${i}-sub`)}
        </li>
      ))}
    </Tag>
  );
}

/* ---------- 表格 ---------- */
const splitRow = (line: string): string[] => {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|") && !s.endsWith("\\|")) s = s.slice(0, -1);
  return s.split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, "|"));
};
const isTableSep = (line: string): boolean =>
  /^\s*\|?\s*:?-{1,}:?\s*(\|\s*:?-{1,}:?\s*)+\|?\s*$/.test(line) || /^\s*\|\s*:?-{1,}:?\s*\|\s*$/.test(line);

/* ---------- 块级解析 ---------- */
const HEADING_CLS = [
  "mt-3 mb-1.5 text-[18px] leading-snug font-bold",
  "mt-3 mb-1.5 text-[16px] leading-snug font-bold",
  "mt-2.5 mb-1 text-[15px] leading-snug font-semibold",
  "mt-2.5 mb-1 text-[14px] leading-snug font-semibold",
  "mt-2 mb-1 text-[14px] leading-snug font-semibold text-[var(--dim)]",
  "mt-2 mb-1 text-[13px] leading-snug font-semibold text-[var(--dim)]",
];
const LIST_RE = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;

function renderBlocks(lines: string[], mentions: string[], keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  let i = 0;
  let k = 0;
  const key = () => `${keyPrefix}-b${k++}`;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (!line.trim()) { i++; continue; }

    // 代码围栏
    const fence = line.match(/^\s*(```+|~~~+)\s*([^\s`]*)(?:\s+.*)?$/);
    if (fence) {
      const marker = (fence[1] ?? "```").slice(0, 3);
      const buf: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? "").trimStart().startsWith(marker)) { buf.push(lines[i] ?? ""); i++; }
      i++; // 跳过收尾围栏（没有也无妨）
      out.push(<CodeBlock key={key()} lang={fence[2] ?? ""} code={buf.join("\n")} />);
      continue;
    }

    // 标题
    const heading = line.match(/^(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/);
    if (heading) {
      const level = (heading[1] ?? "#").length;
      const Tag = (`h${level}`) as "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
      out.push(<Tag key={key()} className={HEADING_CLS[level - 1]}>{renderInline(heading[2] ?? "", mentions, key())}</Tag>);
      i++;
      continue;
    }

    // 分隔线
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push(<hr key={key()} className="my-3 border-0 border-t border-[var(--border-strong)]" />);
      i++;
      continue;
    }

    // 引用（连续 > 行，递归解析内部块）
    if (/^\s*>/.test(line)) {
      const buf: string[] = [];
      while (i < lines.length && /^\s*>/.test(lines[i] ?? "")) {
        buf.push((lines[i] ?? "").replace(/^\s*>\s?/, ""));
        i++;
      }
      out.push(
        <blockquote key={key()} className="my-2 border-l-[3px] border-[var(--border-strong)] pl-3 text-[var(--dim)] [&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
          {renderBlocks(buf, mentions, key())}
        </blockquote>,
      );
      continue;
    }

    // 表格
    if (line.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? "")) {
      const header = splitRow(line);
      const aligns = splitRow(lines[i + 1] ?? "").map((c) =>
        c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : "left");
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? "").includes("|") && (lines[i] ?? "").trim()) {
        rows.push(splitRow(lines[i] ?? ""));
        i++;
      }
      const alignCls = (idx: number) =>
        aligns[idx] === "center" ? "text-center" : aligns[idx] === "right" ? "text-right" : "text-left";
      out.push(
        <div key={key()} className="slim-scroll my-2 max-w-full overflow-x-auto rounded-xl border border-[var(--border)]">
          <table className="w-full border-collapse text-[13px] leading-relaxed">
            <thead>
              <tr className="bg-[color-mix(in_srgb,var(--text)_6%,transparent)]">
                {header.map((c, ci) => (
                  <th key={ci} className={`border-b border-[var(--border)] px-3 py-1.5 font-semibold whitespace-nowrap ${alignCls(ci)}`}>
                    {renderInline(c, mentions, `${key()}-h${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, ri) => (
                <tr key={ri} className={ri % 2 ? "bg-[color-mix(in_srgb,var(--text)_3%,transparent)]" : undefined}>
                  {header.map((_, ci) => (
                    <td key={ci} className={`border-b border-[var(--border)] px-3 py-1.5 align-top last:border-b-0 ${alignCls(ci)}`}>
                      {renderInline(row[ci] ?? "", mentions, `${key()}-r${ri}c${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // 列表（连续列表行 + 缩进续行）
    if (LIST_RE.test(line)) {
      const flat: { indent: number; ordered: boolean; num: number; text: string; checked: boolean | null }[] = [];
      while (i < lines.length) {
        const cur = lines[i] ?? "";
        const item = cur.match(LIST_RE);
        if (item) {
          let text = item[3] ?? "";
          let checked: boolean | null = null;
          const task = text.match(/^\[([ xX])\]\s+(.*)$/);
          if (task) { checked = (task[1] ?? " ").toLowerCase() === "x"; text = task[2] ?? ""; }
          flat.push({
            indent: (item[1] ?? "").replace(/\t/g, "  ").length,
            ordered: /\d/.test(item[2] ?? ""),
            num: Number.parseInt(item[2] ?? "", 10) || 1,
            text, checked,
          });
          i++;
        } else if (cur.trim() && /^\s{2,}/.test(cur) && flat.length) {
          const lastItem = flat[flat.length - 1];
          if (lastItem) lastItem.text += ` ${cur.trim()}`;
          i++;
        } else break;
      }
      out.push(renderList(buildListTree(flat), mentions, key()));
      continue;
    }

    // 段落（到空行或新块为止；单行 + ===/--- 下划线是 setext 标题）
    const buf: string[] = [line.trim()];
    i++;
    if (i < lines.length && /^\s*(=+|-+)\s*$/.test(lines[i] ?? "") && buf[0]) {
      const level = (lines[i] ?? "").trim().startsWith("=") ? 1 : 2;
      const Tag = level === 1 ? "h1" : "h2";
      out.push(<Tag key={key()} className={HEADING_CLS[level - 1]}>{renderInline(buf[0], mentions, key())}</Tag>);
      i++;
      continue;
    }
    while (i < lines.length) {
      const cur = lines[i] ?? "";
      if (!cur.trim()) break;
      if (/^\s*(```|~~~)/.test(cur) || /^#{1,6}\s+/.test(cur) || /^\s*>/.test(cur) || LIST_RE.test(cur)
        || /^\s*([-*_])(\s*\1){2,}\s*$/.test(cur)
        || (cur.includes("|") && i + 1 < lines.length && isTableSep(lines[i + 1] ?? ""))) break;
      buf.push(cur.trim());
      i++;
    }
    out.push(
      <p key={key()} className="my-1.5 break-words">
        {buf.map((l, li) => (
          <span key={li}>
            {li > 0 && <br />}
            {renderInline(l, mentions, `${key()}-l${li}`)}
          </span>
        ))}
      </p>,
    );
  }
  return out;
}

/* memo：内容和提及名单没变就不重解析。打字、轮询、拖侧边栏时
 * 整页重渲染，长对话里每条 bot 回答的 Markdown 解析是主要开销。 */
export const Markdown = memo(function Markdown({ content, mentions = [] }: { content: string; mentions?: string[] }) {
  return (
    <div className="[&>*:first-child]:mt-0 [&>*:last-child]:mb-0">
      {renderBlocks(content.replace(/\r\n?/g, "\n").split("\n"), mentions, "md")}
    </div>
  );
}, (prev, next) => prev.content === next.content
  && (prev.mentions === next.mentions
    || (prev.mentions ?? []).join("\u0000") === (next.mentions ?? []).join("\u0000")));
