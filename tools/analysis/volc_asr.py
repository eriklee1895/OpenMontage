"""Volcengine Doubao Speech 2.0 录音文件识别 ASR — ported from vst project."""

# Reference implementation: ~/code/my_project/video-subtitle-tool/src/vst/asr/volc.py
#
# This tool wraps the Volcengine Doubao Speech 2.0 录音文件识别 (recording-file)
# ASR API (resource id `volc.seedasr.auc`). The upstream API is async
# (submit + poll); the BaseTool surface stays SYNC by polling internally.
#
# The HTTP client, audio-format probing, subtitle splitter, and SRT/VTT
# renderer are all inlined here — this file does NOT depend on the vst
# project at /Users/eriklee/code/my_project/video-subtitle-tool/.

from __future__ import annotations

import base64
import json
import os
import shutil
import subprocess
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable, Optional

import requests

from tools.base_tool import (
    BaseTool,
    Determinism,
    ExecutionMode,
    ResourceProfile,
    ResumeSupport,
    RetryPolicy,
    ToolResult,
    ToolRuntime,
    ToolStability,
    ToolStatus,
    ToolTier,
)


# ---------------------------------------------------------------------------
# Constants — endpoints, limits, polling knobs
# ---------------------------------------------------------------------------

VOLC_RESOURCE_ID = "volc.seedasr.auc"
VOLC_SUBMIT_URL = "https://openspeech.bytedance.com/api/v3/auc/bigmodel/submit"
VOLC_QUERY_URL = "https://openspeech.bytedance.com/api/v3/auc/bigmodel/query"

# Volcengine AUC standard-tier limits
MAX_AUDIO_DURATION_S = 18000          # 5 hours
MAX_AUDIO_SIZE_BYTES = 512 * 1024 * 1024  # 512 MB

# Polling
_POLL_TIMEOUT_FLOOR_S = 30 * 60           # 30 min floor
_POLL_BACKOFF_SCHEDULE = [5, 10, 20, 30]  # seconds
_POLL_MAX_CONSECUTIVE_FAILURES = 5
_SUBMIT_MAX_ATTEMPTS = 2
_SUBMIT_RETRY_SLEEP_S = 5.0
_HTTP_TIMEOUT_S = 60

# FFmpeg
_FFMPEG_TIMEOUT_S = 600
_FFPROBE_TIMEOUT_S = 30
_DEFAULT_AUDIO_FORMAT = "mp3"
_AUDIO_PRESETS: dict[str, dict[str, Optional[str]]] = {
    "opus": {"ext": "ogg", "codec": "libopus", "bitrate": "32k"},
    "mp3": {"ext": "mp3", "codec": "libmp3lame", "bitrate": "64k"},
    "wav": {"ext": "wav", "codec": "pcm_s16le", "bitrate": None},
}

# Subtitle splitter defaults
#
# Three presets:
#   "subtitle"   — YouTube/long-form: 20 chars, 7s (classic)
#   "chinese_pill" — tight single-line pill for Chinese documentaries (matches
#                    the chinese-subtitles skill: ~13 chars, 4s, Songti pill)
#   "long"       — relaxed, 30 chars, 10s (audiobook / doc with long lines)
#
# chinese_pill is what OpenMontage burns via Pillow or renders via
# <ChineseSubtitle>; use it by passing max_chars_per_line=13, max_duration_ms=4000,
# or by passing caption_style="chinese_pill".
_DEFAULT_MAX_CHARS = 20
_DEFAULT_MAX_DURATION_MS = 7000
_PRESETS: dict[str, tuple[int, int]] = {
    "subtitle": (20, 7000),
    "chinese_pill": (13, 4000),
    "long": (30, 10000),
}
_SHORT_CHARS = 8
_SHORT_DURATION_MS = 1500
_MAX_GAP_MS = 500
_MIN_SILENCE_GAP_MS = 300
# Strong (sentence-final) and weak (clause-internal) separators.
# Includes Chinese enumeration comma (、) and colon (：/：) which are natural breath points.
_STRONG_PUNCT = "。！？!?…"
_WEAK_PUNCT = "，；,;：:、—-"
_PUNCTUATIONS = _STRONG_PUNCT + _WEAK_PUNCT
_TRAILING_PUNCT_RE = __import__("re").compile(r"[，。！？；：、,.!?;:…—-]+$")

# Error-code classification
SUCCESS_CODE = 20000000
EMPTY_RESULT_CODES = {20000003, 45000002}
USER_ERROR_CODES = {45000001, 45000151}

# Extension → format string for the submit payload
_EXT_TO_FORMAT = {".ogg": "ogg", ".mp3": "mp3", ".wav": "wav"}

# Video extensions that need ffmpeg extraction
_VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".m4v", ".avi", ".flv"}

# Env vars (mirrors doubao_tts.py)
_PRIMARY_API_KEY_ENV = "VOLC_SPEECH_API_KEY"
_LEGACY_API_KEY_ENV = "DOUBAO_SPEECH_API_KEY"


