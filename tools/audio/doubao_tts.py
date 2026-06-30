"""Doubao / Volcengine seed-tts-2.0 text-to-speech provider tool.

Uses the modern unidirectional streaming endpoint
(`https://openspeech.bytedance.com/api/v3/tts/unidirectional`) with the
`X-Api-Key` / `X-Api-Resource-Id` header flow. Audio is returned as
base64-encoded chunks inside an NDJSON-style chunked HTTP response and is
reassembled into a single MP3 (default) on disk.
"""

from __future__ import annotations

import base64
import json
import os
import time
import uuid
from pathlib import Path
from typing import Any

from tools.base_tool import (
    BaseTool,
    Determinism,
    ExecutionMode,
    ResourceProfile,
    RetryPolicy,
    ToolResult,
    ToolRuntime,
    ToolStability,
    ToolStatus,
    ToolTier,
)


class DoubaoTTS(BaseTool):
    name = "doubao_tts"
    version = "0.2.0"
    tier = ToolTier.VOICE
    capability = "tts"
    provider = "doubao"
    stability = ToolStability.BETA
    execution_mode = ExecutionMode.ASYNC
    determinism = Determinism.STOCHASTIC
    runtime = ToolRuntime.API

    dependencies = []
    install_instructions = (
        "Set VOLC_SPEECH_API_KEY to a Volcengine Speech API Key for seed-tts-2.0.\n"
        "  - The legacy env var DOUBAO_SPEECH_API_KEY is still accepted as a fallback.\n"
        "  - Resolution order: VOLC_SPEECH_API_KEY (env), DOUBAO_SPEECH_API_KEY (env),\n"
        "    then .env in the project root, then ~/.volcengine.env.\n"
        "Optional: set VOLC_SPEECH_VOICE_TYPE (or legacy DOUBAO_SPEECH_VOICE_TYPE)\n"
        "to override the default speaker. Default: zh_female_vv_uranus_bigtts (Vivi 2.0).\n"
        "Use the new-console X-Api-Key flow; do NOT pass app id / access token as the API key."
    )
    fallback = "google_tts"
    fallback_tools = ["google_tts", "elevenlabs_tts", "openai_tts", "piper_tts"]
    agent_skills = ["volcengine-tts", "doubao-tts", "text-to-speech"]

    capabilities = [
        "text_to_speech",
        "voice_selection",
        "multilingual",
    ]
    supports = {
        "voice_cloning": False,
        "multilingual": True,
        "offline": False,
        "native_audio": True,
        # Per-character timestamps via audio_params.enable_subtitle=true on the
        # HTTP unidirectional endpoint. Stream returns sentence.words[] with
        # {word, startTime, endTime, confidence} (seconds) per sentence frame.
        # Verified 2026-06 against https://www.volcengine.com/docs/6561/2528925.
        # Sidecar written to <output_path>.words.json (ms units) for
        # TtsToCaptions word-aligned cue timing.
        "timestamps": True,
        # Single-request text length is bounded (~300 CJK chars). Longer text
        # must be split by the caller at sentence boundaries (。) and composed
        # as multiple acts in the TTS manifest; TtsToCaptions handles that.
        "long_text_single_request": False,
    }
    best_for = [
        "natural Mandarin narration (seed-tts-2.0 Uranus voices)",
        "multilingual narration across Chinese, English, Japanese, Spanish, Indonesian, Portuguese, Korean and Chinese dialects",
        "expressive character voiceovers via seed-tts-2.0-expressive",
        "long-form explainer narration with 80+ Uranus speaker IDs",
    ]
    not_good_for = [
        "fully offline production",
        "voice clone matching",
        "real-time interactive speech playback",
    ]

    input_schema = {
        "type": "object",
        "required": ["text"],
        "properties": {
            "text": {"type": "string", "description": "Text to convert to speech"},
            "voice_id": {
                "type": "string",
                "description": (
                    "seed-tts-2.0 speaker id, e.g. zh_female_vv_uranus_bigtts (Vivi 2.0), "
                    "en_female_dacey_uranus_bigtts (Dacey, en-US). Defaults to "
                    "VOLC_SPEECH_VOICE_TYPE / DOUBAO_SPEECH_VOICE_TYPE or "
                    "zh_female_vv_uranus_bigtts."
                ),
            },
            "language": {
                "type": "string",
                "description": (
                    "Optional explicit language hint passed as req_params.explicit_language "
                    "(e.g. zh-cn, en-US, ja-jp)."
                ),
            },
            "model": {
                "type": "string",
                "enum": ["seed-tts-2.0-standard", "seed-tts-2.0-expressive"],
                "default": "seed-tts-2.0-standard",
                "description": "seed-tts-2.0 model variant. 'expressive' supports stronger emotion / styling.",
            },
            "resource_id": {
                "type": "string",
                "default": "seed-tts-2.0",
                "description": "Volcengine X-Api-Resource-Id. Keep as seed-tts-2.0 for Uranus voices.",
            },
            "format": {
                "type": "string",
                "default": "mp3",
                "enum": ["mp3", "ogg_opus", "pcm", "wav"],
            },
            "sample_rate": {
                "type": "integer",
                "default": 24000,
                "enum": [8000, 16000, 22050, 24000, 32000, 44100, 48000],
            },
            "speech_rate": {
                "type": "integer",
                "default": 0,
                "minimum": -50,
                "maximum": 100,
                "description": "seed-tts-2.0 speech rate. 0 = normal, positive = faster.",
            },
            "loudness_rate": {
                "type": "integer",
                "default": 0,
                "description": "Output loudness adjustment. 0 = default.",
            },
            "pitch": {
                "type": "integer",
                "default": 0,
                "description": "Pitch adjustment passed under post_process.pitch when non-zero.",
            },
            "context_texts": {
                "type": "array",
                "items": {"type": "string"},
                "description": (
                    "Optional voice instruction snippets passed as req_params.context_texts, "
                    "e.g. ['用温柔的语气说话']."
                ),
            },
            "ssml": {
                "type": "boolean",
                "default": False,
                "description": "Treat input text as SSML.",
            },
            "disable_markdown_filter": {
                "type": "boolean",
                "default": False,
            },
            "disable_emoji_filter": {
                "type": "boolean",
                "default": False,
            },
            "aigc_watermark": {
                "type": "boolean",
                "default": False,
            },
            "enable_latex_tn": {
                "type": "boolean",
                "default": False,
            },
            "latex_parser": {
                "type": "string",
                "enum": ["v1", "v2"],
                "description": "Force latex parser version. v2 also disables markdown filter.",
            },
            "silence_duration": {
                "type": "integer",
                "description": "Optional trailing silence in ms, forwarded inside req_params.additions.",
            },
            "enable_subtitle": {
                "type": "boolean",
                "default": True,
                "description": (
                    "If true (default), request per-character timestamps in the response "
                    "stream. Parsed into <output_path>.words.json as "
                    "[{word,startMs,endMs,confidence}] and consumed by TtsToCaptions for "
                    "phoneme-accurate cue timing. Costs nothing extra (same billing, same "
                    "audio bytes), adds ~600ms tail latency (forced alignment after audio "
                    "finishes; first-byte time unchanged). Set false for low-latency/realtime "
                    "use or benchmark baselines — then TtsToCaptions silently falls back to "
                    "char-proportional timing (blunter cut points, no error; observable via "
                    "its word_aligned_acts/char_proportional_acts output counts)."
                ),
            },
            "output_path": {"type": "string"},
            "request_id": {
                "type": "string",
                "description": "Optional override for X-Api-Request-Id (defaults to a new uuid4).",
            },
        },
    }

    output_schema = {
        "type": "object",
        "properties": {
            "audio_path": {"type": "string"},
            "output": {"type": "string"},
            "duration_ms": {"type": ["integer", "null"]},
            "speaker": {"type": "string"},
            "format": {"type": "string"},
            "sample_rate": {"type": "integer"},
            "log_id": {"type": ["string", "null"]},
            "text_words": {"type": ["integer", "null"]},
            "words_path": {
                "type": ["string", "null"],
                "description": (
                    "Path to sidecar JSON holding per-word timestamps "
                    "[{word,startMs,endMs,confidence}]. Only present when "
                    "enable_subtitle is true and the endpoint returns words."
                ),
            },
            "word_count": {
                "type": "integer",
                "description": (
                    "Number of per-character timestamp entries written to words_path. "
                    "0 when enable_subtitle is false (no words sidecar). "
                    "For the billed character count see text_words."
                ),
            },
        },
    }
    artifact_schema = {
        "type": "array",
        "items": {"type": "string"},
    }

    resource_profile = ResourceProfile(
        cpu_cores=1, ram_mb=256, vram_mb=0, disk_mb=50, network_required=True
    )
    retry_policy = RetryPolicy(
        max_retries=3,
        backoff_seconds=1.0,
        retryable_errors=["timeout", "rate_limit", "55000000", "internal"],
    )
    idempotency_key_fields = ["text", "voice_id", "resource_id", "model", "speech_rate", "sample_rate"]
    side_effects = [
        "writes audio file to output_path",
        "calls Volcengine seed-tts-2.0 unidirectional streaming endpoint",
    ]
    user_visible_verification = [
        "Listen to generated audio for naturalness, language, and pacing",
        "Check that the saved file plays end-to-end and matches the requested format",
    ]
    quality_score = 0.9
    latency_p50_seconds = 4.0

    TTS_URL = "https://openspeech.bytedance.com/api/v3/tts/unidirectional"
    DEFAULT_RESOURCE_ID = "seed-tts-2.0"
    DEFAULT_MODEL = "seed-tts-2.0-standard"
    DEFAULT_VOICE = "zh_female_vv_uranus_bigtts"
    PRIMARY_API_KEY_ENV = "VOLC_SPEECH_API_KEY"
    LEGACY_API_KEY_ENV = "DOUBAO_SPEECH_API_KEY"
    PRIMARY_VOICE_ENV = "VOLC_SPEECH_VOICE_TYPE"
    LEGACY_VOICE_ENV = "DOUBAO_SPEECH_VOICE_TYPE"
    API_SUCCESS_CODES = {0, 20000000}
    MAX_RETRIES = 3

    # ------------------------------------------------------------------
    # availability + cost
    # ------------------------------------------------------------------

    def get_status(self) -> ToolStatus:
        if self._resolve_api_key():
            return ToolStatus.AVAILABLE
        return ToolStatus.UNAVAILABLE

    def estimate_cost(self, inputs: dict[str, Any]) -> float:
        return round(len(inputs.get("text", "")) * 0.000015, 4)

    # ------------------------------------------------------------------
    # execute
    # ------------------------------------------------------------------

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        api_key = self._resolve_api_key()
        if not api_key:
            return ToolResult(
                success=False,
                error=f"{self.PRIMARY_API_KEY_ENV} not set. " + self.install_instructions,
            )

        text = (inputs or {}).get("text")
        if not text or not str(text).strip():
            return ToolResult(success=False, error="Doubao TTS requires non-empty 'text'.")

        voice_id = (
            inputs.get("voice_id")
            or os.environ.get(self.PRIMARY_VOICE_ENV)
            or os.environ.get(self.LEGACY_VOICE_ENV)
            or self.DEFAULT_VOICE
        )

        start = time.time()
        try:
            result = self._generate(inputs, api_key=api_key, voice_id=voice_id)
        except Exception as exc:
            return ToolResult(success=False, error=f"Doubao TTS failed: {self._safe_error(exc)}")

        result.duration_seconds = round(time.time() - start, 2)
        if not result.cost_usd:
            result.cost_usd = self.estimate_cost(inputs)
        return result

    # ------------------------------------------------------------------
    # core synthesis
    # ------------------------------------------------------------------

    def _generate(self, inputs: dict[str, Any], *, api_key: str, voice_id: str) -> ToolResult:
        import requests

        text = inputs["text"]
        fmt = inputs.get("format", "mp3")
        sample_rate = int(inputs.get("sample_rate", 24000))
        resource_id = inputs.get("resource_id", self.DEFAULT_RESOURCE_ID)
        model = inputs.get("model", self.DEFAULT_MODEL)

        output_path = Path(
            inputs.get("output_path", f"doubao_tts.{self._extension_for_format(fmt)}")
        )
        output_path.parent.mkdir(parents=True, exist_ok=True)

        req_id = inputs.get("request_id") or str(uuid.uuid4())
        headers = self._headers(api_key=api_key, resource_id=resource_id, request_id=req_id)
        body = self._build_body(inputs, voice_id=voice_id, model=model, fmt=fmt, sample_rate=sample_rate)

        last_error: str | None = None
        audio_bytes = b""
        log_id: str | None = None
        text_words: int | None = None
        # Per-word timestamps accumulated across stream chunks. The unidirectional
        # endpoint emits a "sentence" frame with words=[...], possibly multiple
        # times. The final non-empty sentence holds the complete word list.
        collected_words: list[dict[str, Any]] = []
        want_subtitle = bool(inputs.get("enable_subtitle", True))

        for attempt in range(self.MAX_RETRIES):
            try:
                resp = requests.post(
                    self.TTS_URL,
                    headers=headers,
                    json=body,
                    stream=True,
                    timeout=(10, 120),
                )
            except requests.RequestException as exc:
                last_error = f"network: {self._safe_error(exc)}"
                if attempt < self.MAX_RETRIES - 1:
                    time.sleep(1.0 * (2**attempt))
                    continue
                raise RuntimeError(last_error)

            log_id = resp.headers.get("X-Tt-Logid") or log_id

            if not resp.ok:
                err_code, err_msg = self._parse_http_error(resp)
                last_error = f"{err_code}: {err_msg}" if err_code else err_msg
                if self._is_retryable_http(resp.status_code) and attempt < self.MAX_RETRIES - 1:
                    time.sleep(1.0 * (2**attempt))
                    continue
                raise RuntimeError(last_error)

            audio_bytes = b""
            stream_error: tuple[Any, str] | None = None
            collected_words = []
            # Each sentence frame carries ONE sentence's word list (not
            # cumulative). The same sentence may be updated multiple times
            # across frames as synthesis progresses; when text changes, that
            # means a new sentence begins — append the completed sentence's
            # words. Track sentence boundaries with (text, word_count) pairs
            # so updates to an in-progress sentence replace rather than append.
            current_sentence_text: str | None = None
            current_sentence_words: list[dict] = []

            def _flush_sentence() -> None:
                if current_sentence_words:
                    collected_words.extend(current_sentence_words)

            for raw_line in resp.iter_lines(decode_unicode=True):
                if not raw_line:
                    continue
                try:
                    chunk = json.loads(raw_line)
                except json.JSONDecodeError:
                    continue
                code = chunk.get("code")
                if code is not None and code not in self.API_SUCCESS_CODES:
                    stream_error = (code, chunk.get("message", "unknown error"))
                    break
                data_b64 = chunk.get("data")
                if data_b64:
                    try:
                        audio_bytes += base64.b64decode(data_b64)
                    except Exception:
                        stream_error = (code, "invalid base64 audio chunk")
                        break
                sentence = chunk.get("sentence")
                if want_subtitle and isinstance(sentence, dict):
                    s_text = sentence.get("text", "")
                    s_words = sentence.get("words")
                    if isinstance(s_words, list) and s_words:
                        if s_text != current_sentence_text:
                            _flush_sentence()
                            current_sentence_text = s_text
                            current_sentence_words = list(s_words)
                        else:
                            # Same sentence, possibly updated words — replace.
                            current_sentence_words = list(s_words)
                usage = chunk.get("usage")
                if isinstance(usage, dict):
                    tw = usage.get("text_words")
                    if isinstance(tw, (int, float)):
                        text_words = int(tw)
            # Flush final sentence
            _flush_sentence()

            if stream_error is not None:
                err_code, err_msg = stream_error
                last_error = f"{err_code}: {err_msg}"
                if str(err_code) == "55000000" and attempt < self.MAX_RETRIES - 1:
                    time.sleep(1.0 * (2**attempt))
                    continue
                raise RuntimeError(last_error)

            if not audio_bytes:
                last_error = "Doubao stream returned no audio bytes"
                if attempt < self.MAX_RETRIES - 1:
                    time.sleep(1.0 * (2**attempt))
                    continue
                raise RuntimeError(last_error)

            break  # success
        else:
            raise RuntimeError(last_error or "Doubao TTS exhausted retries")

        output_path.write_bytes(audio_bytes)
        duration_ms = self._duration_ms(output_path, fmt)

        # Write per-word timestamps sidecar: <output_path>.words.json
        # Shape: [{word, startMs, endMs, confidence}]. Times converted from
        # seconds (API) to milliseconds (canonical OpenMontage cue unit).
        words_path: Path | None = None
        normalized_words: list[dict[str, Any]] = []
        if want_subtitle and collected_words:
            normalized_words = [
                {
                    "word": str(w.get("word", "")),
                    "startMs": int(round(float(w.get("startTime", 0)) * 1000)),
                    "endMs": int(round(float(w.get("endTime", 0)) * 1000)),
                    "confidence": float(w.get("confidence", 0))
                    if w.get("confidence") is not None
                    else None,
                }
                for w in collected_words
                if isinstance(w, dict) and w.get("word")
            ]
            words_path = Path(str(output_path) + ".words.json")
            words_path.write_text(
                json.dumps(normalized_words, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )

        return ToolResult(
            success=True,
            data={
                "provider": self.provider,
                "model": model,
                "resource_id": resource_id,
                "speaker": voice_id,
                "voice_id": voice_id,
                "format": fmt,
                "sample_rate": sample_rate,
                "speech_rate": inputs.get("speech_rate", 0),
                "text_length": len(text),
                "text_words": text_words,
                "duration_ms": duration_ms,
                "audio_duration_seconds": round(duration_ms / 1000.0, 2) if duration_ms else None,
                "audio_path": str(output_path),
                "output": str(output_path),
                "output_path": str(output_path),
                "words_path": str(words_path) if words_path else None,
                "word_count": len(normalized_words) if normalized_words else 0,
                "log_id": log_id,
                "request_id": req_id,
            },
            artifacts=[str(output_path)] + ([str(words_path)] if words_path else []),
            cost_usd=self.estimate_cost(inputs),
            model=f"{self.provider}/{model}",
        )

    # ------------------------------------------------------------------
    # request body / headers
    # ------------------------------------------------------------------

    def _headers(self, *, api_key: str, resource_id: str, request_id: str) -> dict[str, str]:
        return {
            "X-Api-Key": api_key,
            "X-Api-Resource-Id": resource_id,
            "X-Api-Request-Id": request_id,
            "X-Control-Require-Usage-Tokens-Return": "*",
            "Content-Type": "application/json",
            "Connection": "keep-alive",
        }

    def _build_body(
        self,
        inputs: dict[str, Any],
        *,
        voice_id: str,
        model: str,
        fmt: str,
        sample_rate: int,
    ) -> dict[str, Any]:
        speech_rate = int(inputs.get("speech_rate", 0) or 0)
        loudness_rate = int(inputs.get("loudness_rate", 0) or 0)
        pitch = int(inputs.get("pitch", 0) or 0)

        audio_params: dict[str, Any] = {
            "format": fmt,
            "sample_rate": sample_rate,
        }
        if speech_rate != 0:
            audio_params["speech_rate"] = speech_rate
        if loudness_rate != 0:
            audio_params["loudness_rate"] = loudness_rate
        # Per-word timestamps (audio_params.enable_subtitle). Default ON; caller
        # can opt out by passing enable_subtitle=False. The response carries
        # sentence.words[] with {word, startTime, endTime, confidence} (seconds).
        if inputs.get("enable_subtitle", True):
            audio_params["enable_subtitle"] = True

        req_params: dict[str, Any] = {
            "text": inputs["text"],
            "speaker": voice_id,
            "audio_params": audio_params,
            "model": model,
        }

        if inputs.get("ssml"):
            req_params["ssml"] = "1"

        context_texts = inputs.get("context_texts")
        if isinstance(context_texts, list) and context_texts:
            req_params["context_texts"] = [str(x) for x in context_texts]

        language = inputs.get("language")
        if language:
            req_params["explicit_language"] = str(language)

        explicit_dialect = inputs.get("explicit_dialect")
        if explicit_dialect:
            req_params["explicit_dialect"] = str(explicit_dialect)

        if inputs.get("enable_latex_tn"):
            req_params["enable_latex_tn"] = True

        latex_parser = inputs.get("latex_parser")
        if latex_parser:
            req_params["latex_parser"] = str(latex_parser)
            if latex_parser == "v2":
                req_params["disable_markdown_filter"] = True

        if inputs.get("aigc_watermark"):
            req_params["aigc_watermark"] = True

        if inputs.get("disable_markdown_filter"):
            req_params["disable_markdown_filter"] = True
        if inputs.get("disable_emoji_filter"):
            req_params["disable_emoji_filter"] = True

        if pitch != 0:
            req_params["post_process"] = {"pitch": pitch}

        silence_duration = inputs.get("silence_duration")
        if isinstance(silence_duration, int):
            req_params["additions"] = json.dumps(
                {"silence_duration": silence_duration}, ensure_ascii=False
            )

        return {"req_params": req_params}

    # ------------------------------------------------------------------
    # helpers
    # ------------------------------------------------------------------

    def _resolve_api_key(self) -> str | None:
        for env_name in (self.PRIMARY_API_KEY_ENV, self.LEGACY_API_KEY_ENV):
            val = os.environ.get(env_name)
            if val:
                return val.strip()
        for env_file in (Path(".env"), Path.home() / ".volcengine.env"):
            val = self._read_env_file(env_file, self.PRIMARY_API_KEY_ENV) or self._read_env_file(
                env_file, self.LEGACY_API_KEY_ENV
            )
            if val:
                return val
        return None

    @staticmethod
    def _read_env_file(path: Path, key: str) -> str | None:
        try:
            if not path.is_file():
                return None
            for line in path.read_text(encoding="utf-8").splitlines():
                line = line.strip()
                if not line or line.startswith("#"):
                    continue
                if line.startswith("export "):
                    line = line[len("export "):].strip()
                if "=" not in line:
                    continue
                k, _, v = line.partition("=")
                if k.strip() != key:
                    continue
                v = v.strip().strip('"').strip("'")
                if v:
                    return v
        except Exception:
            return None
        return None

    @staticmethod
    def _parse_http_error(resp: Any) -> tuple[Any, str]:
        try:
            payload = resp.json()
            return payload.get("code"), payload.get("message", "unknown error")
        except Exception:
            snippet = (resp.text or "")[:200]
            return None, f"HTTP {resp.status_code}: {snippet}"

    @staticmethod
    def _is_retryable_http(status: int) -> bool:
        return status in {429, 500, 502, 503, 504}

    @staticmethod
    def _safe_error(exc: Any) -> str:
        msg = str(exc)
        for env in ("VOLC_SPEECH_API_KEY", "DOUBAO_SPEECH_API_KEY"):
            val = os.environ.get(env)
            if val:
                msg = msg.replace(val, "[redacted]")
        return msg

    @staticmethod
    def _extension_for_format(fmt: str) -> str:
        if fmt == "ogg_opus":
            return "ogg"
        if fmt == "pcm":
            return "pcm"
        if fmt == "wav":
            return "wav"
        return "mp3"

    @staticmethod
    def _duration_ms(path: Path, fmt: str) -> int | None:
        if fmt == "mp3":
            try:
                from mutagen.mp3 import MP3

                mp3 = MP3(str(path))
                if mp3.info and mp3.info.length:
                    return int(mp3.info.length * 1000)
            except Exception:
                pass
        try:
            from tools.analysis.audio_probe import probe_duration

            seconds = probe_duration(path)
            if seconds:
                return int(seconds * 1000)
        except Exception:
            return None
        return None
