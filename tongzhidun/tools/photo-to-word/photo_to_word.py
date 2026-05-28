#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""批量将文件夹内照片按可选样式排版为 Word。"""

from __future__ import annotations

import argparse
import logging
import os
import sys
import tempfile
import threading
import traceback
from pathlib import Path

from docx import Document
from docx.shared import Cm
from PIL import Image, ImageOps, UnidentifiedImageError

from core import MARGIN_CM, PAGE_HEIGHT_CM, PAGE_WIDTH_CM
from layouts import DEFAULT_LAYOUT_ID, LAYOUT_STYLES, get_layout, render_pages, resolve_layout_id
from settings import (
    layout_for_folder,
    layout_label,
    load_settings,
    remember_session,
)

try:
    import pillow_heif

    pillow_heif.register_heif_opener()
    _HEIF_OK = True
except ImportError:
    _HEIF_OK = False

IMAGE_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".jpe",
    ".jfif",
    ".png",
    ".bmp",
    ".webp",
    ".gif",
    ".tif",
    ".tiff",
    ".heic",
    ".heif",
}

_log_path: Path | None = None


def setup_logging() -> Path:
    global _log_path
    log_dir = Path(os.environ.get("TEMP", "."))
    _log_path = log_dir / "photo-to-word.log"
    logging.basicConfig(
        filename=str(_log_path),
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        encoding="utf-8",
        force=True,
    )
    return _log_path


def log_info(msg: str) -> None:
    logging.info(msg)


def log_exception(msg: str) -> None:
    logging.error("%s\n%s", msg, traceback.format_exc())


def collect_images(
    folder: Path,
    *,
    recursive: bool = True,
    exclude: Path | None = None,
) -> list[Path]:
    exclude_resolved = exclude.resolve() if exclude else None
    iterator = folder.rglob("*") if recursive else folder.iterdir()
    files: list[Path] = []
    for p in iterator:
        if not p.is_file():
            continue
        if p.suffix.lower() not in IMAGE_EXTENSIONS:
            continue
        try:
            if exclude_resolved and p.resolve() == exclude_resolved:
                continue
        except OSError:
            pass
        files.append(p)
    return sorted(files, key=lambda p: (str(p.parent).lower(), p.name.lower()))


def prepare_image_for_word(src: Path, cache_dir: Path) -> Path:
    safe_name = f"{abs(hash(src.resolve())) & 0xFFFFFFFF:08x}.jpg"
    dest = cache_dir / safe_name
    with Image.open(src) as img:
        img = ImageOps.exif_transpose(img)
        if img.mode in ("RGBA", "LA"):
            background = Image.new("RGB", img.size, (255, 255, 255))
            background.paste(img, mask=img.split()[-1])
            img = background
        elif img.mode != "RGB":
            img = img.convert("RGB")
        img.save(dest, "JPEG", quality=90, optimize=True)
    return dest


def build_document(
    image_paths: list[Path],
    output: Path,
    layout_id: str,
) -> int:
    if not image_paths:
        hint = "请确认：\n1. 文件夹里有 jpg/png 等图片\n2. 若在子文件夹里，程序已支持自动扫描\n"
        if not _HEIF_OK:
            hint += "3. iPhone 的 .heic 需安装 pillow-heif（开发版已包含）\n"
        raise ValueError("没有找到可用的图片文件。\n\n" + hint)

    layout_id = resolve_layout_id(layout_id)
    get_layout(layout_id)
    failed: list[str] = []
    ready: list[Path] = []

    with tempfile.TemporaryDirectory(prefix="photo2word_") as tmp:
        cache = Path(tmp)
        for src in image_paths:
            try:
                ready.append(prepare_image_for_word(src, cache))
                log_info(f"OK {src}")
            except (UnidentifiedImageError, OSError, ValueError) as exc:
                failed.append(f"{src.name}: {exc}")
                log_exception(f"跳过 {src}")

        if not ready:
            detail = "\n".join(failed[:8])
            if len(failed) > 8:
                detail += f"\n… 另有 {len(failed) - 8} 个"
            raise ValueError(
                "所有图片都无法读取，请检查文件是否损坏或格式不支持。\n\n" + detail
            )

        doc = Document()
        section = doc.sections[0]
        section.page_width = Cm(PAGE_WIDTH_CM)
        section.page_height = Cm(PAGE_HEIGHT_CM)
        section.left_margin = Cm(MARGIN_CM)
        section.right_margin = Cm(MARGIN_CM)
        section.top_margin = Cm(MARGIN_CM)
        section.bottom_margin = Cm(MARGIN_CM)

        log_info(f"排版样式: {layout_id}")
        render_pages(doc, ready, layout_id)

        output.parent.mkdir(parents=True, exist_ok=True)
        tmp_out = output.with_suffix(output.suffix + ".tmp")
        try:
            doc.save(str(tmp_out))
            tmp_out.replace(output)
        except PermissionError as exc:
            raise PermissionError(
                f"无法写入文件（可能正在被 Word 打开）：\n{output}\n\n请先关闭该文档后重试。"
            ) from exc
        finally:
            if tmp_out.exists():
                try:
                    tmp_out.unlink()
                except OSError:
                    pass

    if failed:
        log_info(f"部分跳过 {len(failed)} 张，成功 {len(ready)} 张")

    return len(ready)


