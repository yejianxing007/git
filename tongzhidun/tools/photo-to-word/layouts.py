#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""页面排版样式定义与渲染。"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from docx import Document
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_ROW_HEIGHT_RULE, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt

from core import (
    CONTENT_HEIGHT_CM,
    CONTENT_WIDTH_CM,
    INSET_CM,
    fit_size,
    load_image_size,
    usable_box,
)

# 格子之间的缝隙（cm）
CELL_GAP_CM = 0.06


@dataclass(frozen=True)
class LayoutStyle:
    id: str
    label: str
    hint: str
    per_page: int
    preview_rects: tuple[tuple[float, float, float, float], ...]


def _zero_cell_margins(cell) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = OxmlElement("w:tcMar")
    for side in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{side}")
        el.set(qn("w:w"), "0")
        el.set(qn("w:type"), "dxa")
        tc_mar.append(el)
    tc_pr.append(tc_mar)


def _prepare_cell(cell) -> None:
    _zero_cell_margins(cell)
    cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER


def _clear_paragraph_spacing(paragraph) -> None:
    pf = paragraph.paragraph_format
    pf.space_before = Pt(0)
    pf.space_after = Pt(0)
    pf.line_spacing = 1.0


def _insert_image_in_cell(cell, image_path, box_w_cm: float, box_h_cm: float) -> None:
    max_w, max_h = usable_box(box_w_cm, box_h_cm)
    w_px, h_px = load_image_size(image_path)
    w_cm, h_cm = fit_size(w_px, h_px, max_w, max_h)
    para = cell.paragraphs[0]
    _clear_paragraph_spacing(para)
    para.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = para.add_run()
    run.add_picture(str(image_path), width=Cm(w_cm), height=Cm(h_cm))


def _set_row_height(row, height_cm: float) -> None:
    row.height = Cm(height_cm)
    row.height_rule = WD_ROW_HEIGHT_RULE.EXACTLY


def _set_table_layout(table, total_width_cm: float, col_widths_cm: list[float]) -> None:
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.width = Cm(total_width_cm)
    for col, w_cm in zip(table.columns, col_widths_cm):
        col.width = Cm(w_cm)


def _render_grid(doc: Document, images: list, rows: int, cols: int) -> None:
    gap = CELL_GAP_CM
    cell_w = (CONTENT_WIDTH_CM - (cols - 1) * gap) / cols
    cell_h = (CONTENT_HEIGHT_CM - (rows - 1) * gap) / rows
    col_widths = [cell_w] * cols

    table = doc.add_table(rows=rows, cols=cols)
    _set_table_layout(table, CONTENT_WIDTH_CM, col_widths)

    for r in range(rows):
        _set_row_height(table.rows[r], cell_h)

    idx = 0
    for r in range(rows):
        for c in range(cols):
            cell = table.rows[r].cells[c]
            _prepare_cell(cell)
            if idx < len(images):
                _insert_image_in_cell(cell, images[idx], cell_w, cell_h)
            idx += 1


def _render_two_vertical(doc: Document, images: list) -> None:
    gap = CELL_GAP_CM
    row_h = (CONTENT_HEIGHT_CM - gap) / 2
    table = doc.add_table(rows=len(images), cols=1)
    _set_table_layout(table, CONTENT_WIDTH_CM, [CONTENT_WIDTH_CM])
    for i, img in enumerate(images):
        _set_row_height(table.rows[i], row_h)
        cell = table.rows[i].cells[0]
        _prepare_cell(cell)
        _insert_image_in_cell(cell, img, CONTENT_WIDTH_CM, row_h)


def _render_one_full(doc: Document, images: list) -> None:
    table = doc.add_table(rows=1, cols=1)
    _set_table_layout(table, CONTENT_WIDTH_CM, [CONTENT_WIDTH_CM])
    _set_row_height(table.rows[0], CONTENT_HEIGHT_CM)
    cell = table.rows[0].cells[0]
    _prepare_cell(cell)
    _insert_image_in_cell(
        cell, images[0], CONTENT_WIDTH_CM, CONTENT_HEIGHT_CM
    )


def _render_big_top_two_bottom(doc: Document, images: list) -> None:
    gap = CELL_GAP_CM
    top_h = (CONTENT_HEIGHT_CM - gap) * 0.58
    bot_h = (CONTENT_HEIGHT_CM - gap) * 0.42
    half_w = (CONTENT_WIDTH_CM - gap) / 2

    table = doc.add_table(rows=2, cols=2)
    _set_table_layout(table, CONTENT_WIDTH_CM, [half_w, half_w])
    _set_row_height(table.rows[0], top_h)
    _set_row_height(table.rows[1], bot_h)

    top = table.rows[0].cells[0].merge(table.rows[0].cells[1])
    _prepare_cell(top)
    _insert_image_in_cell(top, images[0], CONTENT_WIDTH_CM, top_h)

    for col, img in enumerate(images[1:3]):
        cell = table.rows[1].cells[col]
        _prepare_cell(cell)
        _insert_image_in_cell(cell, img, half_w, bot_h)


def _render_two_top_big_bottom(doc: Document, images: list) -> None:
    gap = CELL_GAP_CM
    top_h = (CONTENT_HEIGHT_CM - gap) * 0.42
    bot_h = (CONTENT_HEIGHT_CM - gap) * 0.58
    half_w = (CONTENT_WIDTH_CM - gap) / 2

    table = doc.add_table(rows=2, cols=2)
    _set_table_layout(table, CONTENT_WIDTH_CM, [half_w, half_w])
    _set_row_height(table.rows[0], top_h)
    _set_row_height(table.rows[1], bot_h)

    for col, img in enumerate(images[:2]):
        cell = table.rows[0].cells[col]
        _prepare_cell(cell)
        _insert_image_in_cell(cell, img, half_w, top_h)

    bottom = table.rows[1].cells[0].merge(table.rows[1].cells[1])
    _prepare_cell(bottom)
    _insert_image_in_cell(bottom, images[2], CONTENT_WIDTH_CM, bot_h)