# ---------------------------------------------------------------------------
# Internal exceptions
# ---------------------------------------------------------------------------


class _AsrError(Exception):
    def __init__(self, message: str, user_message: Optional[str] = None):
        super().__init__(message)
        self.user_message = user_message or message


class _AsrAuthError(_AsrError):
    pass


class _AsrUserError(_AsrError):
    pass


class _AsrTransientError(_AsrError):
    pass


class _AsrFatalError(_AsrError):
    pass


# ---------------------------------------------------------------------------
# Internal data models (lightweight — vst uses pydantic; we use dataclasses)
# ---------------------------------------------------------------------------


@dataclass
class _Word:
    text: str = ""
    start_time: int = 0
    end_time: int = 0
    blank_duration: int = 0


@dataclass
class _Utterance:
    text: str = ""
    start_time: int = 0
    end_time: int = 0
    definite: bool = True
    words: list[_Word] = field(default_factory=list)


def _parse_word(obj: dict) -> _Word:
    return _Word(
        text=obj.get("text", "") or "",
        start_time=int(obj.get("start_time", 0) or 0),
        end_time=int(obj.get("end_time", 0) or 0),
        blank_duration=int(obj.get("blank_duration", 0) or 0),
    )


def _parse_utterance(obj: dict) -> _Utterance:
    return _Utterance(
        text=obj.get("text", "") or "",
        start_time=int(obj.get("start_time", 0) or 0),
        end_time=int(obj.get("end_time", 0) or 0),
        definite=bool(obj.get("definite", True)),
        words=[_parse_word(w) for w in (obj.get("words") or [])],
    )


# ---------------------------------------------------------------------------
# Env-var resolution (mirrors doubao_tts.py)
# ---------------------------------------------------------------------------


def _read_env_file(path: Path, keys: Iterable[str]) -> Optional[str]:
    if not path.exists():
        return None
    try:
        for raw in path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[len("export "):].lstrip()
            if "=" not in line:
                continue
            k, _, v = line.partition("=")
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k in keys and v:
                return v
    except OSError:
        return None
    return None


def _resolve_api_key() -> Optional[str]:
    val = os.environ.get(_PRIMARY_API_KEY_ENV) or os.environ.get(_LEGACY_API_KEY_ENV)
    if val:
        return val
    candidates = [Path.cwd() / ".env", Path.home() / ".volcengine.env"]
    keys = {_PRIMARY_API_KEY_ENV, _LEGACY_API_KEY_ENV}
    for p in candidates:
        val = _read_env_file(p, keys)
        if val:
            return val
    return None


def _safe_error(msg: str) -> str:
    """Scrub api keys from error strings before they reach the user."""
    key = _resolve_api_key() or ""
    out = msg
    if key:
        out = out.replace(key, "***")
    return out


# ---------------------------------------------------------------------------
# FFmpeg helpers (inlined from vst)
# ---------------------------------------------------------------------------


def _ffmpeg_available() -> bool:
    return shutil.which("ffmpeg") is not None and shutil.which("ffprobe") is not None


def _probe_has_audio(media_path: Path) -> bool:
    try:
        out = subprocess.run(
            [
                "ffprobe", "-v", "error",
                "-show_entries", "stream=codec_type",
                "-of", "default=noprint_wrappers=1:nokey=1",
                str(media_path),
            ],
            capture_output=True, text=True, timeout=_FFPROBE_TIMEOUT_S, check=False,
        )
        return "audio" in (out.stdout or "").splitlines()
    except (subprocess.TimeoutExpired, FileNotFoundError):
        return False


def _probe_duration(media_path: Path) -> float:
    out = subprocess.run(
        [
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(media_path),
        ],
        capture_output=True, text=True, timeout=_FFPROBE_TIMEOUT_S, check=False,
    )
    raw = (out.stdout or "").strip()
    if not raw or raw == "N/A":
        raise _AsrFatalError(
            f"ffprobe could not determine duration of {media_path}",
            "Could not determine the duration of the audio/video file.",
        )
    try:
        return float(raw)
    except ValueError as exc:
        raise _AsrFatalError(f"ffprobe returned non-numeric duration: {raw!r}") from exc


def _extract_audio(video_path: Path, out_path: Path, audio_format: str) -> None:
    preset = _AUDIO_PRESETS[audio_format]
    cmd = [
        "ffmpeg", "-y", "-i", str(video_path), "-vn",
        "-af", "aresample=async=1:first_pts=0",
        "-ac", "1", "-ar", "16000",
        "-c:a", preset["codec"],
    ]
    if preset["bitrate"]:
        cmd += ["-b:a", preset["bitrate"]]
    cmd.append(str(out_path))
    proc = subprocess.run(
        cmd, capture_output=True, text=True, timeout=_FFMPEG_TIMEOUT_S, check=False,
    )
    if proc.returncode != 0:
        raise _AsrFatalError(
            f"ffmpeg failed (exit {proc.returncode}): {proc.stderr[-500:]}",
            "Audio extraction failed. Run with FFmpeg installed and a valid video.",
        )