def run_batch(
    input_dir: Path,
    output_file: Path,
    layout_id: str | None = None,
) -> tuple[int, Path]:
    if layout_id is None:
        layout_id = layout_for_folder(input_dir)
    log_info(f"输入: {input_dir}  输出: {output_file}  样式: {layout_id}")
    images = collect_images(input_dir, recursive=True, exclude=output_file)
    log_info(f"扫描到 {len(images)} 个图片文件")
    count = build_document(images, output_file, layout_id)
    remember_session(input_dir, output_file, layout_id)
    return count, output_file.resolve()


def default_output(input_dir: Path) -> Path:
    return input_dir / "照片排版.docx"


def layout_choices() -> list[tuple[str, str]]:
    return [(s.id, s.label) for s in LAYOUT_STYLES]


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="将文件夹内照片按样式排版为 Word。")
    parser.add_argument("-i", "--input", type=Path, help="照片所在文件夹")
    parser.add_argument("-o", "--output", type=Path, help="输出 docx 路径")
    parser.add_argument(
        "--layout",
        default=None,
        choices=[s.id for s in LAYOUT_STYLES],
        help="排版样式 ID（省略则使用上次/该文件夹记住的样式）",
    )
    parser.add_argument("--gui", action="store_true", help="打开图形界面")
    return parser.parse_args(argv)


def _draw_layout_preview(canvas, layout_id: str) -> None:
    canvas.delete("all")
    w = int(canvas.winfo_width() or 200)
    h = int(canvas.winfo_height() or 260)
    pad = 8
    canvas.create_rectangle(pad, pad, w - pad, h - pad, outline="#999", width=1)
    style = get_layout(layout_id)
    for rect in style.preview_rects:
        x1 = pad + rect[0] * (w - 2 * pad)
        y1 = pad + rect[1] * (h - 2 * pad)
        x2 = x1 + rect[2] * (w - 2 * pad)
        y2 = y1 + rect[3] * (h - 2 * pad)
        canvas.create_rectangle(x1, y1, x2, y2, fill="#4a90d9", outline="#2c5f8a", width=1)


def _apply_layout_to_combo(combo, layout_label_var: "tk.StringVar", layout_id: str) -> str:
    layout_id = resolve_layout_id(layout_id)
    label = layout_label(layout_id)
    layout_label_var.set(label)
    try:
        idx = [s.label for s in LAYOUT_STYLES].index(label)
        combo.current(idx)
    except ValueError:
        combo.current(0)
    return layout_id


def _layout_id_from_combo(combo) -> str:
    return resolve_layout_id(combo.get())