def _render_left_big_right_two(doc: Document, images: list) -> None:
    gap = CELL_GAP_CM
    left_w = (CONTENT_WIDTH_CM - gap) * 0.55
    right_w = (CONTENT_WIDTH_CM - gap) * 0.45
    slot_h = (CONTENT_HEIGHT_CM - gap) / 2

    table = doc.add_table(rows=2, cols=2)
    _set_table_layout(table, CONTENT_WIDTH_CM, [left_w, right_w])
    _set_row_height(table.rows[0], slot_h)
    _set_row_height(table.rows[1], slot_h)

    left = table.rows[0].cells[0].merge(table.rows[1].cells[0])
    _prepare_cell(left)
    _insert_image_in_cell(left, images[0], left_w, CONTENT_HEIGHT_CM)

    for row, img in enumerate(images[1:3]):
        cell = table.rows[row].cells[1]
        _prepare_cell(cell)
        _insert_image_in_cell(cell, img, right_w, slot_h)


_RENDERERS: dict[str, Callable[[Document, list], None]] = {
    "one_full": _render_one_full,
    "two_vertical": _render_two_vertical,
    "two_horizontal": lambda d, imgs: _render_grid(d, imgs, 1, 2),
    "four_grid": lambda d, imgs: _render_grid(d, imgs, 2, 2),
    "six_grid": lambda d, imgs: _render_grid(d, imgs, 2, 3),
    "nine_grid": lambda d, imgs: _render_grid(d, imgs, 3, 3),
    "big_top_two_bottom": _render_big_top_two_bottom,
    "two_top_big_bottom": _render_two_top_big_bottom,
    "left_big_right_two": _render_left_big_right_two,
}


LAYOUT_STYLES: tuple[LayoutStyle, ...] = (
    LayoutStyle(
        "two_vertical",
        "每页 2 张 · 上下排列",
        "竖向相册，铺满半页",
        2,
        ((0.02, 0.02, 0.96, 0.47), (0.02, 0.51, 0.96, 0.47)),
    ),
    LayoutStyle(
        "two_horizontal",
        "每页 2 张 · 左右并列",
        "横图左右铺满",
        2,
        ((0.02, 0.05, 0.48, 0.90), (0.50, 0.05, 0.48, 0.90)),
    ),
    LayoutStyle(
        "four_grid",
        "每页 4 张 · 田字格",
        "2×2 铺满页面",
        4,
        (
            (0.02, 0.02, 0.47, 0.47),
            (0.51, 0.02, 0.47, 0.47),
            (0.02, 0.51, 0.47, 0.47),
            (0.51, 0.51, 0.47, 0.47),
        ),
    ),
    LayoutStyle(
        "six_grid",
        "每页 6 张 · 两行三列",
        "6 格均匀铺满",
        6,
        tuple(
            (0.02 + (i % 3) * 0.33, 0.02 + (i // 3) * 0.49, 0.31, 0.47)
            for i in range(6)
        ),
    ),
    LayoutStyle(
        "nine_grid",
        "每页 9 张 · 九宫格",
        "9 格均匀铺满",
        9,
        tuple(
            (0.02 + (i % 3) * 0.33, 0.02 + (i // 3) * 0.33, 0.31, 0.31)
            for i in range(9)
        ),
    ),
    LayoutStyle(
        "one_full",
        "每页 1 张 · 大图居中",
        "单张铺满可排版区域",
        1,
        ((0.02, 0.02, 0.96, 0.96),),
    ),
    LayoutStyle(
        "big_top_two_bottom",
        "每页 3 张 · 上大下二",
        "主图区 + 两张辅图铺满",
        3,
        ((0.02, 0.02, 0.96, 0.54), (0.02, 0.58, 0.47, 0.40), (0.51, 0.58, 0.47, 0.40)),
    ),
    LayoutStyle(
        "two_top_big_bottom",
        "每页 3 张 · 上二下大",
        "上二小图 + 下方主图铺满",
        3,
        ((0.02, 0.02, 0.47, 0.40), (0.51, 0.02, 0.47, 0.40), (0.02, 0.44, 0.96, 0.54)),
    ),
    LayoutStyle(
        "left_big_right_two",
        "每页 3 张 · 左大右二",
        "左侧主图区铺满",
        3,
        ((0.02, 0.02, 0.53, 0.96), (0.57, 0.02, 0.41, 0.47), (0.57, 0.51, 0.41, 0.47)),
    ),
)

LAYOUT_BY_ID: dict[str, LayoutStyle] = {s.id: s for s in LAYOUT_STYLES}
DEFAULT_LAYOUT_ID = "two_vertical"


def resolve_layout_id(value: str) -> str:
    v = (value or "").strip()
    if v in LAYOUT_BY_ID:
        return v
    for style in LAYOUT_STYLES:
        if v == style.label:
            return style.id
    return DEFAULT_LAYOUT_ID


def get_layout(layout_id: str) -> LayoutStyle:
    return LAYOUT_BY_ID[resolve_layout_id(layout_id)]


def render_pages(doc: Document, image_paths: list, layout_id: str) -> None:
    style = get_layout(layout_id)
    renderer = _RENDERERS[style.id]
    per_page = style.per_page
    total = len(image_paths)

    for start in range(0, total, per_page):
        batch = image_paths[start : start + per_page]
        renderer(doc, batch)
        if start + per_page < total:
            doc.add_page_break()
