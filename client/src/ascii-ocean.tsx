/*
 * 落地页氛围动画：ASCII 鲨鱼 + 鱼群（ascii-sharks，作者 drewdi / stackedlol，
 * MIT 协议，源码 vendor 在 ./vendor/ascii-sharks/，含 LICENSE）。
 * https://github.com/stackedlol/ascii-sharks
 *
 * 只在 bot 落地页挂载：画布铺满落地页底层、pointer-events-none，内容浮在
 * 上层，永不遮挡/拦截输入框与问候标题；离开落地页即 destroy，长对话页不跑。
 * 引擎自带：离屏暂停（IntersectionObserver）、prefers-reduced-motion 时
 * 只画一帧静态图；vendor 版另加 ~30fps 上限与透明舞台（透出主题底色/壁纸）。
 */
import { useEffect, useRef, type CSSProperties } from "react";
import { OceanEngine } from "./vendor/ascii-sharks/engine";

export function AsciiOcean({ theme }: { theme: "dark" | "light" }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<OceanEngine | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // 鲸鲨（贴 TOMO 鲸鱼风）+ 一条小经典鲨；鱼群量按宽度克制，移动端更少。
    const narrow = canvas.clientWidth < 640;
    const engine = new OceanEngine(
      canvas,
      [
        { kind: "whale", size: 0.85 },
        { kind: "classic", size: 0.58 },
      ],
      {
        theme,
        fish: narrow ? 55 : 120,
        pointer: false, // 纯氛围：不吃点击、不惊鱼，输入区零干扰
        clearCentre: true, // 中央椭圆留白，问候标题与输入框下方保持安静
        contain: false,
      },
    );
    engineRef.current = engine;
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
    // 引擎只建一次；主题变化走下面的 setTheme，不重播种。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.setTheme(theme);
  }, [theme]);

  return (
    <>
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="landing-ocean pointer-events-none absolute inset-0 h-full w-full"
        style={{
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          "--ocean-opacity": theme === "dark" ? 0.5 : 0.45,
          opacity: theme === "dark" ? 0.5 : 0.45,
        } as CSSProperties}
      />
      {/* 中央静水池：压一层主题底色渐变，标题/输入框区域更安静（同原仓库 light 页做法） */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 46% 38% at 50% 52%, color-mix(in srgb, var(--bg) 55%, transparent) 0%, color-mix(in srgb, var(--bg) 28%, transparent) 55%, transparent 100%)",
        }}
      />
    </>
  );
}