def launch_gui() -> int:
    setup_logging()
    try:
        import tkinter as tk
        from tkinter import filedialog, messagebox, ttk
    except ImportError:
        print("当前环境不支持图形界面，请使用命令行参数。", file=sys.stderr)
        return 1

    saved = load_settings()

    root = tk.Tk()
    root.title("照片排版至 Word")
    root.resizable(False, False)
    root.geometry("720x500")

    input_var = tk.StringVar()
    output_var = tk.StringVar()
    layout_label_var = tk.StringVar(value=layout_label(saved["last_layout"]))
    per_page_var = tk.StringVar()
    hint_var = tk.StringVar(value=get_layout(saved["last_layout"]).hint)
    status_var = tk.StringVar(
        value="请先选排版样式（不是固定每页2张）再点生成"
    )

    def on_layout_change(_event=None) -> None:
        lid = _layout_id_from_combo(layout_combo)
        style = get_layout(lid)
        per_page_var.set(f"当前样式：{style.label}  →  每页 {style.per_page} 张")
        extra = ""
        inp = input_var.get().strip()
        if inp and Path(inp).is_dir():
            extra = " · 生成后记住此文件夹样式"
        hint_var.set(style.hint + extra)
        _draw_layout_preview(preview_canvas, lid)

    def apply_folder_layout(folder: Path) -> None:
        lid = layout_for_folder(folder)
        _apply_layout_to_combo(layout_combo, layout_label_var, lid)
        on_layout_change()

    def browse_input() -> None:
        initial = input_var.get().strip() or saved["last_input_dir"]
        path = filedialog.askdirectory(
            title="选择照片文件夹",
            initialdir=initial if initial and Path(initial).is_dir() else None,
        )
        if path:
            folder = Path(path)
            input_var.set(path)
            output_var.set(str(default_output(folder)))
            apply_folder_layout(folder)

    def browse_output() -> None:
        path = filedialog.asksaveasfilename(
            title="保存 Word 文件",
            defaultextension=".docx",
            filetypes=[("Word 文档", "*.docx")],
            initialfile="照片排版.docx",
        )
        if path:
            output_var.set(path)

    def set_busy(busy: bool) -> None:
        state = "disabled" if busy else "normal"
        btn_generate.config(state=state)
        btn_input.config(state=state)
        btn_output.config(state=state)
        layout_combo.config(state="readonly" if not busy else "disabled")

    def on_done(count: int, out: Path, err: str | None) -> None:
        set_busy(False)
        log_path = _log_path or setup_logging()
        if err:
            status_var.set("生成失败")
            messagebox.showerror("生成失败", f"{err}\n\n详细日志：\n{log_path}")
            return
        style = get_layout(_layout_id_from_combo(layout_combo))
        status_var.set(f"完成：{count} 张 · 每页 {style.per_page} 张")
        messagebox.showinfo(
            "完成",
            f"已生成 Word。\n\n样式：{style.label}\n每页：{style.per_page} 张\n共：{count} 张图片\n\n{out}",
        )

    def generate() -> None:
        inp = input_var.get().strip()
        out = output_var.get().strip()
        if not inp:
            messagebox.showwarning("提示", "请先选择照片文件夹。")
            return
        input_dir = Path(inp)
        if not input_dir.is_dir():
            messagebox.showerror("错误", f"文件夹不存在：\n{input_dir}")
            return
        if not out:
            out = str(default_output(input_dir))
            output_var.set(out)
        output_file = Path(out)
        if output_file.suffix.lower() != ".docx":
            output_file = output_file.with_suffix(".docx")
            output_var.set(str(output_file))

        layout_id = _layout_id_from_combo(layout_combo)
        style = get_layout(layout_id)
        set_busy(True)
        status_var.set(f"正在生成：{style.label}（每页 {style.per_page} 张）…")

        def worker() -> None:
            try:
                count, path = run_batch(input_dir, output_file, layout_id)
                root.after(0, lambda: on_done(count, path, None))
            except Exception as exc:  # noqa: BLE001
                log_exception("生成失败")
                root.after(0, lambda: on_done(0, output_file, str(exc)))

        threading.Thread(target=worker, daemon=True).start()

    main = ttk.Frame(root, padding=12)
    main.pack(fill="both", expand=True)

    left = ttk.Frame(main)
    left.grid(row=0, column=0, sticky="nw")

    pad = {"padx": 6, "pady": 4}
    ttk.Label(left, text="照片文件夹：").grid(row=0, column=0, sticky="w")
    ttk.Entry(left, textvariable=input_var, width=36).grid(row=0, column=1, **pad)
    btn_input = ttk.Button(left, text="浏览…", command=browse_input)
    btn_input.grid(row=0, column=2)

    ttk.Label(left, text="输出文件：").grid(row=1, column=0, sticky="w")
    ttk.Entry(left, textvariable=output_var, width=36).grid(row=1, column=1, **pad)
    btn_output = ttk.Button(left, text="另存为…", command=browse_output)
    btn_output.grid(row=1, column=2)

    ttk.Label(left, text="排版样式：").grid(row=2, column=0, sticky="w")
    layout_combo = ttk.Combobox(
        left,
        textvariable=layout_label_var,
        values=[s.label for s in LAYOUT_STYLES],
        state="readonly",
        width=33,
    )
    layout_combo.grid(row=2, column=1, columnspan=2, sticky="w", **pad)
    layout_combo.bind("<<ComboboxSelected>>", on_layout_change)

    quick = ttk.LabelFrame(left, text="快捷选每页张数", padding=6)
    quick.grid(row=3, column=0, columnspan=3, sticky="ew", pady=6)

    quick_map = [
        ("1张", "one_full"),
        ("2张", "two_vertical"),
        ("4张", "four_grid"),
        ("6张", "six_grid"),
        ("9张", "nine_grid"),
    ]

    def pick_layout(layout_id: str) -> None:
        _apply_layout_to_combo(layout_combo, layout_label_var, layout_id)
        on_layout_change()

    for col, (text, lid) in enumerate(quick_map):
        ttk.Button(quick, text=text, width=6, command=lambda i=lid: pick_layout(i)).grid(
            row=0, column=col, padx=3
        )

    ttk.Label(
        left, textvariable=per_page_var, foreground="#0066aa", font=("Microsoft YaHei UI", 9, "bold")
    ).grid(row=4, column=0, columnspan=3, sticky="w")

    ttk.Label(left, textvariable=hint_var, foreground="#555", wraplength=360).grid(
        row=5, column=0, columnspan=3, sticky="w", pady=(0, 6)
    )

    btn_generate = ttk.Button(left, text="生成 Word", command=generate)
    btn_generate.grid(row=6, column=0, columnspan=3, pady=8)

    ttk.Label(left, textvariable=status_var, wraplength=360).grid(
        row=7, column=0, columnspan=3, sticky="w"
    )

    right = ttk.LabelFrame(main, text="版式预览（A4 示意）", padding=8)
    right.grid(row=0, column=1, padx=(16, 0), sticky="n")
    preview_canvas = tk.Canvas(right, width=200, height=280, bg="white", highlightthickness=0)
    preview_canvas.pack()

    def init_from_settings() -> None:
        if saved["last_input_dir"] and Path(saved["last_input_dir"]).is_dir():
            input_var.set(saved["last_input_dir"])
            if saved["last_output_path"]:
                output_var.set(saved["last_output_path"])
            else:
                output_var.set(str(default_output(Path(saved["last_input_dir"]))))
            apply_folder_layout(Path(saved["last_input_dir"]))
        else:
            _apply_layout_to_combo(layout_combo, layout_label_var, saved["last_layout"])
            on_layout_change()

    init_from_settings()
    root.mainloop()
    return 0


def main(argv: list[str] | None = None) -> int:
    setup_logging()
    args = parse_args(argv)

    use_gui = args.gui or (args.input is None and len(sys.argv) <= 1)
    if use_gui:
        return launch_gui()

    if not args.input:
        print("请指定 --input，或直接双击 exe。", file=sys.stderr)
        return 1

    input_dir = args.input.resolve()
    output_file = args.output.resolve() if args.output else default_output(input_dir)

    if not input_dir.is_dir():
        print(f"错误：文件夹不存在 → {input_dir}", file=sys.stderr)
        return 1

    layout_id = args.layout
    if layout_id is None:
        layout_id = layout_for_folder(input_dir)

    try:
        count, out = run_batch(input_dir, output_file, layout_id)
    except Exception as exc:  # noqa: BLE001
        log_exception("CLI 失败")
        print(f"错误：{exc}", file=sys.stderr)
        if _log_path:
            print(f"日志：{_log_path}", file=sys.stderr)
        return 1

    print(f"完成：{count} 张 · 样式 {args.layout} → {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
