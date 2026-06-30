"""Subtitle generation tool.

Converts narration cues into SRT, VTT, or caption-JSON formats. Pure Python —
no external dependencies beyond the standard library.

Supports two input modes:

1. **Word-timestamp mode** (default / backward-compatible):
     ``segments`` — transcript segments from an ASR transcriber (WhisperX,
     VolcAsr, etc.) carrying word-level timestamps. SubtitleGen groups words
     into display cues bounded by ``max_words_per_cue`` / ``max_chars_per_line``.
     Supports ``highlight_style`` (none / word_by_word / karaoke) via SRT/VTT
     markup. Best for English or word-highlight effects (TikTok, talking-head).

2. **Pre-aligned captions mode**:
     ``captions`` — array of ``{text, startMs, endMs}`` CaptionCue objects
     (the canonical shape shared by :class:`TtsToCaptions` ground-truth
     generation and :class:`VolcAsr`'s ``captions`` output). SubtitleGen
     renders these directly into SRT/VTT/JSON without re-splitting or
     requiring word-level data. This is the path for Chinese pill-style
     narration subtitles where cues were produced upstream (either from
     script + TTS manifest via TtsToCaptions, or from ASR punctuation-split
     via VolcAsr's built-in splitter).

Both modes converge on ``CaptionCue[]`` internally; the output writer is
shared. The tool emits display cues in SECONDS inside SRT/VTT (as required by
the formats) and in MILLISECONDS inside the JSON ``captions`` array (matching
Remotion's ``<ChineseSubtitle>`` prop).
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
    ToolStability,
    ToolTier,
)


class SubtitleGen(BaseTool):
    name = "subtitle_gen"
    version = "1.0.0"
    tier = ToolTier.CORE
    capability = "subtitle"
    provider = "openmontage"
    stability = ToolStability.BETA
    execution_mode = ExecutionMode.SYNC
    determinism = Determinism.DETERMINISTIC

    dependencies = []  # pure Python
    install_instructions = "No external dependencies required."
    agent_skills = ["remotion-best-practices", "chinese-subtitles"]

    capabilities = [
        "generate_srt",
        "generate_vtt",
        "generate_caption_json",
        "render_prealigned_captions",
    ]

    input_schema = {
        "type": "object",
        "properties": {
            # --- Mode A: word-timestamp segments (ASR / English) ---
            "segments": {
                "type": "array",
                "description": (
                    "Transcript segments from transcriber (with words and "
                    "second-level timestamps). Provide this OR 'captions', "
                    "not both."
                ),
            },
            "max_words_per_cue": {"type": "integer", "default": 8},
            "highlight_style": {
                "type": "string",
                "enum": ["none", "word_by_word", "karaoke"],
                "default": "none",
                "description": (
                    "Only applies when 'segments' is provided. 'word_by_word' "
                    "emits one cue per word; 'karaoke' bolds the active word."
                ),
            },
            "corrections": {
                "type": "object",
                "description": (
                    "{wrong: correct} dict for ASR misrecognitions; "
                    "case-insensitive; applied only in 'segments' mode."
                ),
            },
            # --- Mode B: pre-aligned CaptionCue[] (TTS-ground-truth / VolcAsr captions) ---
            "captions": {
                "type": "array",
                "description": (
                    "Pre-aligned caption cues as [{text, startMs, endMs}]. "
                    "This is the canonical shape produced by TtsToCaptions "
                    "(ground-truth) and VolcAsr's 'captions' output. When "
                    "provided, SubtitleGen renders directly without "
                    "re-splitting. Provide this OR 'segments', not both."
                ),
                "items": {
                    "type": "object",
                    "required": ["text", "startMs", "endMs"],
                    "properties": {
                        "text": {"type": "string"},
                        "startMs": {"type": "integer"},
                        "endMs": {"type": "integer"},
                    },
                },
            },
            # --- Common ---
            "format": {
                "type": "string",
                "enum": ["srt", "vtt", "json"],
                "default": "srt",
            },
            "output_path": {"type": "string"},
            "max_chars_per_line": {
                "type": "integer",
                "default": 42,
                "description": "Used only when grouping words from 'segments'.",
            },
        },
        "anyOf": [{"required": ["segments"]}, {"required": ["captions"]}],
    }

    output_schema = {
        "type": "object",
        "properties": {
            "format": {"type": "string"},
            "cue_count": {"type": "integer"},
            "output": {"type": "string"},
            "captions": {
                "type": "array",
                "description": "Canonical ms-based caption cues (same shape as input 'captions').",
            },
        },
    }

    resource_profile = ResourceProfile(cpu_cores=1, ram_mb=128, vram_mb=0, disk_mb=10)
    idempotency_key_fields = [
        "segments",
        "captions",
        "format",
        "max_words_per_cue",
        "max_chars_per_line",
        "highlight_style",
    ]
    side_effects = ["writes subtitle file to output_path"]
    user_visible_verification = [
        "Play video with generated subtitles and verify timing",
        "Verify Chinese cues do not exceed frame width (max ~22 chars @ 1080p)",
    ]

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        fmt = inputs.get("format", "srt")
        output_path = inputs.get("output_path")
        start = time.time()

        segments = inputs.get("segments")
        captions_in = inputs.get("captions")

        has_segments = segments is not None
        has_captions = captions_in is not None
        if has_segments == has_captions:
            return ToolResult(
                success=False,
                error="Provide exactly one of 'segments' or 'captions'.",
            )

        try:
            if captions_in is not None:
                # Mode B: pre-aligned captions passthrough.
                cues = self._normalize_caption_cues(captions_in)
                highlight = "none"  # word-highlight not supported in this mode
            else:
                # Mode A: word-level segments → grouped cues.
                max_words = inputs.get("max_words_per_cue", 8)
                max_chars = inputs.get("max_chars_per_line", 42)
                highlight = inputs.get("highlight_style", "none")
                corrections = inputs.get("corrections")
                segs = segments
                if corrections:
                    segs = self._apply_corrections(segs, corrections)
                cues_sec = self._build_cues_from_words(segs, max_words, max_chars)
                cues = self._cues_sec_to_ms(cues_sec)
                if highlight != "none" and fmt != "json":
                    # Word-by-word/karaoke needs per-word sub-cues; render via
                    # the dedicated SRT/VTT writers, not our unified renderer.
                    return self._render_word_highlight(
                        cues_sec, fmt, highlight, output_path, start
                    )

            # Render unified output from CaptionCue[] (ms-based).
            out_cues = [c.to_dict() if hasattr(c, "to_dict") else c for c in cues]

            if fmt == "srt":
                content = self._render_srt(out_cues)
                ext = ".srt"
            elif fmt == "vtt":
                content = self._render_vtt(out_cues)
                ext = ".vtt"
            elif fmt == "json":
                content = json.dumps(
                    {"captions": out_cues, "cue_count": len(out_cues)},
                    ensure_ascii=False,
                    indent=2,
                )
                ext = ".captions.json"
            else:
                return ToolResult(success=False, error=f"Unknown format: {fmt}")

            if output_path is None:
                output_path = f"subtitles{ext}"
            out = Path(output_path)
            out.parent.mkdir(parents=True, exist_ok=True)
            out.write_text(content, encoding="utf-8")

            return ToolResult(
                success=True,
                data={
                    "format": fmt,
                    "cue_count": len(out_cues),
                    "output": str(out),
                    "captions": out_cues,
                },
                artifacts=[str(out)],
                duration_seconds=round(time.time() - start, 2),
            )
        except Exception as exc:  # pragma: no cover — defensive
            return ToolResult(
                success=False,
                error=f"{type(exc).__name__}: {exc}",
                duration_seconds=round(time.time() - start, 2),
            )

    # ----- Input normalization -------------------------------------------------

    @staticmethod
    def _normalize_caption_cues(raw: list[dict]) -> list[dict]:
        """Accept {text,startMs,endMs} (ms) OR {text,start,end} (seconds);
        always return ms-based dicts."""
        out: list[dict] = []
        for c in raw:
            text = c.get("text", "").strip()
            if not text:
                continue
            if "startMs" in c and "endMs" in c:
                s = int(c["startMs"])
                e = int(c["endMs"])
            elif "start" in c and "end" in c:
                # seconds → ms
                s = int(round(float(c["start"]) * 1000))
                e = int(round(float(c["end"]) * 1000))
            else:
                raise ValueError(
                    f"Caption entry must have startMs/endMs or start/end: {c}"
                )
            out.append({"text": text, "startMs": s, "endMs": e})
        return out

    @staticmethod
    def _cues_sec_to_ms(cues_sec: list[dict]) -> list[dict]:
        out = []
        for c in cues_sec:
            out.append(
                {
                    "text": c["text"],
                    "startMs": int(round(c["start"] * 1000)),
                    "endMs": int(round(c["end"] * 1000)),
                    "words": c.get("words", []),
                }
            )
        return out

    # ----- Word-correction + word-grouping (Mode A, ASR/English) --------------

    @staticmethod
    def _apply_corrections(segments: list[dict], corrections: dict[str, str]) -> list[dict]:
        import copy

        corr = {k.lower(): v for k, v in corrections.items()}
        result = copy.deepcopy(segments)

        for seg in result:
            words = seg.get("words", [])
            for w in words:
                raw = w.get("word", "").strip()
                stripped = raw.lower().rstrip(".,!?;:'\"")
                if stripped in corr:
                    trailing = raw[len(stripped) :]
                    w["word"] = corr[stripped] + trailing
            if "text" in seg and words:
                seg["text"] = " ".join(w["word"] for w in words)
            elif "text" in seg:
                import re as _re

                for wrong, right in corr.items():
                    seg["text"] = _re.sub(
                        r"\b" + _re.escape(wrong) + r"\b",
                        right,
                        seg["text"],
                        flags=_re.IGNORECASE,
                    )
        return result

    def _build_cues_from_words(
        self, segments: list[dict], max_words: int, max_chars: int
    ) -> list[dict]:
        """Group words into display cues respecting max_words and max_chars.
        Returns SECOND-based cues with an optional 'words' list for highlight.
        """
        all_words: list[dict] = []
        for seg in segments:
            words = seg.get("words", [])
            if words:
                all_words.extend(words)
            elif "text" in seg:
                all_words.append(
                    {"word": seg["text"], "start": seg["start"], "end": seg["end"]}
                )
        if not all_words:
            return []

        cues: list[dict] = []
        buf: list[dict] = []
        buf_text = ""
        for w in all_words:
            word_text = w["word"].strip()
            candidate = f"{buf_text} {word_text}".strip() if buf_text else word_text
            if buf and (len(buf) >= max_words or len(candidate) > max_chars):
                cues.append(
                    {
                        "index": len(cues) + 1,
                        "start": buf[0]["start"],
                        "end": buf[-1]["end"],
                        "text": buf_text,
                        "words": [
                            {
                                "word": b["word"].strip(),
                                "start": b["start"],
                                "end": b["end"],
                            }
                            for b in buf
                        ],
                    }
                )
                buf = []
                buf_text = ""
            buf.append(w)
            buf_text = f"{buf_text} {word_text}".strip() if buf_text else word_text
        if buf:
            cues.append(
                {
                    "index": len(cues) + 1,
                    "start": buf[0]["start"],
                    "end": buf[-1]["end"],
                    "text": buf_text,
                    "words": [
                        {
                            "word": b["word"].strip(),
                            "start": b["start"],
                            "end": b["end"],
                        }
                        for b in buf
                    ],
                }
            )
        return cues

    # ----- Output rendering ----------------------------------------------------

    def _render_word_highlight(
        self,
        cues_sec: list[dict],
        fmt: str,
        highlight: str,
        output_path: str | None,
        start_time: float,
    ) -> ToolResult:
        """Render word_by_word/karaoke SRT or VTT."""
        if fmt == "srt":
            content = self._render_srt_word_highlight(cues_sec, highlight)
            ext = ".srt"
        else:
            content = self._render_vtt_word_highlight(cues_sec, highlight)
            ext = ".vtt"
        if output_path is None:
            output_path = f"subtitles{ext}"
        out = Path(output_path)
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(content, encoding="utf-8")
        return ToolResult(
            success=True,
            data={
                "format": fmt,
                "cue_count": sum(len(c.get("words", [])) for c in cues_sec)
                if highlight == "word_by_word"
                else len(cues_sec),
                "output": str(out),
            },
            artifacts=[str(out)],
            duration_seconds=round(time.time() - start_time, 2),
        )

    @staticmethod
    def _render_srt(cues_ms: list[dict]) -> str:
        lines = []
        for i, c in enumerate(cues_ms, start=1):
            lines.append(str(i))
            lines.append(
                f"{SubtitleGen._ts_srt(c['startMs']/1000.0)} --> "
                f"{SubtitleGen._ts_srt(c['endMs']/1000.0)}"
            )
            lines.append(c["text"])
            lines.append("")
        return "\n".join(lines)

    @staticmethod
    def _render_vtt(cues_ms: list[dict]) -> str:
        lines = ["WEBVTT", ""]
        for c in cues_ms:
            lines.append(
                f"{SubtitleGen._ts_vtt(c['startMs']/1000.0)} --> "
                f"{SubtitleGen._ts_vtt(c['endMs']/1000.0)}"
            )
            lines.append(c["text"])
            lines.append("")
        return "\n".join(lines)

    @staticmethod
    def _render_srt_word_highlight(cues: list[dict], style: str) -> str:
        lines: list[str] = []
        if style == "word_by_word":
            idx = 1
            for cue in cues:
                for w in cue.get("words", []):
                    lines.append(str(idx))
                    lines.append(
                        f"{SubtitleGen._ts_srt(w['start'])} --> {SubtitleGen._ts_srt(w['end'])}"
                    )
                    lines.append(w["word"])
                    lines.append("")
                    idx += 1
        else:  # karaoke
            for cue in cues:
                words = cue.get("words", [])
                if not words:
                    lines.append(str(cue["index"]))
                    lines.append(
                        f"{SubtitleGen._ts_srt(cue['start'])} --> {SubtitleGen._ts_srt(cue['end'])}"
                    )
                    lines.append(cue["text"])
                    lines.append("")
                    continue
                for wi, w in enumerate(words):
                    lines.append(str(cue["index"] * 100 + wi))
                    lines.append(
                        f"{SubtitleGen._ts_srt(w['start'])} --> {SubtitleGen._ts_srt(w['end'])}"
                    )
                    parts = []
                    for wj, ww in enumerate(words):
                        parts.append(f"<b>{ww['word']}</b>" if wj == wi else ww["word"])
                    lines.append(" ".join(parts))
                    lines.append("")
        return "\n".join(lines)

    @staticmethod
    def _render_vtt_word_highlight(cues: list[dict], style: str) -> str:
        lines = ["WEBVTT", ""]
        if style == "word_by_word":
            for cue in cues:
                for w in cue.get("words", []):
                    lines.append(
                        f"{SubtitleGen._ts_vtt(w['start'])} --> {SubtitleGen._ts_vtt(w['end'])}"
                    )
                    lines.append(w["word"])
                    lines.append("")
        else:
            for cue in cues:
                words = cue.get("words", [])
                if not words:
                    lines.append(
                        f"{SubtitleGen._ts_vtt(cue['start'])} --> {SubtitleGen._ts_vtt(cue['end'])}"
                    )
                    lines.append(cue["text"])
                    lines.append("")
                    continue
                for wi, w in enumerate(words):
                    lines.append(
                        f"{SubtitleGen._ts_vtt(w['start'])} --> {SubtitleGen._ts_vtt(w['end'])}"
                    )
                    parts = []
                    for wj, ww in enumerate(words):
                        parts.append(f"<b>{ww['word']}</b>" if wj == wi else ww["word"])
                    lines.append(" ".join(parts))
                    lines.append("")
        return "\n".join(lines)

    @staticmethod
    def _hmsms(seconds: float) -> tuple[int, int, int, int]:
        """Decompose seconds into (h, m, s, ms), rounding to whole ms first.

        Rounding to total milliseconds before splitting the fields lets the
        carry propagate: 0.9995s+ must become the next second (…,000), not a
        malformed 4-digit …,1000 with the seconds field left unincremented.
        """
        total_ms = int(round(max(0.0, seconds) * 1000))
        h, rem = divmod(total_ms, 3_600_000)
        m, rem = divmod(rem, 60_000)
        s, ms = divmod(rem, 1_000)
        return h, m, s, ms

    @classmethod
    def _ts_srt(cls, seconds: float) -> str:
        """Format seconds as SRT timestamp: HH:MM:SS,mmm"""
        h, m, s, ms = cls._hmsms(seconds)
        return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"

    @classmethod
    def _ts_vtt(cls, seconds: float) -> str:
        """Format seconds as VTT timestamp: HH:MM:SS.mmm"""
        h, m, s, ms = cls._hmsms(seconds)
        return f"{h:02d}:{m:02d}:{s:02d}.{ms:03d}"
