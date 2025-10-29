#!/usr/bin/env python3
# -*- coding: utf-8 -*-

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

APP_BUNDLE_NAMES = [
    "Android Studio.app",
    "Android Studio Beta.app",
    "Android Studio Preview.app",
]

# 任意含 /icons/ 的资源都抓
def is_icon_path(name: str, formats: set[str]) -> bool:
    low = name.lower()
    if "/icons/" not in low:
        return False
    return any(low.endswith(f".{ext}") for ext in formats)

def log(msg: str):
    print(msg, flush=True)

def run(cmd):
    try:
        out = subprocess.check_output(cmd, text=True)
        return out.strip()
    except Exception:
        return ""

def find_android_studio_apps() -> list[Path]:
    results: set[Path] = set()
    # Spotlight 先找 Bundle ID
    spot = run(["mdfind", 'kMDItemCFBundleIdentifier=="com.google.android.studio"'])
    for line in spot.splitlines():
        p = Path(line.strip())
        if p.suffix == ".app" and p.exists():
            results.add(p)
    # 常见目录兜底
    for base in (Path("/Applications"), Path.home() / "Applications"):
        for name in APP_BUNDLE_NAMES:
            p = base / name
            if p.exists():
                results.add(p)
    return sorted(results)

def safe_extract_member(zf: ZipFile, member: str, dest_root: Path):
    # 规避 zip-slip
    clean = []
    for part in Path(member).parts:
        if part in ("", ".", "/"):
            continue
        if part == "..":
            continue
        clean.append(part)
    rel = Path(*clean)
    target = dest_root / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    with zf.open(member) as src, open(target, "wb") as dst:
        shutil.copyfileobj(src, dst)
    return rel.as_posix()

def copy_inline_icons(base: Path, out_root: Path, formats: set[str]) -> list[str]:
    copied = []
    for p in base.rglob("*"):
        if not p.is_file():
            continue
        low = str(p).lower()
        if "/icons/" not in low:
            continue
        if not any(low.endswith(f".{ext}") for ext in formats):
            continue
        rel = p.relative_to(base)
        dest = out_root / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        try:
            shutil.copy2(p, dest)
            copied.append(rel.as_posix())
        except Exception as e:
            log(f"[WARN] 复制失败: {p} -> {e}")
    return copied

def scan_jar(jar_path: Path, out_root: Path, formats: set[str]) -> list[str]:
    hits = []
    try:
        with ZipFile(jar_path) as zf:
            for name in zf.namelist():
                if is_icon_path(name, formats):
                    rel = safe_extract_member(zf, name, out_root)
                    hits.append(rel)
    except Exception as e:
        log(f"[WARN] 读取 jar 失败: {jar_path} -> {e}")
    return hits

def build_filetype_mapping(extracted_rel_paths: list[str]) -> dict:
    """
    从提取路径中推断 filetype 映射：
    仅收集形如 */icons/fileTypes/<name>.<ext>
    """
    mapping = {}
    for rel in extracted_rel_paths:
        low = rel.lower()
        if "/icons/filetypes/" in low:
            name = Path(rel).stem.lower()
            mapping.setdefault(name, rel)
    return mapping

def main():
    parser = argparse.ArgumentParser(description="Extract ALL icons under /icons/ from Android Studio (IntelliJ) jars and filesystem.")
    parser.add_argument("--out", required=True, help="Output directory")
    parser.add_argument("--formats", nargs="+", default=["svg", "png"], help="Icon formats (default: svg png)")
    parser.add_argument("--debug", action="store_true", help="Print per-JAR hit counts")
    args = parser.parse_args()

    out_root = Path(args.out).expanduser().resolve()
    formats = set(ext.lower().lstrip(".") for ext in args.formats)

    apps = find_android_studio_apps()
    if not apps:
        log("未找到 Android Studio.app（检查是否安装在非常规路径或名称不同）。")
        sys.exit(1)

    log("找到 Android Studio 安装：")
    for app in apps:
        log(f" - {app}")

    grand_total = 0
    for app in apps:
        base = app / "Contents"
        if not base.exists():
            continue
        app_out = out_root / app.stem.replace(" ", "_")
        app_out.mkdir(parents=True, exist_ok=True)

        all_rel: list[str] = []

        # 1) JAR 扫描
        per_jar_counts = []
        jars = list(base.rglob("*.jar"))
        for jar in jars:
            hits = scan_jar(jar, app_out, formats)
            if args.debug and hits:
                per_jar_counts.append((jar, len(hits)))
            all_rel.extend(hits)

        if args.debug and per_jar_counts:
            per_jar_counts.sort(key=lambda x: x[1], reverse=True)
            log("\n[JAR 命中统计 Top 20]")
            for jar, cnt in per_jar_counts[:20]:
                log(f"  {cnt:5d}  {jar}")

        # 2) 复制裸露 icons
        inline = copy_inline_icons(base, app_out, formats)
        all_rel.extend(inline)

        # 去重
        all_rel = sorted(set(all_rel))

        # 3) 生成索引
        filetype_map = build_filetype_mapping(all_rel)
        (app_out / "filetype-icons.json").write_text(
            json.dumps(filetype_map, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        (app_out / "all-icons.json").write_text(
            json.dumps(all_rel, indent=2, ensure_ascii=False), encoding="utf-8"
        )

        # 4) NOTICE
        notice = """This folder contains icons extracted from the IntelliJ Platform / Android Studio.
© JetBrains s.r.o. and Google LLC. Licensed under the Apache License 2.0.
https://www.apache.org/licenses/LICENSE-2.0
"""
        (app_out / "NOTICE.txt").write_text(notice, encoding="utf-8")

        log(f"\n>>> 处理: {app}")
        log(f"  - 从 JAR/FS 提取总图标数: {len(all_rel)}")
        log(f"  - fileTypes 映射条目数: {len(filetype_map)}")
        log(f"  - 输出目录: {app_out}")

        grand_total += len(all_rel)

    log(f"\n完成。总计提取：{grand_total} 个图标。")

if __name__ == "__main__":
    main()
