#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""页面尺寸与图片处理共用逻辑。"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageOps

PAGE_WIDTH_CM = 21.0
PAGE_HEIGHT_CM = 29.7
# 页边距略缩小，留给图片更多可排版区域
MARGIN_CM = 1.5
CONTENT_WIDTH_CM = PAGE_WIDTH_CM - 2 * MARGIN_CM
CONTENT_HEIGHT_CM = PAGE_HEIGHT_CM - 2 * MARGIN_CM

# 格内留白（cm），尽量小以贴近「铺满」
INSET_CM = 0.05


def fit_size(
    width_px: int,
    height_px: int,
    max_w_cm: float,
    max_h_cm: float,
) -> tuple[float, float]:
    """等比缩放，在格子内尽可能放大（contain，不裁切）。"""
    if width_px <= 0 or height_px <= 0:
        return max_w_cm, max_h_cm
    aspect = width_px / height_px
    box_aspect = max_w_cm / max_h_cm
    if aspect >= box_aspect:
        w = max_w_cm
        h = w / aspect
    else:
        h = max_h_cm
        w = h * aspect
    return w, h


def usable_box(max_w_cm: float, max_h_cm: float) -> tuple[float, float]:
    """可用排版区域（扣除极小内边距）。"""
    return max(max_w_cm - 2 * INSET_CM, 0.1), max(max_h_cm - 2 * INSET_CM, 0.1)


def load_image_size(path: Path) -> tuple[int, int]:
    with Image.open(path) as img:
        img = ImageOps.exif_transpose(img)
        return img.size