# ---------------------------------------------------------------------------
# Volcengine ASR HTTP client (inlined from vst.asr.volc)
# ---------------------------------------------------------------------------


def _read_b64(path: Path) -> str:
    return base64.b64encode(path.read_bytes()).decode("ascii")


def _audio_format(path: Path) -> str:
    ext = path.suffix.lower()
    if ext not in _EXT_TO_FORMAT:
        raise _AsrUserError(
            f"Unsupported audio extension: {ext}",
            f"Audio file extension {ext} is not supported. Supported: .ogg, .mp3, .wav",
        )
    return _EXT_TO_FORMAT[ext]


def _classify_status_code(code: int, message: str) -> str:
    """Return 'success' | 'empty' | 'auth' | 'user' | 'transient'."""
    if code == SUCCESS_CODE:
        return "success"
    if code in EMPTY_RESULT_CODES:
        return "empty"
    if code in USER_ERROR_CODES:
        m = (message or "").lower()
        if any(t in m for t in ("auth", "api key", "unauthor", "apikey")):
            return "auth"
        return "user"
    return "transient"


def _check_http_status(resp: requests.Response) -> None:
    if resp.status_code == 200:
        return
    if resp.status_code in (401, 403):
        raise _AsrAuthError(
            f"HTTP {resp.status_code}: {resp.text[:200]}",
            "Authentication with Volcengine ASR failed. Check VOLC_SPEECH_API_KEY.",
        )
    if 400 <= resp.status_code < 500:
        raise _AsrUserError(
            f"HTTP {resp.status_code}: {resp.text[:200]}",
            f"Volcengine ASR rejected the request (HTTP {resp.status_code}).",
        )
    raise _AsrTransientError(
        f"HTTP {resp.status_code}: {resp.text[:200]}",
        f"Volcengine ASR server error (HTTP {resp.status_code}). Will retry.",
    )


def _submit(api_key: str, audio_path: Path) -> str:
    """Submit audio for ASR. Returns task_id (== request_id)."""
    request_id = uuid.uuid4().hex
    headers = {
        "X-Api-Key": api_key,
        "X-Api-Resource-Id": VOLC_RESOURCE_ID,
        "X-Api-Request-Id": request_id,
        "Content-Type": "application/json",
    }
    payload = {
        "audio": {
            "format": _audio_format(audio_path),
            "data": _read_b64(audio_path),
        },
        "request": {
            "model_name": "bigmodel",
            "enable_punc": True,
            "enable_itn": True,
            "enable_ddc": True,
        },
    }

    last_exc: Optional[Exception] = None
    for attempt in range(_SUBMIT_MAX_ATTEMPTS):
        try:
            resp = requests.post(
                VOLC_SUBMIT_URL, headers=headers, json=payload, timeout=_HTTP_TIMEOUT_S
            )
            _check_http_status(resp)
            raw = resp.headers.get("X-Api-Status-Code", "")
            try:
                code = int(raw)
            except ValueError:
                code = -1
            msg = resp.headers.get("X-Api-Message", "")
            klass = _classify_status_code(code, msg)
            if klass == "success":
                return request_id
            if klass == "auth":
                raise _AsrAuthError(f"submit auth-rejected ({code}): {msg}",
                                    "Volcengine ASR rejected your API key.")
            if klass == "user":
                raise _AsrUserError(f"submit user-rejected ({code}): {msg}",
                                    f"Volcengine ASR rejected the request: {msg}")
            # transient / empty → retry
            raise _AsrTransientError(f"submit transient ({code}): {msg}")
        except (_AsrAuthError, _AsrUserError):
            raise
        except (_AsrTransientError, requests.RequestException) as exc:
            last_exc = exc
            if attempt + 1 < _SUBMIT_MAX_ATTEMPTS:
                time.sleep(_SUBMIT_RETRY_SLEEP_S)
                continue
            raise _AsrTransientError(
                f"submit failed after {_SUBMIT_MAX_ATTEMPTS} attempts: {exc}",
                "Volcengine ASR submit failed after retries. Check network.",
            ) from last_exc
    raise _AsrTransientError("submit failed (unreachable)")


def _query(api_key: str, task_id: str) -> tuple[str, Optional[dict]]:
    """One-shot query. Returns ('DONE', body) | ('RUNNING', None) | ('EMPTY', None)."""
    headers = {
        "X-Api-Key": api_key,
        "X-Api-Resource-Id": VOLC_RESOURCE_ID,
        "X-Api-Request-Id": task_id,
    }
    resp = requests.post(VOLC_QUERY_URL, headers=headers, json={}, timeout=_HTTP_TIMEOUT_S)
    _check_http_status(resp)
    raw = resp.headers.get("X-Api-Status-Code", "")
    try:
        code = int(raw)
    except ValueError:
        raise _AsrTransientError(f"query: missing/invalid X-Api-Status-Code header: {raw!r}")
    msg = resp.headers.get("X-Api-Message", "")
    klass = _classify_status_code(code, msg)

    if klass == "success":
        body = resp.json() if resp.text else {}
        if isinstance(body, dict) and "result" in body and body.get("result") is not None:
            return ("DONE", body)
        return ("RUNNING", None)
    if klass == "empty":
        return ("EMPTY", None)
    if klass == "auth":
        raise _AsrAuthError(f"query auth-rejected ({code}): {msg}",
                            "Volcengine ASR rejected your API key.")
    if klass == "user":
        raise _AsrUserError(f"query user-rejected ({code}): {msg}",
                            f"Volcengine ASR rejected the query: {msg}")
    # Other 2xxxxxxx codes ("running") fall into transient — but vst treats as RUNNING.
    if 20000000 <= code < 30000000:
        return ("RUNNING", None)
    raise _AsrTransientError(f"query transient ({code}): {msg}")


