"""TtsToCaptions — generate narration captions from ground-truth script text
and TTS output.

For narration produced BY OpenMontage (via ``tts_selector`` / DoubaoTTS / etc.)
from a known script, ASR is wasteful and lossy — rare Chinese words like
"鼙鼓" get mis-recognised as "羊皮鼓" because the ASR model is biased toward
common phrases. This tool instead takes the script text (which we know to be
100% accurate because we wrote it), splits narration text into caption cues
using the shared punctuation-aware splitter, and aligns cue timestamps using
per-word timestamps returned by the TTS engine (preferred, phoneme-accurate)
with a fallback to character-proportional distribution.

When the TTS manifest entry carries a ``words_path`` (or ``path`` has a sibling
``<path>.words.json`` sidecar from DoubaoTTS with ``enable_subtitle=true``),
we load the ``[{word,startMs,endMs,confidence}]`` list and align each cue
against real word boundaries. Otherwise we fall back to distributing time
proportionally by character count within each act.

The result is a ``captions`` array of ``{text, startMs, endMs}`` dictionaries
matching the ``CaptionCue`` TypeScript interface in
``remotion-composer/src/components/ChineseSubtitle.tsx``. This is the same shape
``VolcAsr`` emits on its ``captions`` key — the two tools converge on one
canonical cue schema, so Remotion's ``<ChineseSubtitle>`` and the
Pillow ``burn_subtitles`` path consume both identically.

Use this tool:
  * Whenever narration was self-generated from a script (cinematic,
    animated-explainer, hybrid, avatar-spokesperson with TTS narration,
    screen-demo, animation). This is the preferred / default path.

Use ``VolcAsr`` (or ``Transcriber``):
  * When the audio is USER-SUPPLIED with no script (talking-head,
    podcast-repurpose, clip-factory, reference video analysis in research).

The two paths converge on the same ``CaptionCue[]`` shape downstream. The
stage director skill is responsible for routing (see
``skills/core/captions.md``).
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
    CaptionPreset,
    CaptionCue,
    cues_to_dicts,
    make_cues_for_text,
    resolve_config,
)


class TtsToCaptions(BaseTool):
    name = "tts_to_captions"
    version = "1.1.0"
    tier = ToolTier.CORE
    stability = ToolStability.BETA
    execution_mode = ExecutionMode.SYNC
    determinism = Determinism.DETERMINISTIC
    runtime = ToolRuntime.LOCAL

    capability = "subtitle"
    provider = "openmontage"
    capabilities = ["generate_caption_json", "generate_cues_from_script"]

    dependencies = []  # pure Python
    install_instructions = "No external dependencies required."
    agent_skills: list[str] = ["chinese-subtitles"]

    # When DoubaoTTS emits a <audio>.words.json sidecar (enable_subtitle=true,
    # default since v1.1), we consume word-level timestamps for phoneme-accurate
    # cue alignment. Falls back to char-proportional distribution when no
    # sidecar exists (e.g. other TTS providers without timestamp support).
    supports = {
        "languages": ["zh", "en"],
        "word_timestamps": True,
        "char_proportional_fallback": True,
        "presets": ["subtitle", "chinese_pill", "long"],
        "requires_script": True,
        "requires_tts_manifest": True,
    }

    best_for = [
        "Generating 100% accurate captions for self-TTS-narrated videos",
        "Chinese narration with rare/literary words that ASR mis-transcribes",
        "Phoneme-accurate cue alignment when Doubao TTS word timestamps are available",
        "Avoiding extra ASR API cost and latency when ground-truth text exists",
    ]
    not_good_for = [
        "User-uploaded audio without a script (use VolcAsr or Transcriber)",
        "Lip-sync alignment (we get word-level, not phoneme-level)",
    ]

    input_schema = {
        "type": "object",
        "required": ["script"],
        "properties": {
            "script": {
                "type": "object",
                "description": (
                    "Narration script. Must contain an 'acts' array where each "
                    "act has 'act_id' and 'narrative' (the exact text sent to "
                    "TTS). Passing the parsed script object directly is preferred; "
                    "use 'script_path' if loading from a JSON file."
                ),
            },
            "script_path": {
                "type": "string",
                "description": "Path to script.json (alternative to passing script object).",
            },
            "tts_manifest": {
                "type": "object",
                "description": (
                    "TTS manifest with 'acts' array, each containing 'act_id' "
                    "and 'duration_s' or 'duration_ms'. Produced by the TTS "
                    "generation step (e.g. projects/*/artifacts/tts_manifest.json). "
                    "When an act has 'words' (inline) or 'words_path' (path to "
                    "<audio>.words.json sidecar), word-level timestamps are used "
                    "for phoneme-accurate cue alignment; otherwise falls back to "
                    "char-proportional distribution."
                ),
            },
            "tts_manifest_path": {
                "type": "string",
                "description": "Path to tts_manifest.json (alternative to passing object).",
            },
            "project_root": {
                "type": "string",
                "description": (
                    "Project root for resolving relative words_path/audio path "
                    "references in the manifest. Defaults to the directory "
                    "containing tts_manifest_path, or CWD if manifest was passed inline."
                ),
            },
            "preset": {
                "type": "string",
                "enum": ["subtitle", "chinese_pill", "long"],
                "default": "chinese_pill",
                "description": (
                    "Splitter preset: 'chinese_pill' (tight single-line Songti "
                    "pill for Chinese documentary narration, 13-char target, "
                    "22 hard max, 4s), 'subtitle' (20-char long-form, 7s), "
                    "'long' (30-char, 10s)."
                ),
            },
            "max_chars_per_line": {
                "type": "integer",
                "description": "Override preset target char count.",
            },
            "hard_max_chars": {
                "type": "integer",
                "description": "Override preset hard-max char count.",
            },
            "max_duration_ms": {
                "type": "integer",
                "description": "Override preset max cue duration (ms).",
            },
            "output_path": {
                "type": "string",
                "description": "Optional path to write captions JSON. If omitted, captions are returned in-memory only.",
            },
        },
    }

    output_schema = {
        "type": "object",
        "properties": {
            "captions": {
                "type": "array",
                "items": {
                    "type": "object",
                    "properties": {
                        "text": {"type": "string"},
                        "startMs": {"type": "integer"},
                        "endMs": {"type": "integer"},
                    },
                },
            },
            "cue_count": {"type": "integer"},
            "total_duration_ms": {"type": "integer"},
            "preset": {"type": "string"},
            "word_aligned_acts": {"type": "integer", "description": "Number of acts aligned via TTS word timestamps."},
            "char_proportional_acts": {"type": "integer", "description": "Number of acts that fell back to char-proportional timing."},
            "output_path": {"type": "string"},
        },
    }

    resource_profile = ResourceProfile(cpu_cores=1, ram_mb=128, vram_mb=0, disk_mb=10)
    idempotency_key_fields = [
        "script",
        "tts_manifest",
        "preset",
        "max_chars_per_line",
        "hard_max_chars",
        "max_duration_ms",
    ]
    side_effects: list[str] = ["writes captions JSON to output_path when provided"]
    user_visible_verification = [
        "Verify on-screen captions match the narration exactly (no ASR errors)",
        "Verify cue changes align with narration pauses (commas / periods / em-dashes)",
    ]

    @staticmethod
    def _load_words(act: dict, project_root: Path) -> list[dict] | None:
        """Load per-word timestamps for an act, from inline 'words' or a sidecar
        file referenced by 'words_path' / 'path' + '.words.json'."""
        inline = act.get("words")
        if isinstance(inline, list) and inline:
            return inline
        # Resolve candidate paths
        candidates: list[str] = []
        wp = act.get("words_path")
        if wp:
            candidates.append(wp)
        audio_path = act.get("path")
        if audio_path:
            candidates.append(f"{audio_path}.words.json")
        for c in candidates:
            p = Path(c)
            if not p.is_absolute():
                p = project_root / p
            if p.is_file():
                try:
                    data = json.loads(p.read_text(encoding="utf-8"))
                    if isinstance(data, list) and data:
                        return data
                except Exception:
                    continue
        return None

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        t0 = time.time()
        try:
            script = inputs.get("script")
            if script is None:
                sp = inputs.get("script_path")
                if not sp:
                    return ToolResult(success=False, error="Either 'script' or 'script_path' is required.")
                script = json.loads(Path(sp).read_text(encoding="utf-8"))

            manifest = inputs.get("tts_manifest")
            mp = inputs.get("tts_manifest_path")
            if manifest is None and mp:
                manifest = json.loads(Path(mp).read_text(encoding="utf-8"))
            if manifest is None:
                return ToolResult(
                    success=False,
                    error="Either 'tts_manifest' or 'tts_manifest_path' is required.",
                )

            # Resolve project root for relative words_path/audio path references
            project_root = inputs.get("project_root")
            if project_root:
                proj_root = Path(project_root)
            elif mp:
                proj_root = Path(mp).resolve().parent.parent  # artifacts/ -> project root
            else:
                proj_root = Path.cwd()

            preset_name = inputs.get("preset", "chinese_pill")
            cfg = resolve_config(
                preset_name,
                target_chars=inputs.get("max_chars_per_line"),
                hard_max_chars=inputs.get("hard_max_chars"),
                max_duration_ms=inputs.get("max_duration_ms"),
            )

            # Build act_id → duration_ms map + optional word list
            act_infos: dict[str, dict] = {}
            for a in manifest.get("acts", []):
                aid = a.get("act_id")
                if not aid:
                    continue
                dur_ms = a.get("duration_ms")
                if dur_ms is None:
                    dur_s = a.get("duration_s")
                    if dur_s is None:
                        continue
                    dur_ms = int(round(float(dur_s) * 1000))
                act_infos[aid] = {
                    "duration_ms": int(dur_ms),
                    "words": self._load_words(a, proj_root),
                }

            all_cues: list[CaptionCue] = []
            cursor_ms = 0
            word_aligned = 0
            char_proportional = 0
            missing_dur: list[str] = []
            for act in script.get("acts", []):
                aid = act.get("act_id")
                if aid not in act_infos:
                    missing_dur.append(aid)
                    continue
                text = act.get("narrative", "")
                if not text.strip():
                    cursor_ms += act_infos[aid]["duration_ms"]
                    continue
                info = act_infos[aid]
                dur_ms = info["duration_ms"]
                raw_words = info["words"]
                # Word timestamps from DoubaoTTS sidecar are act-relative (0 = act
                # start). Offset them to absolute timeline before alignment.
                words = None
                if raw_words:
                    words = [
                        {
                            "word": w["word"],
                            "startMs": int(w["startMs"]) + cursor_ms,
                            "endMs": int(w["endMs"]) + cursor_ms,
                            **({"confidence": w["confidence"]} if "confidence" in w else {}),
                        }
                        for w in raw_words
                    ]
                cues = make_cues_for_text(
                    text, cursor_ms, cursor_ms + dur_ms, cfg, words=words,
                )
                all_cues.extend(cues)
                if words:
                    word_aligned += 1
                else:
                    char_proportional += 1
                cursor_ms += dur_ms

            if missing_dur and not all_cues:
                return ToolResult(
                    success=False,
                    error=f"No act durations found in manifest for act_ids: {missing_dur}",
                )

            cue_dicts = cues_to_dicts(all_cues)
            total_ms = cursor_ms

            out_path = inputs.get("output_path")
            artifacts: list[str] = []
            if out_path:
                p = Path(out_path)
                p.parent.mkdir(parents=True, exist_ok=True)
                payload = json.dumps(cue_dicts, ensure_ascii=False, indent=2)
                p.write_text(payload, encoding="utf-8")
                artifacts.append(str(p))

            return ToolResult(
                success=True,
                data={
                    "captions": cue_dicts,
                    "cue_count": len(cue_dicts),
                    "total_duration_ms": total_ms,
                    "preset": cfg.name,
                    "word_aligned_acts": word_aligned,
                    "char_proportional_acts": char_proportional,
                    "output_path": out_path,
                },
                artifacts=artifacts,
                duration_seconds=time.time() - t0,
            )
        except Exception as exc:  # pragma: no cover — defensive
            return ToolResult(success=False, error=f"{type(exc).__name__}: {exc}", duration_seconds=time.time() - t0)


# CLI wrapper (python -m tools.audio.tts_to_captions) for ad-hoc / debugging use ---
if __name__ == "__main__":
    import sys

    if len(sys.argv) < 4:
        print(
            "Usage: python -m tools.audio.tts_to_captions <script.json> "
            "<tts_manifest.json> <output.json> [preset]"
        )
        sys.exit(1)
    tool = TtsToCaptions()
    result = tool.execute(
        {
            "script_path": sys.argv[1],
            "tts_manifest_path": sys.argv[2],
            "output_path": sys.argv[3],
            "preset": sys.argv[4] if len(sys.argv) > 4 else "chinese_pill",
        }
    )
    if not result.success:
        print(f"FAIL: {result.error}", file=sys.stderr)
        sys.exit(1)
    print(
        f"Wrote {result.data['cue_count']} caption cues "
        f"({result.data['total_duration_ms']/1000:.1f}s, preset={result.data['preset']}) "
        f"-> {result.data['output_path']}"
    )
    longest = sorted(result.data["captions"], key=lambda c: -len(c["text"]))[:5]
    for c in longest:
        print(f"  L={len(c['text']):2d} {c['startMs']/1000:5.2f}-{c['endMs']/1000:5.2f}  {c['text']}")
