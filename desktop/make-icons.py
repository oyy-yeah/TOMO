#!/usr/bin/env python3
"""生成 Tauri 桌面端图标（仓库不存二进制，打包前运行）。

复用 windows/make-icon.py 的珍珠轨道画法，输出到 src-tauri/icons/。
用法：python desktop/make-icons.py   （需要 Pillow：pip install pillow）
"""
import importlib.util
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ICONS = os.path.join(HERE, "src-tauri", "icons")


def load_draw():
    path = os.path.join(HERE, "..", "windows", "make-icon.py")
    spec = importlib.util.spec_from_file_location("make_icon", path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod.draw


def main() -> None:
    draw = load_draw()
    os.makedirs(ICONS, exist_ok=True)
    for name, size in [
        ("32x32.png", 32),
        ("128x128.png", 128),
        ("128x128@2x.png", 256),
        ("icon.png", 512),
    ]:
        draw(size).save(os.path.join(ICONS, name), format="PNG")
        print(f"icon written: {name}")
    sizes = [16, 24, 32, 48, 64, 128, 256]
    images = [draw(s) for s in sizes]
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
