# UI 动效资源库（可复用模式清单）

沉淀自 AI TEAM 团队群聊 2026-12-25 的 UI/动效优化。
实现都在 `client/src/motion.css`（零依赖原生 CSS），拷到新项目后在主题 CSS 顶部
`@import "./motion.css";` 即可；颜色只依赖 `--accent / --border / --text / --panel /
--surface-alt / --dim` 主题变量，换项目改变量即可，不绑品牌色。

手法来源：design-aesthetics 审美库（主参考 Linear 深色精密系、副参考 Raycast，
借亮度阶梯/半透明白边/单信号色纪律）+ oil-motion-effect（曲线与工程配方）
+ oil-ui / oil-ux / design-taste-frontend。

## 模式清单（名称 — 一句话 — 类名）

1. **缓动/时长阶梯** — 进场指数减速 `cubic-bezier(0.22,1,0.36,1)`、小件弹性微过冲、退场加速；时长 120/180/260/380ms 四档，全站只用这一套。`--ease-* / --dur-*`
2. **按下微缩** — 按钮 hover 只动底色/字色一件事，按下 `scale(0.94)`（大按钮 0.985），物理感不廉价。`.pressable / .pressable-soft`
3. **消息入场** — 新消息上浮 8px + 轻微去模糊，聊天流有呼吸感不跳。`.anim-msg`
4. **列表 stagger** — 子项用 `--i` 序号错峰 36ms 入场，封顶 10 项防长列表拖尾。`.stagger-in`
5. **菜单弹出** — @ 与 / 菜单从输入框左下角 `scale(0.97)+上浮` 弹出，配 ↑↓/↵/esc 键盘导航与高亮行。`.anim-pop`
6. **抽屉滑入** — 左右抽屉整幅平移入场（定宽内部、零文字挤压），遮罩淡入+微模糊。`.anim-drawer-l/r + .anim-fade`
7. **弹窗 sheet** — 手机底部升起、桌面居中微弹；Esc 关闭、背景滚锁、焦点归还触发元素。`.anim-sheet`（逻辑见 App.tsx `Modal`）
8. **状态圆点脉冲** — 在线/进行中圆点扩散一圈信号环，待接入文字呼吸，状态一眼可读。`.dot-pulse / .breathe`
9. **状态徽章弹跳** — 状态切换时徽章 `scale 0.8→1.12→1` 弹一下（React `key=status` 重触发）。`.anim-badge`
10. **focus 光晕** — 输入框聚焦时深海蓝边框亮起 + 柔和外环过渡，发送按钮随有无内容变信号色。`.focus-glow`
11. **毛玻璃顶栏** — 半透明底 + `blur(14px) saturate(1.3)`，内容滚过时有层次。`.glass`
12. **行 hover 展开操作** — 编辑按钮平时微显，hover/聚焦时滑入全显；触屏自动半显。`.reveal-on-hover`（配 `.group`）
13. **分段控件滑动指示器** — 白色滑块在选项间弹性滑动，`--seg-index/--seg-count` 驱动。`.seg-track / .seg-thumb`
14. **用量条** — 名称/数字/条三件套，宽度 380ms 过渡，等宽数字对齐。`.usage-bar + .tnum`
15. **骨架屏** — 微光扫过的占位块替代「加载中」文字，布局先行。`.skeleton`
16. **kbd 快捷键徽章** — 底边加厚的等宽小键帽，提示 ↵/@//esc。`.kbd`
17. **细滚动条** — 平时隐形、hover 区域显形，不抢视觉。`.slim-scroll / .no-scrollbar`
18. **图标栏 tooltip** — hover 延迟 250ms 浮现标签，避免扫过时闪烁。`.rail-tip[data-tip]`
19. **终端光标** — 信号色块状光标步进闪烁，终端占位也有生命感。`.cursor-blink`
20. **卡片 hover 只亮边** — 任务卡 hover 只提亮边框一件事（审美库纪律：hover 只动一件事）。`.card-hover`
21. **减弱动态配方** — `prefers-reduced-motion` 时剥离位移/缩放/循环，只保留 150ms 淡入淡出。motion.css 末尾媒体查询

## 纪律备忘

- 一个强调色只作信号（focus/激活/在线/用量），状态色只出现在状态信号上。
- 表面靠亮度阶梯分层，边框半透明白两档，不用重阴影堆深度。
- hover 只动一件事；叠满变色+放大+投影+旋转 = 廉价感。
- 数字一律等宽（tnum），终端/路径/用量走 mono。
