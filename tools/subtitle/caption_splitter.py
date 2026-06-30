"""Shared caption-cue splitter for Chinese + English narration text.

Pure-Python text segmentation: given a single string of narration text, split it
into caption-sized chunks bounded by character count and optional target/max
duration. Punctuation-aware for Chinese (full-width ，。！？ etc.) with midpoint-
biased recursive bisection (inspired by the vst reference project at
~/code/my_project/video-subtitle-tool).

This module has NO imports from other OpenMontage tools and NO BaseTool subclass
— it is a plain Python module so any tool can import it without circular deps.

Two consumers:

  * :class:`TtsToCaptions`     (tools/audio/tts_to_captions.py) — ground-truth
    path.  Distributes time by character count because Doubao TTS does not
    return word-level timestamps.
  * :class:`VolcAsr`           (tools/analysis/volc_asr.py) — ASR path.  Uses
    the text splitter with an additional silence-cut hook supplied via
    ``word_boundaries`` and ``silence_gaps``, and aligns cut times to ASR word
    timestamps.

Algorithm (mirrors vst subtitle.splitter.split_utterance):

  1. Does the text fit (≤ target_chars AND ≤ max_duration_ms)? → emit as-is.
  2. Find punctuation cut: among all STRONG (。！？!?) and WEAK (，；;：:、……—)
     punctuation characters, pick the one that balances score: prefer cuts
     near the string midpoint, strongly prefer sentence-final punctuation.
  3. If no punctuation cut found and silence data is available, cut at the
     largest inter-word silence ≥ MIN_SILENCE_GAP_MS (300 ms).
  4. If neither found AND text exceeds hard_max_chars: hard midpoint split as
     last resort. Otherwise keep the long text (let renderer soft-wrap).
  5. Recurse on both pieces.
  6. Merge-short-pieces pass: greedily merge tiny fragments (< min_chunk_chars)
     onto the adjacent piece when combined fits thresholds and the gap is
     small (only relevant when silence/word timing is supplied; pure-text mode
     uses a char-proportional gap of 0).
  7. Optional trailing-punctuation strip (chinese_pill preset per the
     ``chinese-subtitles`` Layer 3 skill).
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Iterable, Literal, Optional

# ---------------------------------------------------------------------------
# Punctuation
# ---------------------------------------------------------------------------

# Strong (sentence-final) punctuation — preferred cut points.
STRONG_PUNCT = "。！？!?…"

# Weak (clause-internal) punctuation — secondary cut points.
# NOTE: em-dash (—— / —) is NOT a cut point; it is a dramatic pause that
# should stay attached to BOTH sides (we preserve it in the text rather than
# splitting on it).  The enumeration comma 、 IS a cut point for Chinese.
WEAK_PUNCT = "，；,;：:、"

ALL_PUNCT = STRONG_PUNCT + WEAK_PUNCT

# Characters that a caption block should NOT end with (Chinese particles /
# weak-ending characters). Ending on these feels like a stutter.
WEAK_ENDING_CHARS = set(
    "的了是在和把被从一这那也就都不还又个与而但为对将让向往到说着过给中里上下"
    "啊吧吗呢呀哦嗯嘛"  # sentence-final particles (only problematic mid-cue)
)

# Minimum silence gap (ms) to consider an inter-word boundary a cut point.
MIN_SILENCE_GAP_MS = 300

# Trailing-punctuation strip regex (used by chinese_pill preset per skill rule).
_TRAILING_PUNCT_RE = re.compile(r"[，。！？；：、,.!?;:…—\-]+$")

# Leading continuation marks (em-dash, leading comma) that should be merged
# back onto the previous cue.
_LEADING_CONT_RE = re.compile(r"^[———\-,，]+")


# ---------------------------------------------------------------------------
# Presets
# ---------------------------------------------------------------------------

CaptionPreset = Literal["subtitle", "chinese_pill", "long"]


@dataclass(frozen=True)
class SplitterConfig:
    """Tunable thresholds for caption splitting."""

    name: str
    target_chars: int
    hard_max_chars: int
    max_duration_ms: int
    min_chunk_chars: int = 4
    inter_chunk_gap_ms: int = 60
    strip_trailing_punct: bool = False
    # Weight bonus for strong punctuation (lower score = preferred cut).
    # A strong punct at distance D scores as if it were D/strong_punct_bonus
    # chars from midpoint relative to a weak punct.
    strong_punct_bonus: float = 2.0
    # Whether to hard-split when no punct/silence cut exists and text exceeds
    # hard_max_chars. Vst sets this to False ("give up, let renderer wrap");
    # our chinese_pill preset sets True because the Songti pill has no wrap.
    hard_midpoint_fallback: bool = True


def resolve_config(
    preset: CaptionPreset | SplitterConfig | None = None,
    *,
    target_chars: int | None = None,
    hard_max_chars: int | None = None,
    max_duration_ms: int | None = None,
    strip_trailing_punct: bool | None = None,
) -> SplitterConfig:
    """Resolve a :class:`SplitterConfig` from a preset name/object with overrides."""
    if preset is None:
        cfg = PRESETS["chinese_pill"]
    elif isinstance(preset, SplitterConfig):
        cfg = preset
    else:
        cfg = PRESETS[preset]
    return SplitterConfig(
        name=cfg.name,
        target_chars=target_chars or cfg.target_chars,
        hard_max_chars=hard_max_chars or cfg.hard_max_chars,
        max_duration_ms=max_duration_ms or cfg.max_duration_ms,
        min_chunk_chars=cfg.min_chunk_chars,
        inter_chunk_gap_ms=cfg.inter_chunk_gap_ms,
        strip_trailing_punct=cfg.strip_trailing_punct
        if strip_trailing_punct is None
        else strip_trailing_punct,
        strong_punct_bonus=cfg.strong_punct_bonus,
        hard_midpoint_fallback=cfg.hard_midpoint_fallback,
    )


PRESETS: dict[str, SplitterConfig] = {
    "subtitle": SplitterConfig(
        name="subtitle",
        # vst-compatible: split trigger at 20 chars; hard cap 20.
        target_chars=20,
        hard_max_chars=20,
        max_duration_ms=7000,
        min_chunk_chars=4,
        inter_chunk_gap_ms=60,
        strip_trailing_punct=False,
        hard_midpoint_fallback=False,
    ),
    "chinese_pill": SplitterConfig(
        name="chinese_pill",
        target_chars=13,
        hard_max_chars=22,
        max_duration_ms=4000,
        min_chunk_chars=4,
        inter_chunk_gap_ms=60,
        strip_trailing_punct=True,
        hard_midpoint_fallback=True,
    ),
    "long": SplitterConfig(
        name="long",
        target_chars=30,
        hard_max_chars=30,
        max_duration_ms=10000,
        min_chunk_chars=5,
        inter_chunk_gap_ms=80,
        strip_trailing_punct=False,
        hard_midpoint_fallback=False,
    ),
}


# ---------------------------------------------------------------------------
# Pure-text splitting (no word timings needed)
# ---------------------------------------------------------------------------


@dataclass
class CaptionCue:
    """A single caption cue.

    Canonical cue shape shared across OpenMontage — mirrors the TypeScript
    ``CaptionCue`` interface in
    ``remotion-composer/src/components/ChineseSubtitle.tsx``.
    """

    text: str
    startMs: int
    endMs: int

    def to_dict(self) -> dict:
        return {"text": self.text, "startMs": int(self.startMs), "endMs": int(self.endMs)}


# Optional hook type for silence-aware splitting (used by VolcAsr).
# Maps character offset (after N chars) to inter-word gap in ms.
SilenceMap = dict[int, int]


def split_text(
    text: str,
    config: SplitterConfig,
    silence_gaps: SilenceMap | None = None,
) -> list[str]:
    """Split ``text`` into caption-sized text chunks.

    Uses recursive midpoint-biased bisection at punctuation, with optional
    silence cuts (via ``silence_gaps``) and hard midpoint fallback.
    Returns a list of clean text strings.
    """
    text = text.strip()
    if not text:
        return []
    pieces = _bisect(text, config, silence_gaps or {})
    pieces = _merge_short_pieces(pieces, config, silence_gaps or {})
    if config.strip_trailing_punct:
        pieces = [_TRAILING_PUNCT_RE.sub("", p).strip() for p in pieces]
    else:
        pieces = [p.strip() for p in pieces]
    return [p for p in pieces if p]


def _bisect(text: str, cfg: SplitterConfig, silence: SilenceMap) -> list[str]:
    """Recursively split text when it exceeds the accept threshold.

    For presets where target_chars == hard_max_chars (vst-compat strict mode),
    that threshold is the split trigger. For chinese_pill where target < hard_max,
    allow up to hard_max_chars before recursing — this absorbs fragments and
    avoids producing orphaned short pieces.
    """
    accept = cfg.hard_max_chars
    if len(text) <= accept:
        return [text]
    cut = _find_punctuation_cut(text, cfg)
    if cut is None and silence:
        cut = _find_silence_cut(text, silence)
    if cut is None:
        if cfg.hard_midpoint_fallback and len(text) > cfg.hard_max_chars:
            cut = _best_effort_midpoint(text, cfg)
        else:
            return [text]  # give up — keep long
    if cut is None or cut <= 0 or cut >= len(text):
        return [text]
    left = text[:cut]
    right = text[cut:]
    return _bisect(left, cfg, silence) + _bisect(right, cfg, silence)


def _find_punctuation_cut(text: str, cfg: SplitterConfig) -> int | None:
    """Find the best punctuation cut: position AFTER the punctuation character.

    Scores every punctuation char by (distance_to_mid, tier) where tier=0 for
    STRONG and tier=1 for WEAK. STRONG punct at distance D is preferred over
    WEAK punct at distance D * (1 - epsilon) — i.e. we strongly prefer sentence
    boundaries but will take a mid-sentence comma if it is much closer to the
    midpoint than any period.
    """
    mid = len(text) / 2.0
    best: tuple[float, int] | None = None  # (score, position_after)
    for i, ch in enumerate(text):
        if ch not in ALL_PUNCT:
            continue
        pos_after = i + 1
        if pos_after >= len(text):
            continue  # don't cut at very end
        dist = abs(pos_after - mid)
        tier = 0 if ch in STRONG_PUNCT else 1
        # Strong punct bonus: divide distance by bonus so strong punct wins
        # ties against weak punct at similar distances.
        effective_dist = dist / cfg.strong_punct_bonus if tier == 0 else dist
        # Avoid producing pieces shorter than min_chunk_chars on either side.
        if pos_after < cfg.min_chunk_chars or (len(text) - pos_after) < cfg.min_chunk_chars:
            continue
        score = effective_dist + tier * 0.01
        if best is None or score < best[0]:
            best = (score, pos_after)
    return best[1] if best else None


def _find_silence_cut(text: str, silence: SilenceMap) -> int | None:
    """Find the largest inter-word silence gap ≥ MIN_SILENCE_GAP_MS at a valid
    character boundary. Returns position after the silence (char index)."""
    best_gap = 0
    best_pos = -1
    for pos, gap in silence.items():
        if gap < MIN_SILENCE_GAP_MS:
            continue
        if pos <= 0 or pos >= len(text):
            continue
        if gap > best_gap:
            best_gap = gap
            best_pos = pos
    return best_pos if best_pos > 0 else None


def _best_effort_midpoint(text: str, cfg: SplitterConfig) -> int | None:
    """Hard midpoint cut, biased away from weak-ending characters and toward
    the nearest valid character boundary."""
    if len(text) <= cfg.target_chars:
        return None
    # Start at target_chars and scan ±3 chars to find a position that does not
    # end on a weak-ending character and leaves ≥ min_chunk_chars on both sides.
    ideal = cfg.target_chars
    best: int | None = None
    for delta in range(0, 4):
        for candidate in (ideal + delta, ideal - delta):
            if candidate < cfg.min_chunk_chars:
                continue
            if candidate > len(text) - cfg.min_chunk_chars:
                continue
            if text[candidate - 1] in WEAK_ENDING_CHARS:
                continue
            if best is None or abs(candidate - ideal) < abs(best - ideal):
                best = candidate
    if best is None:
        # Fallback to raw target_chars even if it lands on weak character.
        best = max(cfg.min_chunk_chars, min(cfg.target_chars, len(text) - cfg.min_chunk_chars))
    return best


def _merge_short_pieces(
    pieces: list[str], cfg: SplitterConfig, silence: SilenceMap
) -> list[str]:
    """Greedily merge short (< min_chunk_chars) or continuation-dash-leading
    pieces onto neighbors, provided combined length ≤ hard_max_chars."""
    if not pieces:
        return pieces
    out: list[str] = [pieces[0]]
    for cur in pieces[1:]:
        prev = out[-1]
        # Always-merge: continuation punctuation at start of current piece
        if _LEADING_CONT_RE.match(cur):
            merged = _LEADING_CONT_RE.sub("", cur)
            out[-1] = prev + cur if True else prev + merged  # keep the dash
            continue
        # Merge if either side is short enough
        prev_short = len(prev) < cfg.min_chunk_chars
        cur_short = len(cur) < cfg.min_chunk_chars
        if (prev_short or cur_short) and len(prev) + len(cur) <= cfg.hard_max_chars:
            out[-1] = prev + cur
        else:
            out.append(cur)
    # Second pass: merge forward any remaining orphan pieces that are still short
    # (e.g., if the first piece is short but the above pass went backward).
    changed = True
    while changed:
        changed = False
        for i in range(len(out) - 1):
            if len(out[i]) < cfg.min_chunk_chars and len(out[i]) + len(out[i + 1]) <= cfg.hard_max_chars:
                out[i + 1] = out[i] + out[i + 1]
                out.pop(i)
                changed = True
                break
    return out


# ---------------------------------------------------------------------------
# Time distribution (used by ground-truth TTS path)
# ---------------------------------------------------------------------------


def distribute_time(
    chunks: list[str],
    start_ms: int,
    end_ms: int,
    config: SplitterConfig,
) -> list[CaptionCue]:
    """Distribute ``[start_ms, end_ms]`` across ``chunks`` proportionally by
    character count. Adds small inter-chunk gaps for visual crispness.

    This is the FALLBACK path when word-level timestamps are unavailable.
    Prefer :func:`align_chunks_to_words` when real word timings exist.
    """
    if not chunks:
        return []
    total_chars = sum(len(c) for c in chunks)
    span = end_ms - start_ms
    gap = config.inter_chunk_gap_ms
    usable = span - gap * (len(chunks) - 1)
    min_dur = config.max_duration_ms // 5  # 20% of max as floor
    if usable < len(chunks) * min_dur:
        usable = span
        gap = 0
    cursor = start_ms
    out: list[CaptionCue] = []
    for i, c in enumerate(chunks):
        if i == len(chunks) - 1:
            ce = end_ms
        else:
            ce = int(cursor + usable * len(c) / total_chars)
        out.append(CaptionCue(text=c, startMs=int(cursor), endMs=int(ce)))
        cursor = ce + gap
    return out


def align_chunks_to_words(
    chunks: list[str],
    words: list[dict],
    act_start_ms: int,
    act_end_ms: int,
    config: SplitterConfig,
) -> list[CaptionCue]:
    """Align pre-split ``chunks`` to per-word timestamps from the TTS engine.

    ``words`` is a list of dicts with ``word`` (text substring), ``startMs``,
    ``endMs`` (millisecond-accurate, already normalized from the wire format),
    and optional ``confidence``. The words cover the narration starting at
    ``act_start_ms`` (absolute timeline) and ending near ``act_end_ms``.

    Strategy: walk the reconstructed word-stream string; for each chunk, locate
    its span within the stream by character offset; pick the first word whose
    endMs >= chunk start and the last word whose startMs <= chunk end; fall back
    to :func:`distribute_time` when alignment fails (e.g. words are empty or
    text diverges).

    Punctuation in chunks matches punctuation attached to words (Doubao attaches
    commas/periods to the preceding word — e.g. word ``"年，"``), so we strip
    punctuation when comparing but keep the original chunk text in the cue.
    """
    if not chunks:
        return []
    if not words:
        return distribute_time(chunks, act_start_ms, act_end_ms, config)

    # Build a flat text string from words, tracking char offset → word index.
    flat = ""
    w_starts: list[int] = []  # char offset in `flat` where word i begins
    w_ends: list[int] = []    # char offset + len(word)
    for w in words:
        w_starts.append(len(flat))
        flat += w["word"]
        w_ends.append(len(flat))
    flat_len = len(flat)

    def find_span(target: str, search_from: int) -> tuple[int, int] | None:
        """Find start/end char offsets of `target` in `flat`, starting at
        `search_from`. Strips punctuation/spaces from both sides when matching
        to handle chunks like "新生的唐" vs a word stream that has the same
        characters (punctuation stays attached to words per Doubao)."""
        # Normalize: keep only CJK/alphanumerics for comparison.
        def norm(s: str) -> str:
            import re as _re
            return _re.sub(r"[\s，。！？!？；;：:、…—\-_.\"'()（）\[\]【】《》<>?,]*", "", s)
        t = norm(target)
        if not t:
            return None
        hay = norm(flat[search_from:])
        idx = hay.find(t)
        if idx < 0:
            return None
        # Map back: find char position in flat (pre-normalization).
        # Walk the un-normed flat starting at search_from, counting non-punct
        # chars until we reach `idx`.
        ci = 0  # normed-char index within hay
        abs_start = search_from
        while abs_start < flat_len and ci < idx:
            if norm(flat[abs_start]):
                ci += 1
            abs_start += 1
        # Now find abs_end by walking len(t) more non-punct chars.
        abs_end = abs_start
        remain = len(t)
        while abs_end < flat_len and remain > 0:
            if norm(flat[abs_end]):
                remain -= 1
            abs_end += 1
        return (abs_start, abs_end)

    gap = config.inter_chunk_gap_ms
    out: list[CaptionCue] = []
    search_from = 0
    for i, chunk in enumerate(chunks):
        span = find_span(chunk, search_from)
        if span is None:
            # Fallback for this chunk: distribute proportional within act.
            # Easiest correct fallback: give up on whole-word alignment and
            # fall back to char-proportional for the entire remainder.
            remaining = chunks[i:]
            sub_start = words[-1]["endMs"] if out else act_start_ms
            fb = distribute_time(remaining, sub_start, act_end_ms, config)
            out.extend(fb)
            break
        c_start_ch, c_end_ch = span
        search_from = c_end_ch
        # Find word indices that overlap this span.
        first_wi = None
        last_wi = None
        for wi, (ws, we) in enumerate(zip(w_starts, w_ends)):
            # Word starts before chunk ends AND word ends after chunk starts
            if ws < c_end_ch and we > c_start_ch:
                if first_wi is None:
                    first_wi = wi
                last_wi = wi
        if first_wi is None or last_wi is None:
            # Alignment degenerate; fall back to proportional for remainder.
            remaining = chunks[i:]
            sub_start = out[-1].endMs if out else act_start_ms
            fb = distribute_time(remaining, sub_start, act_end_ms, config)
            out.extend(fb)
            break
        cue_start = int(words[first_wi]["startMs"])
        cue_end = int(words[last_wi]["endMs"])
        # Clamp to act timeline
        cue_start = max(cue_start, act_start_ms)
        cue_end = min(cue_end, act_end_ms)
        if out:
            # Avoid overlap with previous cue
            prev_end = out[-1].endMs
            if cue_start < prev_end + gap:
                cue_start = prev_end + gap
            if cue_start >= cue_end:
                cue_start = prev_end + gap if prev_end + gap < cue_end else (prev_end + cue_end) // 2
        out.append(CaptionCue(text=chunk, startMs=cue_start, endMs=cue_end))
    return out


# ---------------------------------------------------------------------------
# One-shot convenience
# ---------------------------------------------------------------------------


def make_cues_for_text(
    text: str,
    start_ms: int,
    end_ms: int,
    preset: CaptionPreset | SplitterConfig = "chinese_pill",
    silence_gaps: SilenceMap | None = None,
    words: list[dict] | None = None,
) -> list[CaptionCue]:
    """Split ``text`` and distribute ``[start_ms, end_ms]`` over the chunks.

    When ``words`` (per-word timestamps from the TTS engine, each
    ``{word, startMs, endMs, confidence?}``) is provided and non-empty, chunks
    are aligned to real word boundaries via :func:`align_chunks_to_words`
    instead of char-proportional distribution.
    """
    cfg = resolve_config(preset)
    chunks = split_text(text, cfg, silence_gaps=silence_gaps)
    if words:
        return align_chunks_to_words(chunks, words, start_ms, end_ms, cfg)
    return distribute_time(chunks, start_ms, end_ms, cfg)


def cues_to_dicts(cues: Iterable[CaptionCue]) -> list[dict]:
    return [c.to_dict() for c in cues]
