import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

/*
 * 全局大图预览（lightbox）：聊天附件图、bot 消息里的图片、输入框待发图
 * 点开都走这里，不再新开窗口（新窗口在手机/空间里没有关闭按钮，用户
 * 只能靠系统手势退回去）。关闭方式三种：右上角 X、点背景、按 Esc。
 * 用 CustomEvent 解耦：任何组件调 previewImage(src, alt) 即可打开，
 * App 根部挂一个 <ImageLightbox /> 监听。
 */

const PREVIEW_EVENT = "tomo:preview-image";

export function previewImage(src: string, alt = "") {
  if (!src) return;
  window.dispatchEvent(new CustomEvent(PREVIEW_EVENT, { detail: { src, alt } }));
}

export function ImageLightbox() {
  const [img, setImg] = useState<{ src: string; alt: string } | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef<Element | null>(null);

  useEffect(() => {
    const onPreview = (e: Event) => {
      const detail = (e as CustomEvent<{ src?: string; alt?: string }>).detail;
      if (!detail?.src) return;
      returnFocusRef.current = document.activeElement;
      setImg({ src: detail.src, alt: detail.alt ?? "" });
    };
    window.addEventListener(PREVIEW_EVENT, onPreview);
    return () => window.removeEventListener(PREVIEW_EVENT, onPreview);
  }, []);

  const close = () => {
    setImg(null);
    const el = returnFocusRef.current;
    if (el instanceof HTMLElement) el.focus({ preventScroll: true });
  };

  useEffect(() => {
    if (!img) return;
    closeRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopPropagation(); close(); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img]);

  if (!img) return null;
  return (
    <div role="dialog" aria-modal="true" aria-label="图片预览"
      className="anim-fade app-fixed fixed inset-0 z-[80] flex flex-col bg-black/85 backdrop-blur-sm"
      onClick={close}>
      <div className="pt-safe-offset-3 flex shrink-0 items-start justify-between gap-3 px-4 pb-2">
        <p className="min-w-0 flex-1 truncate pt-2.5 text-[13px] text-white/70">{img.alt}</p>
        <button ref={closeRef} type="button" aria-label="关闭图片预览"
          onClick={(e) => { e.stopPropagation(); close(); }}
          className="pressable flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/25 bg-black/50 text-white shadow-[var(--shadow-pop)] outline-none backdrop-blur transition-colors hover:bg-black/70 focus-visible:ring-2 focus-visible:ring-white/70">
          <X size={20} />
        </button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-4">
        <img src={img.src} alt={img.alt} draggable={false} referrerPolicy="no-referrer"
          onClick={(e) => e.stopPropagation()}
          className="anim-pop-center max-h-full max-w-full rounded-xl object-contain select-none" />
      </div>
      <div className="pb-safe-offset-4 shrink-0" />
    </div>
  );
}