def _poll(api_key: str, task_id: str, audio_duration_s: float) -> Optional[dict]:
    timeout_s = max(audio_duration_s * 1.5, _POLL_TIMEOUT_FLOOR_S)
    deadline = time.time() + timeout_s
    failures = 0
    backoff_idx = 0

    while time.time() < deadline:
        try:
            status, body = _query(api_key, task_id)
            failures = 0
            if status == "DONE":
                return body
            if status == "EMPTY":
                return None
            # RUNNING — sleep with current backoff
            time.sleep(_POLL_BACKOFF_SCHEDULE[min(backoff_idx, len(_POLL_BACKOFF_SCHEDULE) - 1)])
            backoff_idx = min(backoff_idx + 1, len(_POLL_BACKOFF_SCHEDULE) - 1)
        except _AsrTransientError:
            failures += 1
            if failures >= _POLL_MAX_CONSECUTIVE_FAILURES:
                raise _AsrFatalError(
                    f"poll: {_POLL_MAX_CONSECUTIVE_FAILURES} consecutive transient failures",
                    "Volcengine ASR keeps failing transiently. Try again later.",
                )
            time.sleep(_POLL_BACKOFF_SCHEDULE[min(backoff_idx, len(_POLL_BACKOFF_SCHEDULE) - 1)])
            backoff_idx = min(backoff_idx + 1, len(_POLL_BACKOFF_SCHEDULE) - 1)
    raise _AsrTransientError(
        f"poll timed out after {timeout_s:.0f}s",
        "Volcengine ASR did not finish in the expected window.",
    )


# ---------------------------------------------------------------------------
# Subtitle splitter (inlined from vst.subtitle.splitter)
# ---------------------------------------------------------------------------


def _exceeds(utt: _Utterance, max_chars: int, max_duration_ms: int) -> bool:
    if len(utt.text) > max_chars:
        return True
    if (utt.end_time - utt.start_time) > max_duration_ms:
        return True
    return False


def _word_char_boundaries(utt: _Utterance) -> list[int]:
    """Char positions where each ASR word ends (1-based offsets into utt.text)."""
    if not utt.words:
        return list(range(1, len(utt.text)))
    boundaries: list[int] = []
    cursor = 0
    text = utt.text
    for w in utt.words:
        if not w.text:
            continue
        # find this word's text starting at cursor (best-effort)
        idx = text.find(w.text, cursor)
        if idx < 0:
            cursor += len(w.text)
            boundaries.append(min(cursor, len(text)))
        else:
            cursor = idx + len(w.text)
            boundaries.append(cursor)
    return boundaries


def _find_punctuation_cut(text: str, max_chars: int) -> Optional[int]:
    """Find the punctuation cut closest to the text midpoint.

    Strong punctuation (。！？…) is preferred over weak (，；、：) when roughly
    equidistant. We no longer reject a candidate just because both halves exceed
    max_chars — recursive bisection will cut further until both halves fit.
    """
    del max_chars  # unused; kept for signature compat
    n = len(text)
    if n < 2:
        return None
    mid = n / 2
    best: Optional[int] = None
    best_score: tuple[float, int] = (float("inf"), 1)  # (distance-to-mid, weak(1)/strong(0))
    for i, ch in enumerate(text):
        if ch in _PUNCTUATIONS:
            cut = i + 1   # punctuation stays with the left segment
            if cut <= 0 or cut >= n:
                continue
            is_strong = ch in _STRONG_PUNCT
            dist = abs(cut - mid)
            # Strong punctuation ties break first; among same strength pick closest
            score = (dist, 0 if is_strong else 1)
            if score < best_score:
                best_score = score
                best = cut
    return best


def _find_silence_cut(utt: _Utterance, boundaries: list[int]) -> Optional[int]:
    if not utt.words:
        return None
    best: Optional[int] = None
    best_gap = _MIN_SILENCE_GAP_MS - 1
    cursor = 0
    text = utt.text
    for w in utt.words:
        if not w.text:
            continue
        idx = text.find(w.text, cursor)
        if idx < 0:
            cursor += len(w.text)
            end_pos = min(cursor, len(text))
        else:
            cursor = idx + len(w.text)
            end_pos = cursor
        if end_pos <= 0 or end_pos >= len(text):
            continue
        if end_pos not in boundaries:
            continue
        if w.blank_duration > best_gap:
            best_gap = w.blank_duration
            best = end_pos
    return best


