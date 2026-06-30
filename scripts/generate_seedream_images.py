#!/usr/bin/env python3
"""Generate all seedream_images for the qin-unification-epic project in parallel."""

from __future__ import annotations

import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

# Ensure project root is on sys.path so `tools.*` imports work.
PROJECT_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PROJECT_ROOT))

from tools.graphics.seedream_image import SeedreamImage  # noqa: E402

SCENE_PLAN_PATH = (
    PROJECT_ROOT / "projects" / "qin-unification-epic" / "artifacts" / "scene_plan.json"
)
OUTPUT_DIR = (
    PROJECT_ROOT / "projects" / "qin-unification-epic" / "assets" / "images"
)
MANIFEST_PATH = OUTPUT_DIR / "image_manifest.json"
SIZE = "2560x1440"  # smallest 16:9 meeting Seedream's 3,686,400 px floor
MIN_SIZE_BYTES = 100 * 1024  # 100 KB
MAX_WORKERS = 8
RETRIES = 1  # 1 retry = up to 2 total attempts


def load_image_specs() -> list[dict]:
    with open(SCENE_PLAN_PATH, "r", encoding="utf-8") as f:
        plan = json.load(f)
    return plan["seedream_images"]


def generate_one(spec: dict) -> dict:
    """Generate a single image with up to RETRIES retries. Returns a result dict."""
    key = spec["key"]
    file = spec["file"]
    prompt = spec["prompt_zh"]
    output_path = OUTPUT_DIR / file

    result = {
        "key": key,
        "file": file,
        "output_path": str(output_path),
        "success": False,
        "attempts": 0,
        "size_bytes": 0,
        "error": None,
        "duration_s": 0,
    }

    tool = SeedreamImage()

    for attempt in range(1, RETRIES + 2):  # initial + RETRIES
        result["attempts"] = attempt
        t0 = time.time()

        # Remove partial file from previous failed attempt if it exists.
        if output_path.exists():
            output_path.unlink()

        try:
            tr = tool.execute(
                {
                    "prompt": prompt,
                    "size": SIZE,
                    "output_path": str(output_path),
                    "output_format": "png",
                    "watermark": False,
                    "web_search": False,
                }
            )
        except Exception as e:
            result["error"] = f"Exception: {e}"
            result["duration_s"] = round(time.time() - t0, 2)
            if attempt <= RETRIES:
                continue
            break

        result["duration_s"] = round(time.time() - t0, 2)

        if not tr.success:
            result["error"] = tr.error
            if attempt <= RETRIES:
                continue
            break

        # Validate file size.
        if output_path.exists():
            fsize = output_path.stat().st_size
            result["size_bytes"] = fsize
            if fsize >= MIN_SIZE_BYTES:
                result["success"] = True
                result["error"] = None
                break
            else:
                result["error"] = (
                    f"File too small: {fsize} bytes < {MIN_SIZE_BYTES} bytes threshold"
                )
                if attempt <= RETRIES:
                    output_path.unlink()
                    continue
                break
        else:
            result["error"] = "Output file was not created"
            if attempt <= RETRIES:
                continue
            break

    return result


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    specs = load_image_specs()
    total = len(specs)
    print(f"Generating {total} images with {MAX_WORKERS} workers, size={SIZE}")
    print(f"Output dir: {OUTPUT_DIR}")
    print("-" * 60)

    results: list[dict] = []
    succeeded = 0
    failed = 0

    with ThreadPoolExecutor(max_workers=MAX_WORKERS) as pool:
        future_map = {pool.submit(generate_one, spec): spec for spec in specs}
        for future in as_completed(future_map):
            spec = future_map[future]
            try:
                res = future.result()
            except Exception as e:
                res = {
                    "key": spec["key"],
                    "file": spec["file"],
                    "output_path": str(OUTPUT_DIR / spec["file"]),
                    "success": False,
                    "attempts": 0,
                    "size_bytes": 0,
                    "error": f"Unhandled future exception: {e}",
                    "duration_s": 0,
                }
            results.append(res)
            if res["success"]:
                succeeded += 1
                size_kb = res["size_bytes"] / 1024
                print(
                    f"  [OK]   {res['key']:30s} {res['file']:35s} "
                    f"{size_kb:8.1f} KB  ({res['duration_s']:.1f}s, "
                    f"attempt {res['attempts']})"
                )
            else:
                failed += 1
                print(
                    f"  [FAIL] {res['key']:30s} {res['file']:35s} "
                    f"error={res['error']}  (attempt {res['attempts']})"
                )

    # Sort results back to original spec order for deterministic manifest.
    key_order = {s["key"]: i for i, s in enumerate(specs)}
    results.sort(key=lambda r: key_order[r["key"]])

    manifest = {
        "project": "qin-unification-epic",
        "size": SIZE,
        "min_size_bytes": MIN_SIZE_BYTES,
        "max_workers": MAX_WORKERS,
        "total": total,
        "succeeded": succeeded,
        "failed": failed,
        "generated_at": time.strftime("%Y-%m-%dT%H:%M:%S%z"),
        "images": results,
    }

    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    print("-" * 60)
    print(f"Done. succeeded={succeeded}/{total}  failed={failed}/{total}")
    print(f"Manifest written to: {MANIFEST_PATH}")

    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()
