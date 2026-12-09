#!/usr/bin/env python3
"""Zero-dependency ASAR CSS injector and integrity verifier for Signal Desktop.

Handles Chromium Pickle ASAR headers, preserves unpacked/executable/symlink
entries, computes Electron SHA-256 block integrity metadata, and writes
atomically to break OSTree hardlinks safely.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import struct
import sys
import tempfile
from pathlib import Path
from typing import Any

BLOCK_SIZE = 4 * 1024 * 1024  # 4 MiB Electron ASAR integrity block size
IMPORT_LINE = '@import "custom.css";'
IMPORT_RE = re.compile(r'@import\s+["\']custom\.css["\']\s*;\s*')
CHARSET_RE = re.compile(r'^(@charset\s+["\'][^"\']+["\']\s*;)', re.IGNORECASE)
PRESETS_SCRIPT_RE = re.compile(
    r'[ \t]*<script\s+src=["\']stylesheets/catppuccin-presets\.js["\'](?:\s+defer)?\s*></script>\r?\n?',
    re.IGNORECASE,
)
PRELOAD_START = "/*ANTENNA_FOR_SIGNAL_START*/"
PRELOAD_END = "/*ANTENNA_FOR_SIGNAL_END*/"
PRELOAD_BLOCK_RE = re.compile(
    r"\r?\n?/\*(?:ANTENNA_FOR_SIGNAL|SIGNAL_CATPPUCCIN_PRESETS)_START\*/.*?/\*(?:ANTENNA_FOR_SIGNAL|SIGNAL_CATPPUCCIN_PRESETS)_END\*/",
    re.DOTALL,
)
PRELOAD_TAIL_RE = re.compile(
    r"(\r?\n)?(\}\)\s*(?:\r?\n//# sourceURL=[^\r\n]*)?\s*)$"
)
PRELOAD_VERIFIED_TAIL_RE = re.compile(
    r"/\*ANTENNA_FOR_SIGNAL_END\*/\r?\n\}\)\s*(?:\r?\n//# sourceURL=[^\r\n]*)?\s*$"
)


def compute_integrity(data: bytes) -> dict[str, Any]:
    """Compute Electron ASAR SHA-256 integrity metadata for a file payload."""
    blocks = [
        hashlib.sha256(data[i : i + BLOCK_SIZE]).hexdigest()
        for i in range(0, len(data), BLOCK_SIZE)
    ]
    if not blocks:
        blocks = [hashlib.sha256(b"").hexdigest()]
    return {
        "algorithm": "SHA256",
        "blockSize": BLOCK_SIZE,
        "blocks": blocks,
        "hash": hashlib.sha256(data).hexdigest(),
    }


def read_asar_header(fp) -> tuple[dict[str, Any], int]:
    """Read and parse the ASAR Pickle header and return (header_dict, payload_base)."""
    prefix = fp.read(16)
    if len(prefix) != 16:
        raise ValueError("Invalid ASAR archive: header too short")
    magic, header_size, pickle_payload_size, json_len = struct.unpack("<4I", prefix)
    if magic != 4:
        raise ValueError(f"Unsupported ASAR pickle size field: {magic}")
    if json_len > pickle_payload_size or header_size < pickle_payload_size + 4:
        raise ValueError("Corrupt ASAR header lengths")
    raw_json = fp.read(json_len)
    if len(raw_json) != json_len:
        raise ValueError("Truncated ASAR JSON header")
    header = json.loads(raw_json.decode("utf-8"))
    payload_base = 8 + header_size
    return header, payload_base


def get_entry(header: dict[str, Any], rel_path: str) -> dict[str, Any] | None:
    """Look up a nested file/dir entry by slash-separated path."""
    node: dict[str, Any] = header
    for part in rel_path.split("/"):
        files = node.get("files")
        if not isinstance(files, dict) or part not in files:
            return None
        node = files[part]
    return node


def read_entry_bytes(fp, base: int, entry: dict[str, Any]) -> bytes:
    """Read raw bytes of a packed ASAR file entry."""
    if entry.get("unpacked"):
        raise ValueError("Target stylesheet entry is unexpectedly unpacked")
    offset = int(entry["offset"])
    size = int(entry["size"])
    fp.seek(base + offset)
    data = fp.read(size)
    if len(data) != size:
        raise ValueError("Truncated ASAR entry payload")
    return data


def inject_import_into_manifest(manifest_bytes: bytes) -> bytes:
    """Insert `@import "custom.css";` immediately after BOM and optional @charset."""
    text = manifest_bytes.decode("utf-8")
    bom = ""
    if text.startswith("\ufeff"):
        bom = "\ufeff"
        text = text[1:]

    # Strip any prior injection cleanly so updates remain normalized.
    text = IMPORT_RE.sub("", text, count=1)

    m = CHARSET_RE.match(text)
    if m:
        charset_stmt = m.group(1)
        rest = text[len(charset_stmt) :]
        updated = f"{bom}{charset_stmt}{IMPORT_LINE}{rest}"
    else:
        updated = f"{bom}{IMPORT_LINE}{text}"

    return updated.encode("utf-8")


def has_expected_import(manifest_bytes: bytes) -> bool:
    """Return True if manifest.css has exactly one `@import "custom.css";` at start."""
    text = manifest_bytes.decode("utf-8", errors="replace")
    if text.startswith("\ufeff"):
        text = text[1:]
    m = CHARSET_RE.match(text)
    if m:
        text = text[len(m.group(1)) :]
    return text.startswith(IMPORT_LINE) and len(IMPORT_RE.findall(text)) == 1


def build_preload_block(presets_bytes: bytes) -> str:
    """Wrap catppuccin-presets.js in an isolated-world marker block."""
    src = presets_bytes.decode("utf-8").strip()
    return f"\n{PRELOAD_START}\ntry {{\n{src}\n}} catch (_ctpErr) {{}}\n{PRELOAD_END}"


def inject_presets_into_preload(preload_bytes: bytes, presets_bytes: bytes) -> bytes:
    """Inject catppuccin-presets.js safely at the tail of bundles/preload/main.js."""
    text = preload_bytes.decode("utf-8")
    text = PRELOAD_BLOCK_RE.sub("", text)
    block = build_preload_block(presets_bytes)

    m = PRELOAD_TAIL_RE.search(text)
    if m:
        return f"{text[:m.start()]}{block}\n{m.group(2)}".encode("utf-8")

    if text.lstrip().startswith("(function("):
        raise ValueError(
            "Could not locate IIFE closing tail in bundles/preload/main.js; aborting to avoid corrupting bundle"
        )

    return f"{text}{block}\n".encode("utf-8")


def has_expected_preload_presets(preload_bytes: bytes, presets_bytes: bytes) -> bool:
    """Return True if bundles/preload/main.js matches canonical tail injection."""
    try:
        return inject_presets_into_preload(preload_bytes, presets_bytes) == preload_bytes
    except ValueError:
        return False


def strip_legacy_html_script(html_bytes: bytes) -> bytes | None:
    """Remove legacy main-world script tag from background.html if present."""
    text = html_bytes.decode("utf-8")
    if not PRESETS_SCRIPT_RE.search(text):
        return None
    return PRESETS_SCRIPT_RE.sub("", text).encode("utf-8")


def check_asar(asar_path: Path, css_path: Path, presets_js_path: Path | None = None) -> int:
    """Return 0 if `asar_path` already contains the exact assets and hooks."""
    css_bytes = css_path.read_bytes()
    with asar_path.open("rb") as fp:
        header, base = read_asar_header(fp)
        manifest_entry = get_entry(header, "stylesheets/manifest.css")
        custom_entry = get_entry(header, "stylesheets/custom.css")
        if manifest_entry is None or custom_entry is None:
            return 1
        manifest_bytes = read_entry_bytes(fp, base, manifest_entry)
        existing_css = read_entry_bytes(fp, base, custom_entry)

        if not has_expected_import(manifest_bytes):
            return 1
        if hashlib.sha256(existing_css).digest() != hashlib.sha256(css_bytes).digest():
            return 1

        if presets_js_path is not None:
            presets_bytes = presets_js_path.read_bytes()
            preload_entry = get_entry(header, "bundles/preload/main.js")
            if preload_entry is None:
                return 1
            preload_bytes = read_entry_bytes(fp, base, preload_entry)
            if not has_expected_preload_presets(preload_bytes, presets_bytes):
                return 1
            # Trigger re-patch if an older build still has legacy background.html tag.
            bg_entry = get_entry(header, "background.html")
            if bg_entry is not None:
                bg_text = read_entry_bytes(fp, base, bg_entry).decode("utf-8", errors="replace")
                if PRESETS_SCRIPT_RE.search(bg_text):
                    return 1
    return 0


def is_patched(asar_path: Path) -> bool:
    """Return True if `asar_path` already contains any stylesheets/custom.css entry."""
    with asar_path.open("rb") as fp:
        header, _ = read_asar_header(fp)
        return get_entry(header, "stylesheets/custom.css") is not None


def verify_asar(asar_path: Path) -> int:
    """Validate ASAR structure, file bounds, and stylesheet SHA-256 integrity."""
    file_size = asar_path.stat().st_size
    checked = 0
    with asar_path.open("rb") as fp:
        header, base = read_asar_header(fp)

        def walk(node: dict[str, Any], prefix: str = "") -> None:
            nonlocal checked
            files = node.get("files", {})
            for name, child in files.items():
                rel = f"{prefix}/{name}" if prefix else name
                if "files" in child:
                    walk(child, rel)
                    continue
                if "link" in child or child.get("unpacked"):
                    continue
                offset = int(child["offset"])
                size = int(child["size"])
                if base + offset + size > file_size:
                    raise ValueError(f"Entry out of bounds: {rel}")
                if rel in (
                    "stylesheets/manifest.css",
                    "stylesheets/custom.css",
                    "bundles/preload/main.js",
                    "background.html",
                ):
                    data = read_entry_bytes(fp, base, child)
                    expected_hash = child.get("integrity", {}).get("hash")
                    actual_hash = hashlib.sha256(data).hexdigest()
                    if expected_hash and expected_hash != actual_hash:
                        raise ValueError(f"Integrity mismatch on {rel}")
                    if rel == "bundles/preload/main.js":
                        text = data.decode("utf-8", errors="replace")
                        if PRELOAD_START in text:
                            if text.count(PRELOAD_START) != 1 or text.count(PRELOAD_END) != 1:
                                raise ValueError("Duplicate or malformed presets marker in bundles/preload/main.js")
                            if not PRELOAD_VERIFIED_TAIL_RE.search(text):
                                raise ValueError(
                                    "Presets block is not placed at the IIFE tail of bundles/preload/main.js"
                                )
                    checked += 1

        walk(header)
        manifest_entry = get_entry(header, "stylesheets/manifest.css")
        if not manifest_entry or not has_expected_import(read_entry_bytes(fp, base, manifest_entry)):
            raise ValueError("stylesheets/manifest.css missing @import \"custom.css\";")
        if get_entry(header, "stylesheets/custom.css") is None:
            raise ValueError("stylesheets/custom.css missing from archive")

    print(f"Verified {asar_path} (assets checked: {checked})")
    return 0


def build_new_header_and_plan(
    node: dict[str, Any],
    overrides: dict[str, bytes],
    prefix: str = "",
    state: list[int] | None = None,
) -> tuple[dict[str, Any], list[tuple[str, int, int, bytes | None]]]:
    """Clone ASAR metadata tree, recompute offsets, and collect write plan."""
    if state is None:
        state = [0]
    plan: list[tuple[str, int, int, bytes | None]] = []
    out_files: dict[str, Any] = {}

    for name, child in node.get("files", {}).items():
        rel = f"{prefix}/{name}" if prefix else name
        if "files" in child:
            sub_node, sub_plan = build_new_header_and_plan(child, overrides, rel, state)
            out_files[name] = sub_node
            plan.extend(sub_plan)
            continue

        new_child = dict(child)
        if "link" in child or child.get("unpacked"):
            out_files[name] = new_child
            continue

        if rel == "stylesheets/catppuccin-presets.js" and rel not in overrides:
            continue

        if rel in overrides:
            data = overrides[rel]
            new_size = len(data)
            new_offset = state[0]
            state[0] += new_size
            new_child["offset"] = str(new_offset)
            new_child["size"] = new_size
            new_child["integrity"] = compute_integrity(data)
            out_files[name] = new_child
            plan.append((rel, 0, new_size, data))
        else:
            old_offset = int(child["offset"])
            old_size = int(child["size"])
            new_offset = state[0]
            state[0] += old_size
            new_child["offset"] = str(new_offset)
            out_files[name] = new_child
            plan.append((rel, old_offset, old_size, None))

    # Add new files in stylesheets/ if not already present.
    if prefix == "stylesheets":
        for rel, data in overrides.items():
            if rel.startswith("stylesheets/"):
                fname = rel.split("/", 1)[1]
                if fname not in out_files:
                    new_offset = state[0]
                    new_size = len(data)
                    state[0] += new_size
                    out_files[fname] = {
                        "offset": str(new_offset),
                        "size": new_size,
                        "integrity": compute_integrity(data),
                    }
                    plan.append((rel, 0, new_size, data))

    return {"files": out_files}, plan


def pack_pickle_header(header_dict: dict[str, Any]) -> bytes:
    """Serialize ASAR header dict into Chromium Pickle format."""
    json_bytes = json.dumps(header_dict, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_len = len(json_bytes)
    pad_len = (4 - (json_len % 4)) % 4
    pickle_payload_size = 4 + json_len + pad_len
    header_size = 4 + pickle_payload_size
    return (
        struct.pack("<4I", 4, header_size, pickle_payload_size, json_len)
        + json_bytes
        + (b"\x00" * pad_len)
    )


def inject_asar(
    asar_path: Path,
    css_path: Path,
    output_path: Path,
    presets_js_path: Path | None = None,
) -> None:
    """Inject custom.css (+ optional presets script) and atomically write repacked ASAR."""
    css_bytes = css_path.read_bytes()
    with asar_path.open("rb") as src_fp:
        old_header, old_base = read_asar_header(src_fp)
        manifest_entry = get_entry(old_header, "stylesheets/manifest.css")
        if manifest_entry is None:
            raise ValueError("stylesheets/manifest.css not found in app.asar")
        old_manifest = read_entry_bytes(src_fp, old_base, manifest_entry)
        new_manifest = inject_import_into_manifest(old_manifest)

        overrides: dict[str, bytes] = {
            "stylesheets/manifest.css": new_manifest,
            "stylesheets/custom.css": css_bytes,
        }

        if presets_js_path is not None:
            preload_entry = get_entry(old_header, "bundles/preload/main.js")
            if preload_entry is None:
                raise ValueError("bundles/preload/main.js not found in app.asar")
            old_preload = read_entry_bytes(src_fp, old_base, preload_entry)
            overrides["bundles/preload/main.js"] = inject_presets_into_preload(
                old_preload, presets_js_path.read_bytes()
            )
            bg_entry = get_entry(old_header, "background.html")
            if bg_entry is not None:
                cleaned_bg = strip_legacy_html_script(read_entry_bytes(src_fp, old_base, bg_entry))
                if cleaned_bg is not None:
                    overrides["background.html"] = cleaned_bg
        new_header, plan = build_new_header_and_plan(old_header, overrides)
        header_bytes = pack_pickle_header(new_header)

        output_path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(prefix=".app.asar.", dir=str(output_path.parent))
        tmp_path = Path(tmp_name)
        try:
            with os.fdopen(fd, "wb") as dst_fp:
                dst_fp.write(header_bytes)
                for _rel, old_offset, size, inline_data in plan:
                    if inline_data is not None:
                        dst_fp.write(inline_data)
                        continue
                    src_fp.seek(old_base + old_offset)
                    remaining = size
                    while remaining > 0:
                        chunk = src_fp.read(min(1024 * 1024, remaining))
                        if not chunk:
                            raise ValueError("Unexpected EOF reading source ASAR")
                        dst_fp.write(chunk)
                        remaining -= len(chunk)
                dst_fp.flush()
                os.fsync(dst_fp.fileno())
            os.chmod(tmp_path, 0o644)
            os.replace(tmp_path, output_path)
        except Exception:
            tmp_path.unlink(missing_ok=True)
            raise


def main() -> int:
    parser = argparse.ArgumentParser(description="Inject or verify Antenna for Signal assets in Signal app.asar")
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--check", action="store_true", help="Exit 0 if ASAR matches CSS and import")
    mode.add_argument("--is-patched", action="store_true", help="Exit 0 if ASAR already has custom.css")
    mode.add_argument("--inject", action="store_true", help="Inject custom.css and repack ASAR")
    mode.add_argument("--verify", action="store_true", help="Verify ASAR bounds and integrity")

    parser.add_argument("asar", type=Path, help="Path to app.asar")
    parser.add_argument("--css", type=Path, help="Path to custom.css")
    parser.add_argument("--presets-js", type=Path, help="Optional path to catppuccin-presets.js")
    parser.add_argument("--output", type=Path, help="Output ASAR path (defaults to in-place atomic replace)")
    args = parser.parse_args()

    if args.is_patched:
        return 0 if is_patched(args.asar) else 1
    if args.verify:
        return verify_asar(args.asar)
    if args.css is None:
        parser.error("--css is required with --check and --inject")
    if args.check:
        return check_asar(args.asar, args.css, args.presets_js)
    if args.inject:
        out = args.output or args.asar
        inject_asar(args.asar, args.css, out, args.presets_js)
        return 0
    return 1


if __name__ == "__main__":
    sys.exit(main())