def _interpolate_time(utt: _Utterance, cut_idx: int) -> int:
    total = len(utt.text)
    if total <= 0:
        return utt.start_time
    frac = cut_idx / total
    return utt.start_time + round((utt.end_time - utt.start_time) * frac)


def _cut_time_at(utt: _Utterance, cut_idx: int) -> int:
    """Find real word-end time at cut_idx; fall back to interpolation."""
    cursor = 0
    text = utt.text
    for w in utt.words:
        if not w.text:
            continue
        idx = text.find(w.text, cursor)
        if idx < 0:
            cursor += len(w.text)
            end_pos = cursor
        else:
            cursor = idx + len(w.text)
            end_pos = cursor
        if end_pos == cut_idx and w.end_time > 0 and w.start_time >= 0:
            return w.end_time
    return _interpolate_time(utt, cut_idx)


def _cut_at_char(utt: _Utterance, cut_idx: int) -> tuple[_Utterance, _Utterance]:
    cut_time = _cut_time_at(utt, cut_idx)
    left_text = utt.text[:cut_idx].strip()
    right_text = utt.text[cut_idx:].strip()
    # words: keep on each side those whose offset puts them on the correct side
    left_words: list[_Word] = []
    right_words: list[_Word] = []
    cursor = 0
    text = utt.text
    for w in utt.words:
        if not w.text:
            continue
        idx = text.find(w.text, cursor)
        if idx < 0:
            cursor += len(w.text)
            end_pos = cursor
        else:
            cursor = idx + len(w.text)
            end_pos = cursor
        if end_pos <= cut_idx:
            left_words.append(w)
        else:
            right_words.append(w)
    left = _Utterance(
        text=left_text,
        start_time=utt.start_time,
        end_time=cut_time,
        definite=utt.definite,
        words=left_words,
    )
    right = _Utterance(
        text=right_text,
        start_time=cut_time,
        end_time=utt.end_time,
        definite=utt.definite,
        words=right_words,
    )
    return left, right


