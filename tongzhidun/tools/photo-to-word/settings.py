#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""用户偏好：上次样式、各文件夹默认排版。"""

from __future__ import annotations

import json
import sys
from pathlib import Path

from layouts import DEFAULT_LAYOUT_ID, LAYOUT_BY_ID, resolve_layout_id

_SETTINGS_NAME = "photo-to-word-settings.json"


def config_path() -> Path:
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent / _SETTINGS_NAME
    return Path(__file__).resolve().parent / _SETTINGS_NAME


def _normalize_folder_key(folder: Path) -> str:
    return str(folder.resolve()).lower()


def _valid_layout(layout_id: str | None) -> str:
    return resolve_layout_id(layout_id or "")


def load_settings() -> dict:
    path = config_path()
    if not path.is_file():
        return _empty_settings()
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return _empty_settings()
    if not isinstance(data, dict):
        return _empty_settings()
    return {
        "last_layout": _valid_layout(data.get("last_layout")),
        "last_input_dir": data.get("last_input_dir") or "",
        "last_output_path": data.get("last_output_path") or "",
        "folder_layouts": {
            str(k).lower(): _valid_layout(v)
            for k, v in (data.get("folder_layouts") or {}).items()
            if isinstance(v, str)
        },
    }


def _empty_settings() -> dict:
    return {
        "last_layout": DEFAULT_LAYOUT_ID,
        "last_input_dir": "",
        "last_output_path": "",
        "folder_layouts": {},
    }


def save_settings(data: dict) -> None:
    path = config_path()
    payload = {
        "last_layout": _valid_layout(data.get("last_layout")),
        "last_input_dir": data.get("last_input_dir") or "",
        "last_output_path": data.get("last_output_path") or "",
        "folder_layouts": data.get("folder_layouts") or {},
    }
    path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )


def layout_for_folder(folder: Path, settings: dict | None = None) -> str:
    cfg = settings if settings is not None else load_settings()
    key = _normalize_folder_key(folder)
    if key in cfg["folder_layouts"]:
        return cfg["folder_layouts"][key]
    return cfg["last_layout"]


def remember_session(
    input_dir: Path,
    output_file: Path,
    layout_id: str,
) -> None:
    cfg = load_settings()
    key = _normalize_folder_key(input_dir)
    layout_id = _valid_layout(layout_id)
    cfg["last_layout"] = layout_id
    cfg["last_input_dir"] = str(input_dir.resolve())
    cfg["last_output_path"] = str(output_file.resolve())
    cfg["folder_layouts"][key] = layout_id
    save_settings(cfg)


def layout_label(layout_id: str) -> str:
    return LAYOUT_BY_ID[_valid_layout(layout_id)].label
