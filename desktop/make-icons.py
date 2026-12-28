#!/usr/bin/env python3
"""生成 Tauri 桌面端图标：直接缩放原图珍珠轨道 PNG，不重画。

原图不存仓库（.gitignore 排除），打包前把原图放成下面任一位置，
或把路径作为参数传入：
  python desktop/make-icons.py [原图PNG路径]
默认查找顺序：
  desktop/tomo-icon-1024.png
  desktop/TOMO图标.png
  android/app/src/main/ic_launcher-playstore.png（Android Studio 由原图生成的 512 图）
输出到 src-tauri/icons/。需要 Pillow：pip install pillow
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ICONS = os.path.join(HERE, "src-tauri", "icons")
CANDIDATES = [
    os.path.join(HERE, "tomo-icon-1024.png"),
    os.path.join(HERE, "TOMO图标.png"),
    os.path.join(HERE, "..", "android", "app", "src", "main",
                 "ic_launcher-playstore.png"),
]


def find_source(argv):
    if len(argv) > 1:
        path = os.path.abspath(argv[1])
        if not os.path.isfile(path):
            raise SystemExit(f"原图不存在：{path}")
        return path
    for path in CANDIDATES:
        if os.path.isfile(path):
            return path
    raise SystemExit(
        "找不到原图。把珍珠轨道原图复制为 desktop/tomo-icon-1024.png，"
        "或运行：python make-icons.py <原图PNG路径>"
    )


def load_square(path):
    img = Image.open(path).convert("RGBA")
    w, h = img.size
    if w != h:  # 非正方形时居中裁成正方形，不拉伸
        side = min(w, h)
        img = img.crop(((w - side) // 2, (h - side) // 2,
                        (w + side) // 2, (h + side) // 2))
    return img


def main() -> None:
    src = find_source(sys.argv)
    base = load_square(src)
    print(f"source: {src} ({base.size[0]}x{base.size[1]})")
    os.makedirs(ICONS, exist_ok=True)
    for name, size in [
        ("32x32.png", 32),
        ("128x128.png", 128),
        ("128x128@2x.png", 256),
        ("icon.png", 512),
    ]:
        base.resize((size, size), Image.LANCZOS).save(
            os.path.join(ICONS, name), format="PNG")
        print(f"icon written: {name}")
    sizes = [16, 24, 32, 48, 64, 128, 256]
    images = [base.resize((s, s), Image.LANCZOS) for s in sizes]
    # bitmap_format="bmp"：NSIS 图标加载器不认全 PNG 的 ico
    images[-1].save(
        os.path.join(ICONS, "icon.ico"),
        format="ICO",
        sizes=[(s, s) for s in sizes],
        append_images=images[:-1],
        bitmap_format="bmp",
    )
    print("icon written: icon.ico")


if __name__ == "__main__":
    sys.exit(main())
