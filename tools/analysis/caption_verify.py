"""CaptionVerify — QA checks for caption cues.

Validates caption arrays (CaptionCue[]) against structural and stylistic rules.
Use this after generating captions (from TtsToCaptions, VolcAsr, or manual)
and before passing them to a renderer. Returns a structured report with
pass/fail on each check and a list of specific issues.

Checks:
  1. char_parity     — CJK character count matches reference script (if provided)
  2. max_chars       — no cue exceeds max chars for the preset
  3. duration        — last cue ends within tolerance of audio duration
  4. ordering        — cues are non-overlapping and monotonically increasing
  5. orphans         — no cue shorter than min_chunk_chars (except first/last)
  6. weak_endings    — no non-final cue ends in a particle/weak character
  7. text_present    — every cue has non-empty text
"""
from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from tools.base_tool import (
    BaseTool,
    Determinism,
    ExecutionMode,
    ResourceProfile,
    ToolResult,
    ToolRuntime,
    ToolStability,
    ToolTier,
)
from tools.subtitle.caption_splitter import (
    PRESETS,
    SplitterConfig,
    resolve_config,
    WEAK_ENDING_CHARS,
)


class CaptionVerify(BaseTool):
    name = "caption_verify"
    version = "1.0.0"
    tier = ToolTier.CORE
    stability = ToolStability.BETA
    execution_mode = ExecutionMode.SYNC
    determinism = Determinism.DETERMINISTIC
    runtime = ToolRuntime.LOCAL

    capability = "analysis"
    provider = "openmontage"
    capabilities = ["verify_captions"]

    dependencies = []
    install_instructions = "No external dependencies required."
    agent_skills = ["chinese-subtitles"]

    input_schema = {
        "type": "object",
        "required": ["captions"],
        "properties": {
            "captions": {
                "type": "array",
                "description": "Array of {text, startMs, endMs} caption cues.",
                "items": {
                    "type": "object",
                    "required": ["text", "startMs", "endMs"],
                },
            },
            "captions_path": {
                "type": "string",
                "description": "Path to captions JSON file (alternative to inline captions).",
            },
            "preset": {
                "type": "string",
                "enum": ["subtitle", "chinese_pill", "long"],
                "default": "chinese_pill",
            },
            "max_chars_override": {"type": "integer"},
            "min_chars_override": {"type": "integer"},
            "expected_duration_ms": {
                "type": "integer",
                "description": "Expected total narration duration in ms (for end-timing check).",
            },
            "end_tolerance_ms": {
                "type": "integer",
                "default": 500,
                "description": "Allowed delta between last cue endMs and expected_duration_ms.",
            },
            "reference_text": {
                "type": "string",
                "description": "Full reference narration text (for CJK char parity check).",
            },
            "script_path": {
                "type": "string",
                "description": "Path to script.json (alternative to reference_text; uses acts[].narrative).",
            },
            "fail_on_warnings": {
                "type": "boolean",
                "default": False,
                "description": "If true, warnings are treated as failures (success=False).",
            },
        },
    }

    output_schema = {
        "type": "object",
        "properties": {
            "passed": {"type": "boolean"},
            "cue_count": {"type": "integer"},
            "errors": {"type": "array", "items": {"type": "string"}},
            "warnings": {"type": "array", "items": {"type": "string"}},
            "stats": {"type": "object"},
        },
    }

    resource_profile = ResourceProfile(cpu_cores=1, ram_mb=64, vram_mb=0, disk_mb=1)
    idempotency_key_fields = ["captions", "preset", "expected_duration_ms", "reference_text"]
    side_effects: list[str] = []
    user_visible_verification = [
        "Captions validated against preset thresholds before render",
    ]

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        t0 = time.time()
        try:
            # Load captions
            caps = inputs.get("captions")
            if caps is None:
                cp = inputs.get("captions_path")
                if not cp:
                    return ToolResult(success=False, error="Provide 'captions' or 'captions_path'.")
                caps = json.loads(Path(cp).read_text(encoding="utf-8"))
            if not isinstance(caps, list):
                return ToolResult(success=False, error="'captions' must be a JSON array.")

            # Resolve preset
            preset = inputs.get("preset", "chinese_pill")
            cfg = resolve_config(preset)
            max_chars = inputs.get("max_chars_override") or cfg.hard_max_chars
            min_chars = inputs.get("min_chars_override") or cfg.min_chunk_chars
            tol = inputs.get("end_tolerance_ms", 500)

            errors: list[str] = []
            warnings: list[str] = []

            # Load reference text
            ref_text = inputs.get("reference_text")
            if not ref_text and inputs.get("script_path"):
                script = json.loads(Path(inputs["script_path"]).read_text(encoding="utf-8"))
                ref_text = "".join(a.get("narrative", "") for a in script.get("acts", []))

            # Stats
            stats = {
                "cue_count": len(caps),
                "min_chars": min((len(c["text"]) for c in caps), default=0),
                "max_chars": max((len(c["text"]) for c in caps), default=0),
                "total_duration_ms": caps[-1]["endMs"] if caps else 0,
            }

            # Check 7: text_present
            for i, c in enumerate(caps):
                if not c.get("text", "").strip():
                    errors.append(f"Cue {i}: empty text")

            # Check 4: ordering + non-overlapping
            prev_end = -1
            for i, c in enumerate(caps):
                s, e = int(c["startMs"]), int(c["endMs"])
                if e <= s:
                    errors.append(f"Cue {i} ({c['text'][:10]}…): endMs <= startMs")
                if s < prev_end:
                    errors.append(
                        f"Cue {i} ({c['text'][:10]}…): starts at {s}ms before previous ends at {prev_end}ms (overlap)"
                    )
                prev_end = e

            # Check 2: max_chars
            for i, c in enumerate(caps):
                if len(c["text"]) > max_chars:
                    errors.append(
                        f"Cue {i} ({len(c['text'])} chars > {max_chars}): {c['text'][:20]}"
                    )

            # Check 5: orphans (not first or last)
            for i, c in enumerate(caps):
                if i == 0 or i == len(caps) - 1:
                    continue
                if len(c["text"]) < min_chars:
                    warnings.append(
                        f"Orphan cue {i} ({len(c['text'])} chars < {min_chars}): {c['text']!r}"
                    )

            # Check 6: weak endings (non-final cues)
            for i, c in enumerate(caps[:-1]):
                t = c["text"].rstrip()
                if t and t[-1] in WEAK_ENDING_CHARS:
                    warnings.append(
                        f"Weak ending at cue {i} (ends in '{t[-1]}'): {t[-15:]}"
                    )

            # Check 3: duration
            expected_ms = inputs.get("expected_duration_ms")
            if expected_ms and caps:
                last_end = caps[-1]["endMs"]
                if abs(last_end - expected_ms) > tol:
                    errors.append(
                        f"Last cue ends at {last_end}ms, expected {expected_ms}ms ± {tol}ms (Δ={last_end-expected_ms}ms)"
                    )

            # Check 1: char parity
            if ref_text:
                def cjk(s: str) -> int:
                    return sum(1 for ch in s if "一" <= ch <= "鿿" or ch in "〇一二三四五六七八九十百千万亿")
                caps_text = "".join(c["text"] for c in caps)
                ref_cjk = cjk(ref_text)
                caps_cjk = cjk(caps_text)
                stats["script_cjk_chars"] = ref_cjk
                stats["captions_cjk_chars"] = caps_cjk
                if caps_cjk != ref_cjk:
                    errors.append(
                        f"CJK char mismatch: captions={caps_cjk} vs script={ref_cjk} (Δ={caps_cjk-ref_cjk})"
                    )

            passed = len(errors) == 0
            if inputs.get("fail_on_warnings") and warnings:
                passed = False

            return ToolResult(
                success=True,
                data={
                    "passed": passed,
                    "cue_count": len(caps),
                    "errors": errors,
                    "warnings": warnings,
                    "stats": stats,
                },
                duration_seconds=time.time() - t0,
            )
        except Exception as exc:
            return ToolResult(
                success=False,
                error=f"{type(exc).__name__}: {exc}",
                duration_seconds=time.time() - t0,
            )


if __name__ == "__main__":
    import sys

    if len(sys.argv) < 2:
        print("Usage: python -m tools.analysis.caption_verify <captions.json> [script.json] [expected_ms]")
        sys.exit(1)
    v = CaptionVerify()
    kwargs: dict[str, Any] = {"captions_path": sys.argv[1]}
    if len(sys.argv) > 2:
        kwargs["script_path"] = sys.argv[2]
    if len(sys.argv) > 3:
        kwargs["expected_duration_ms"] = int(sys.argv[3])
    r = v.execute(kwargs)
    print(json.dumps(r.data, ensure_ascii=False, indent=2))
    sys.exit(0 if r.data.get("passed") else 1)
