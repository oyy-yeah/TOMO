#!/usr/bin/env python3
"""生成 TOMO 珍珠轨道图标 icon.ico（CI 打包时运行，仓库不存二进制）。

画法与安卓自适应图标一致：炭黑底、中央大珍珠、倾斜细轨道环、三颗小珍珠。
用法：python windows/make-icon.py [输出路径，默认 windows/TOMO/icon.ico]
需要 Pillow：pip install pillow
"""
import math
import os
import sys

from PIL import Image, ImageDraw

BG = (8, 9, 12, 255)
PEARL = (237, 228, 214, 255)
PEARL_LIGHT = (245, 240, 232, 255)
RING = (216, 207, 192, 255)


def draw(size: int) -> Image.Image:
    scale = 4  # 超采样抗锯齿
    s = size * scale
    img = Image.new("RGBA", (s, s), BG)
    d = ImageDraw.Draw(img)
    cx = cy = s / 2

    # 轨道环：倾斜椭圆，逐段画线
    rx, ry = s * 0.37, s * 0.14
    tilt = math.radians(-18)
    points = []
    for deg in range(0, 361, 2):
        t = math.radians(deg)
        x, y = rx * math.cos(t), ry * math.sin(t)
        points.append((cx + x * math.cos(tilt) - y * math.sin(tilt),
                       cy + x * math.sin(tilt) + y * math.cos(tilt)))
    d.line(points, fill=RING, width=max(2, int(s * 0.018)))

    # 轨道上的小珍珠
    for deg, r in ((0, 0.037), (200, 0.028), (320, 0.023)):
        t = math.radians(deg)
        x, y = rx * math.cos(t), ry * math.sin(t)
        px = cx + x * math.cos(tilt) - y * math.sin(tilt)
        py = cy + x * math.sin(tilt) + y * math.cos(tilt)
        pr = s * r
        d.ellipse([px - pr, py - pr, px + pr, py + pr], fill=PEARL_LIGHT)

    # 中央大珍珠 + 高光
    pr = s * 0.148
    d.ellipse([cx - pr, cy - pr, cx + pr, cy + pr], fill=PEARL)
    hr = s * 0.046
    hx, hy = cx - pr * 0.38, cy - pr * 0.44
    d.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=(255, 255, 255, 255))

    return img.resize((size, size), Image.LANCZOS)


def main() -> None:
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(
        os.path.dirname(os.path.abspath(__file__)), "TOMO", "icon.ico")
    sizes = [16, 24, 32, 48, 64, 128, 256]
    images = [draw(s) for s in sizes]
    # bitmap_format="bmp"：小尺寸写 BMP 条目而非 PNG，
    # NSIS 图标加载器不认全 PNG 的 ico（打包直接报错）
    images[-1].save(out, format="ICO",
                    sizes=[(s, s) for s in sizes],
                    append_images=images[:-1],
                    bitmap_format="bmp")
    print(f"icon written: {out}")


if __name__ == "__main__":
    main()