def _split_utterance(utt: _Utterance, max_chars: int, max_duration_ms: int,
                     hard_midpoint_fallback: bool = True) -> list[_Utterance]:
    if not _exceeds(utt, max_chars, max_duration_ms):
        # Normalize: strip whitespace + trailing punctuation on leaf pieces
        cleaned = _TRAILING_PUNCT_RE.sub("", utt.text).strip()
        if not cleaned:
            return []
        if cleaned != utt.text:
            utt.text = cleaned
        return [utt]
    boundaries = _word_char_boundaries(utt)
    cut = _find_punctuation_cut(utt.text, max_chars)
    if cut is None:
        cut = _find_silence_cut(utt, boundaries)
    if cut is None or cut <= 0 or cut >= len(utt.text):
        # No natural cut. If chunk is only slightly over, keep it (avoid ugly
        # mid-word cuts). If substantially over, force a midpoint split so the
        # recursion can continue; final leaves will still exceed max_chars only
        # if they contain no punctuation and no silence at all.
        if hard_midpoint_fallback and len(utt.text) > max_chars + 4:
            cut = max(1, min(len(utt.text) - 1, len(utt.text) // 2))
        else:
            return [utt]
    left, right = _cut_at_char(utt, cut)
    if not left.text or not right.text:
        return [utt]
    out: list[_Utterance] = []
    out.extend(_split_utterance(left, max_chars, max_duration_ms, hard_midpoint_fallback))
    out.extend(_split_utterance(right, max_chars, max_duration_ms, hard_midpoint_fallback))
    return out


def _merge_short_pieces(pieces: list[_Utterance], max_chars: int, max_duration_ms: int) -> list[_Utterance]:
    if not pieces:
        return []
    merged: list[_Utterance] = [pieces[0]]
    for nxt in pieces[1:]:
        prev = merged[-1]
        gap = nxt.start_time - prev.end_time
        if gap > _MAX_GAP_MS:
            merged.append(nxt)
            continue
        prev_short = len(prev.text) < _SHORT_CHARS or (prev.end_time - prev.start_time) < _SHORT_DURATION_MS
        nxt_short = len(nxt.text) < _SHORT_CHARS or (nxt.end_time - nxt.start_time) < _SHORT_DURATION_MS
        if not (prev_short or nxt_short):
            merged.append(nxt)
            continue
        combined_text = (prev.text + nxt.text)
        combined_span = nxt.end_time - prev.start_time
        if len(combined_text) > max_chars or combined_span > max_duration_ms:
            merged.append(nxt)
            continue
        merged[-1] = _Utterance(
            text=combined_text,
            start_time=prev.start_time,
            end_time=nxt.end_time,
            definite=prev.definite and nxt.definite,
            words=prev.words + nxt.words,
        )
    return merged


# ---------------------------------------------------------------------------
# SRT / VTT renderers (inlined from vst.subtitle.renderer)
# ---------------------------------------------------------------------------


@dataclass
class _SubtitleEntry:
    index: int
    start_ms: int
    end_ms: int
    text: str


def _fmt_srt(ms: int) -> str:
    if ms < 0:
        ms = 0
    h, rem = divmod(ms, 3600_000)
    m, rem = divmod(rem, 60_000)
    s, msec = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{msec:03d}"


def _fmt_vtt(ms: int) -> str:
    if ms < 0:
        ms = 0
    h, rem = divmod(ms, 3600_000)
    m, rem = divmod(rem, 60_000)
    s, msec = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{msec:03d}"


def _utterances_to_entries(
    utterances: list[_Utterance],
    max_chars: int,
    max_duration_ms: int,
) -> list[_SubtitleEntry]:
    pieces: list[_Utterance] = []
    for u in utterances:
        for p in _split_utterance(u, max_chars, max_duration_ms):
            text = _TRAILING_PUNCT_RE.sub("", p.text).strip()
            if text:
                p.text = text
                pieces.append(p)
    pieces = _merge_short_pieces(pieces, max_chars, max_duration_ms)
    # Final trailing-punct strip after merge too
    for p in pieces:
        p.text = _TRAILING_PUNCT_RE.sub("", p.text).strip()
    return [
        _SubtitleEntry(
            index=i + 1,
            start_ms=p.start_time,
            end_ms=p.end_time,
            text=p.text,
        )
        for i, p in enumerate(pieces) if p.text
    ]


def _render_srt(entries: list[_SubtitleEntry]) -> str:
    if not entries:
        return ""
    lines: list[str] = []
    for e in entries:
        lines.append(str(e.index))
        lines.append(f"{_fmt_srt(e.start_ms)} --> {_fmt_srt(e.end_ms)}")
        lines.append(e.text)
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _render_vtt(entries: list[_SubtitleEntry]) -> str:
    lines = ["WEBVTT", ""]
    for e in entries:
        lines.append(f"{_fmt_vtt(e.start_ms)} --> {_fmt_vtt(e.end_ms)}")
        lines.append(e.text)
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


# ---------------------------------------------------------------------------
# Tool
# ---------------------------------------------------------------------------


class VolcAsr(BaseTool):
    name = "volc_asr"
    version = "0.1.0"
    tier = ToolTier.CORE
    capability = "analysis"
    provider = "volcengine"
    stability = ToolStability.BETA
    execution_mode = ExecutionMode.SYNC
    determinism = Determinism.DETERMINISTIC
    runtime = ToolRuntime.API

    dependencies: list[str] = []
    install_instructions = (
        "Set VOLC_SPEECH_API_KEY (same key used by doubao_tts). "
        "Requires ffmpeg in PATH for video input. "
        "Docs: https://www.volcengine.com/docs/6561/1354868"
    )
    agent_skills = ["volcengine-asr", "speech-to-text"]

    capabilities = [
        "transcribe",
        "word_timestamps",
        "language_detection",
    ]

    input_schema = {
        "type": "object",
        "required": ["input_path"],
        "properties": {
            "input_path": {"type": "string", "description": "Path to audio or video file"},
            "language": {
                "type": "string",
                "enum": ["auto", "zh", "en", "ja"],
                "default": "auto",
                "description": "Language hint (advisory — Volcengine auto-detects)",
            },
            "output_dir": {"type": "string", "description": "Directory for output files"},
            "emit_subtitles": {
                "type": "boolean",
                "default": True,
                "description": "Write <stem>.srt and <stem>.vtt next to the JSON",
            },
            "max_chars_per_line": {"type": "integer", "default": _DEFAULT_MAX_CHARS},
            "max_duration_ms": {"type": "integer", "default": _DEFAULT_MAX_DURATION_MS},
            "caption_style": {
                "type": "string",
                "enum": ["subtitle", "chinese_pill", "long"],
                "description": (
                    "Preset that sets max_chars_per_line / max_duration_ms together. "
                    "'chinese_pill' = 13 chars / 4000 ms (tight single-line Songti pill "
                    "for Chinese documentary narration, matches the chinese-subtitles skill). "
                    "Overrides explicit max_chars_per_line / max_duration_ms when set."
                ),
            },
            "audio_format": {
                "type": "string",
                "enum": list(_AUDIO_PRESETS.keys()),
                "default": _DEFAULT_AUDIO_FORMAT,
                "description": "Audio container/codec for ffmpeg-extracted files",
            },
        },
    }

    output_schema = {
        "type": "object",
        "properties": {
            "transcript_text": {"type": "string"},
            "segments": {"type": "array"},
            "word_timestamps": {"type": "array"},
            "captions": {
                "type": "array",
                "description": "Line-broken caption cues for Remotion <ChineseSubtitle> / Pillow burn: [{text,startMs,endMs}, ...]",
            },
            "language": {"type": "string"},
            "duration_seconds": {"type": "number"},
            "audio_path": {"type": "string"},
            "srt_path": {"type": ["string", "null"]},
            "vtt_path": {"type": ["string", "null"]},
            "json_path": {"type": "string"},
            "task_id": {"type": "string"},
            "model": {"type": "string"},
        },
    }

    resource_profile = ResourceProfile(
        cpu_cores=1, ram_mb=512, vram_mb=0, disk_mb=600, network_required=True,
    )
    retry_policy = RetryPolicy(max_retries=1, retryable_errors=["AsrTransientError"])
    resume_support = ResumeSupport.FROM_START
    idempotency_key_fields = ["input_path", "language", "audio_format"]
    side_effects = [
        "writes transcript JSON to output_dir",
        "optionally writes SRT/VTT subtitles",
        "may write an ffmpeg-extracted audio file to output_dir",
    ]
    fallback = "transcriber"
    user_visible_verification = [
        "Check transcript text against source audio",
        "Verify word/segment timestamps align with speech",
    ]

    # -- Status -----------------------------------------------------------------

    def get_status(self) -> ToolStatus:
        if not _resolve_api_key():
            return ToolStatus.UNAVAILABLE
        if not _ffmpeg_available():
            return ToolStatus.UNAVAILABLE
        return ToolStatus.AVAILABLE

    def estimate_runtime(self, inputs: dict[str, Any]) -> float:
        # Volcengine processes ~real-time-ish; assume a conservative 0.5x.
        return 90.0

    # -- Execute ---------------------------------------------------------------

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        start_ts = time.time()
        try:
            return self._execute_inner(inputs, start_ts)
        except _AsrError as exc:
            return ToolResult(
                success=False,
                error=_safe_error(exc.user_message),
                duration_seconds=round(time.time() - start_ts, 2),
            )
        except Exception as exc:  # noqa: BLE001
            return ToolResult(
                success=False,
                error=_safe_error(f"Unexpected error: {exc}"),
                duration_seconds=round(time.time() - start_ts, 2),
            )

    def _execute_inner(self, inputs: dict[str, Any], start_ts: float) -> ToolResult:
        api_key = _resolve_api_key()
        if not api_key:
            return ToolResult(
                success=False,
                error=(
                    f"{_PRIMARY_API_KEY_ENV} is not set. "
                    f"Also checked: {_LEGACY_API_KEY_ENV}, ./.env, ~/.volcengine.env."
                ),
            )
        if not _ffmpeg_available():
            return ToolResult(
                success=False,
                error="ffmpeg / ffprobe not found in PATH. Install ffmpeg to use volc_asr.",
            )

        input_path = Path(inputs["input_path"]).expanduser()
        if not input_path.exists():
            return ToolResult(success=False, error=f"Input file not found: {input_path}")

        output_dir = Path(inputs.get("output_dir") or input_path.parent).expanduser()
        output_dir.mkdir(parents=True, exist_ok=True)

        audio_format = inputs.get("audio_format", _DEFAULT_AUDIO_FORMAT)
        if audio_format not in _AUDIO_PRESETS:
            return ToolResult(
                success=False,
                error=f"Unknown audio_format {audio_format!r}. Valid: {list(_AUDIO_PRESETS)}",
            )

        emit_subtitles = inputs.get("emit_subtitles", True)
        # Resolve caption-style preset; explicit max_chars/max_duration_ms win when provided
        style = inputs.get("caption_style")
        if style and style in _PRESETS:
            default_chars, default_dur = _PRESETS[style]
        else:
            default_chars, default_dur = _DEFAULT_MAX_CHARS, _DEFAULT_MAX_DURATION_MS
        max_chars = int(inputs.get("max_chars_per_line", default_chars))
        max_duration_ms = int(inputs.get("max_duration_ms", default_dur))
        language_hint = inputs.get("language", "auto") or "auto"

        # ---- 1. Decide whether we need ffmpeg extraction --------------------
        ext = input_path.suffix.lower()
        needs_extract = (ext in _VIDEO_EXTS) or (ext not in _EXT_TO_FORMAT)
        if needs_extract:
            if not _probe_has_audio(input_path):
                return ToolResult(
                    success=False,
                    error=f"No audio stream found in {input_path}.",
                )
            preset_ext = _AUDIO_PRESETS[audio_format]["ext"]
            audio_path = output_dir / f"{input_path.stem}.{preset_ext}"
            try:
                _extract_audio(input_path, audio_path, audio_format)
            except subprocess.TimeoutExpired:
                return ToolResult(
                    success=False,
                    error=f"ffmpeg timed out after {_FFMPEG_TIMEOUT_S}s extracting audio.",
                )
        else:
            audio_path = input_path

        # ---- 2. Check duration / size limits --------------------------------
        try:
            duration_s = _probe_duration(audio_path)
        except _AsrError as exc:
            return ToolResult(success=False, error=exc.user_message)

        if duration_s > MAX_AUDIO_DURATION_S:
            return ToolResult(
                success=False,
                error=(
                    f"Audio is {duration_s:.0f}s; Volcengine standard tier accepts up to "
                    f"{MAX_AUDIO_DURATION_S}s (5h)."
                ),
            )
        size = audio_path.stat().st_size
        if size > MAX_AUDIO_SIZE_BYTES:
            return ToolResult(
                success=False,
                error=(
                    f"Audio is {size/1024/1024:.1f}MiB; Volcengine standard tier accepts up to "
                    f"{MAX_AUDIO_SIZE_BYTES//1024//1024}MiB."
                ),
            )

        # ---- 3. Submit + poll -----------------------------------------------
        task_id = _submit(api_key, audio_path)
        resp_body = _poll(api_key, task_id, audio_duration_s=duration_s)

        # ---- 4. Build normalized response -----------------------------------
        json_path = output_dir / f"{input_path.stem}_transcript.json"
        srt_path: Optional[Path] = None
        vtt_path: Optional[Path] = None

        if resp_body is None:
            # silent / empty audio — success with no segments
            result_data: dict[str, Any] = {
                "transcript_text": "",
                "segments": [],
                "word_timestamps": [],
                "captions": [],
                "language": language_hint if language_hint != "auto" else "",
                "duration_seconds": round(duration_s, 3),
                "audio_path": str(audio_path),
                "srt_path": None,
                "vtt_path": None,
                "json_path": str(json_path),
                "task_id": task_id,
                "model": VOLC_RESOURCE_ID,
                "raw_response": None,
            }
            json_path.write_text(json.dumps(result_data, indent=2, ensure_ascii=False), encoding="utf-8")
            return ToolResult(
                success=True,
                data=result_data,
                artifacts=[str(json_path)],
                duration_seconds=round(time.time() - start_ts, 2),
                model=VOLC_RESOURCE_ID,
            )

        # Parse Volcengine response shape
        result_blob = (resp_body.get("result") or {}) if isinstance(resp_body, dict) else {}
        audio_info = (resp_body.get("audio_info") or {}) if isinstance(resp_body, dict) else {}
        transcript_text = result_blob.get("text", "") or ""
        raw_utterances = result_blob.get("utterances") or []
        utterances = [_parse_utterance(u) for u in raw_utterances if isinstance(u, dict)]

        # Normalize segments → Transcriber-compatible shape
        segments: list[dict[str, Any]] = []
        word_timestamps: list[dict[str, Any]] = []
        for i, u in enumerate(utterances):
            seg: dict[str, Any] = {
                "id": i,
                "start": round(u.start_time / 1000.0, 3),
                "end": round(u.end_time / 1000.0, 3),
                "text": u.text.strip(),
            }
            if u.words:
                words_norm: list[dict[str, Any]] = []
                for w in u.words:
                    we = {
                        "word": w.text,
                        "start": round(w.start_time / 1000.0, 3),
                        "end": round(w.end_time / 1000.0, 3),
                        "probability": 1.0,
                    }
                    words_norm.append(we)
                    word_timestamps.append(we)
                seg["words"] = words_norm
            segments.append(seg)

        # ---- 5. Emit subtitles ----------------------------------------------
        captions: list[dict[str, Any]] = []
        if emit_subtitles and utterances:
            entries = _utterances_to_entries(utterances, max_chars, max_duration_ms)
            if entries:
                srt_path = output_dir / f"{input_path.stem}.srt"
                vtt_path = output_dir / f"{input_path.stem}.vtt"
                srt_path.write_text(_render_srt(entries), encoding="utf-8")
                vtt_path.write_text(_render_vtt(entries), encoding="utf-8")
                captions = [
                    {"text": e.text, "startMs": e.start_ms, "endMs": e.end_ms}
                    for e in entries
                ]

        # ---- 6. Build final ToolResult --------------------------------------
        duration_ms_from_info = int(audio_info.get("duration") or 0)
        if duration_ms_from_info > 0:
            duration_out = round(duration_ms_from_info / 1000.0, 3)
        else:
            duration_out = round(duration_s, 3)

        result_data = {
            "transcript_text": transcript_text,
            "segments": segments,
            "word_timestamps": word_timestamps,
            "captions": captions,
            "language": language_hint if language_hint != "auto" else "",
            "duration_seconds": duration_out,
            "audio_path": str(audio_path),
            "srt_path": str(srt_path) if srt_path else None,
            "vtt_path": str(vtt_path) if vtt_path else None,
            "json_path": str(json_path),
            "task_id": task_id,
            "model": VOLC_RESOURCE_ID,
            "raw_response": resp_body,
        }
        json_path.write_text(
            json.dumps(result_data, indent=2, ensure_ascii=False), encoding="utf-8"
        )

        artifacts = [str(json_path)]
        if srt_path:
            artifacts.append(str(srt_path))
        if vtt_path:
            artifacts.append(str(vtt_path))

        return ToolResult(
            success=True,
            data=result_data,
            artifacts=artifacts,
            duration_seconds=round(time.time() - start_ts, 2),
            model=VOLC_RESOURCE_ID,
        )
