"""Volcengine BigMusic (Seed-Music) background music generation.

Generates instrumental background music from Chinese style descriptions via
Volcengine's BigMusic OpenAPI. Async flow: signed POST to submit (GenBGMForTime),
poll QuerySong until the task succeeds, then download the audio URL.

Authentication uses Volcengine Signature V4 (HMAC-SHA256 over a canonical
request) with an AK/SK pair — distinct from the Ark API-key bearer auth used
by Doubao TTS.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import time
from datetime import datetime, timezone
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


class VolcBigMusic(BaseTool):
    name = "volc_bigmusic"
    version = "0.1.0"
    tier = ToolTier.GENERATE
    capability = "music_generation"
    provider = "volcengine_bigmusic"
    stability = ToolStability.BETA
    execution_mode = ExecutionMode.SYNC
    determinism = Determinism.STOCHASTIC
    runtime = ToolRuntime.API

    dependencies = []  # checked dynamically via env vars
    install_instructions = (
        "Set VOLC_ACCESSKEY and VOLC_SECRETKEY to your Volcengine API "
        "credentials (AK/SK pair, not an API key). Get them at "
        "https://console.volcengine.com/iam/keymanage."
    )

    agent_skills = ["volcengine-bigmusic", "music"]

    capabilities = [
        "generate_background_music",
        "generate_instrumental",
        "generate_bgm_for_video",
    ]
    supports = {
        "instrumental": True,
        "vocals": False,
        "custom_lyrics": False,
        "style_control": True,
        "duration_control": True,
    }
    best_for = [
        "Chinese-prompt background music for AIGC videos and articles",
        "instrumental BGM with precise duration control (10-120s)",
        "mood/genre/instrument-specific cues described in Chinese",
    ]
    not_good_for = [
        "songs with vocals or lyrics",
        "sub-10-second stingers (minimum 10s, model tuned for >=30s)",
        "sound effects (use ElevenLabs SFX instead)",
        "offline generation",
    ]

    fallback_tools = ["suno_music", "music_gen"]

    input_schema = {
        "type": "object",
        "required": ["prompt"],
        "properties": {
            "prompt": {
                "type": "string",
                "description": (
                    "Chinese free-form description of the desired music — "
                    "mood, genre, scene, instruments are all baked into this "
                    "single Text field for BigMusic v5.0."
                ),
            },
            "duration": {
                "type": "integer",
                "default": 30,
                "minimum": 10,
                "maximum": 120,
                "description": "Track length in seconds. API range 30-120 enforced server-side; values <30 are clamped.",
            },
            "genre": {
                "type": "string",
                "description": "Optional genre hint (e.g. 'cinematic', 'ambient', 'epic'). Folded into the Chinese Text prompt.",
            },
            "mood": {
                "type": "string",
                "description": "Optional mood hint (e.g. 'uplifting', 'melancholic'). Folded into the Chinese Text prompt.",
            },
            "instruments": {
                "type": "array",
                "items": {"type": "string"},
                "description": "Optional list of instruments (e.g. ['piano', 'strings']). Folded into the Chinese Text prompt.",
            },
            "tempo": {
                "type": "string",
                "description": "Optional tempo hint (e.g. 'slow', 'medium', 'fast'). Folded into the Chinese Text prompt.",
            },
            "enable_input_rewrite": {
                "type": "boolean",
                "default": True,
                "description": "Let the model rewrite/expand the prompt server-side; helps dodge similarity-detection error 50000001.",
            },
            "output_path": {
                "type": "string",
                "description": "Where to write the audio file (default: volc_bigmusic_output.wav).",
            },
        },
    }

    resource_profile = ResourceProfile(
        cpu_cores=1, ram_mb=256, vram_mb=0, disk_mb=100, network_required=True
    )
    retry_policy = RetryPolicy(
        max_retries=2,
        retryable_errors=["rate_limit", "timeout", "APIOutOfQps", "QueueFull"],
    )
    idempotency_key_fields = ["prompt", "duration", "genre", "mood", "tempo"]
    side_effects = [
        "writes audio file to output_path",
        "calls Volcengine BigMusic OpenAPI (cn-beijing region)",
    ]
    user_visible_verification = [
        "Listen to generated BGM for mood, genre accuracy, and duration match",
    ]

    # Signing / endpoint constants — verbatim from skill script.
    _API_HOST = "open.volcengineapi.com"
    _API_URL = f"https://{_API_HOST}/"
    _SERVICE = "imagination"
    _REGION = "cn-beijing"
    _API_VERSION = "2024-08-12"
    _MODEL_VERSION = "v5.0"
    _SUBMIT_ACTION = "GenBGMForTime"
    _QUERY_ACTION = "QuerySong"

    _POLL_INTERVAL = 5  # seconds between QuerySong calls
    _MAX_WAIT = 300  # 5 minutes max wait (60s tasks empirically return in ~20s)

    def _get_credentials(self) -> tuple[str | None, str | None]:
        return os.environ.get("VOLC_ACCESSKEY"), os.environ.get("VOLC_SECRETKEY")

    def get_status(self) -> ToolStatus:
        ak, sk = self._get_credentials()
        if ak and sk:
            return ToolStatus.AVAILABLE
        return ToolStatus.UNAVAILABLE

    def estimate_cost(self, inputs: dict[str, Any]) -> float:
        # Duration-billed (GenBGMForTime): roughly $0.001/sec at current pricing.
        duration = int(inputs.get("duration", 30))
        return round(duration * 0.001, 4)

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        ak, sk = self._get_credentials()
        if not ak or not sk:
            return ToolResult(
                success=False,
                error="VOLC_ACCESSKEY/VOLC_SECRETKEY not set. " + self.install_instructions,
            )

        start = time.time()

        try:
            # Step 1: Build prompt text and submit
            text = self._compose_text(inputs)
            duration = int(inputs.get("duration", 30))
            rewrite = bool(inputs.get("enable_input_rewrite", True))

            body = {
                "Text": text,
                "Duration": duration,
                "Version": self._MODEL_VERSION,
                "EnableInputRewrite": rewrite,
            }

            status_code, text_resp, log_id = self._sign_and_post(
                ak, sk, self._SUBMIT_ACTION, body
            )
            if status_code != 200:
                return ToolResult(
                    success=False,
                    error=f"BigMusic submit HTTP {status_code} (log_id={log_id}): {text_resp[:500]}",
                )

            submit_payload = json.loads(text_resp)
            err = self._extract_error(submit_payload)
            if err:
                return ToolResult(
                    success=False,
                    error=f"BigMusic submit error (log_id={log_id}): {err}",
                )

            result = submit_payload.get("Result") or {}
            task_id = result.get("TaskId") or result.get("TaskID")
            # Defensive: some responses include a sync audio URL.
            audio_url = result.get("AudioUrl") or result.get("AudioURL")

            if not task_id and not audio_url:
                return ToolResult(
                    success=False,
                    error=f"BigMusic submit returned neither TaskId nor AudioUrl: {text_resp[:500]}",
                )

            # Step 2: Poll if async
            if not audio_url:
                audio_url = self._poll(ak, sk, task_id)

            # Step 3: Download
            output_path = self._download(audio_url, inputs)

        except Exception as e:
            return ToolResult(success=False, error=f"Volcengine BigMusic generation failed: {e}")

        elapsed = round(time.time() - start, 2)

        return ToolResult(
            success=True,
            data={
                "provider": "volcengine_bigmusic",
                "model": f"BigMusic/{self._MODEL_VERSION}",
                "prompt": text,
                "duration": duration,
                "task_id": task_id,
                "audio_path": str(output_path),
                "output": str(output_path),
                "format": output_path.suffix.lstrip("."),
            },
            artifacts=[str(output_path)],
            cost_usd=self.estimate_cost(inputs),
            duration_seconds=elapsed,
            model=f"volcengine_bigmusic/{self._MODEL_VERSION}",
        )

    # --- prompt composition ---

    def _compose_text(self, inputs: dict[str, Any]) -> str:
        """Fold optional genre/mood/instruments/tempo hints into the free-form Text."""
        parts: list[str] = [str(inputs["prompt"]).strip()]
        if inputs.get("genre"):
            parts.append(f"风格：{inputs['genre']}")
        if inputs.get("mood"):
            parts.append(f"情绪：{inputs['mood']}")
        instruments = inputs.get("instruments") or []
        if instruments:
            parts.append("乐器：" + "、".join(str(x) for x in instruments))
        if inputs.get("tempo"):
            parts.append(f"节奏：{inputs['tempo']}")
        return "，".join(p for p in parts if p)

    # --- Volcengine Signature V4 (HMAC-SHA256) ---

    def _sign_and_post(
        self, ak: str, sk: str, action: str, body: dict[str, Any]
    ) -> tuple[int, str, str]:
        """Sign and POST a Volcengine OpenAPI request. Returns (status, text, log_id)."""
        import requests

        now = datetime.now(timezone.utc)
        x_date = now.strftime("%Y%m%dT%H%M%SZ")
        body_str = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
        payload_hash = hashlib.sha256(body_str.encode("utf-8")).hexdigest()

        canonical_request = "\n".join(
            [
                "POST",
                "/",
                f"Action={action}&Version={self._API_VERSION}",
                f"host:{self._API_HOST}\nx-content-sha256:{payload_hash}\nx-date:{x_date}\n",
                "host;x-content-sha256;x-date",
                payload_hash,
            ]
        )

        credential_scope = (
            f"{now.strftime('%Y%m%d')}/{self._REGION}/{self._SERVICE}/request"
        )
        string_to_sign = "\n".join(
            [
                "HMAC-SHA256",
                x_date,
                credential_scope,
                hashlib.sha256(canonical_request.encode("utf-8")).hexdigest(),
            ]
        )

        def _hmac(key: bytes, msg: str) -> bytes:
            return hmac.new(key, msg.encode("utf-8"), hashlib.sha256).digest()

        k_date = _hmac(sk.encode("utf-8"), now.strftime("%Y%m%d"))
        k_region = _hmac(k_date, self._REGION)
        k_service = _hmac(k_region, self._SERVICE)
        k_signing = _hmac(k_service, "request")
        signature = hmac.new(
            k_signing, string_to_sign.encode("utf-8"), hashlib.sha256
        ).hexdigest()

        authorization = (
            f"HMAC-SHA256 Credential={ak}/{credential_scope}, "
            f"SignedHeaders=host;x-content-sha256;x-date, Signature={signature}"
        )

        headers = {
            "Host": self._API_HOST,
            "X-Date": x_date,
            "X-Content-Sha256": payload_hash,
            "Authorization": authorization,
            "Content-Type": "application/json",
        }
        params = {"Action": action, "Version": self._API_VERSION}

        try:
            resp = requests.post(
                self._API_URL,
                params=params,
                headers=headers,
                data=body_str,
                timeout=60,
            )
        except requests.RequestException as e:
            return 0, str(e), ""
        return resp.status_code, resp.text, resp.headers.get("x-tt-logid", "")

    # --- polling ---

    def _poll(self, ak: str, sk: str, task_id: str) -> str:
        """Poll QuerySong until Status==2 (success). Returns the audio URL."""
        elapsed = 0
        while elapsed < self._MAX_WAIT:
            time.sleep(self._POLL_INTERVAL)
            elapsed += self._POLL_INTERVAL

            status_code, text_resp, log_id = self._sign_and_post(
                ak, sk, self._QUERY_ACTION, {"TaskID": task_id}
            )
            if status_code != 200:
                raise RuntimeError(
                    f"QuerySong HTTP {status_code} (log_id={log_id}): {text_resp[:500]}"
                )

            payload = json.loads(text_resp)
            err = self._extract_error(payload)
            if err:
                raise RuntimeError(f"QuerySong error (log_id={log_id}): {err}")

            result = payload.get("Result") or {}
            status = result.get("Status")

            if status == 2:  # success
                song_detail = result.get("SongDetail") or {}
                audio_url = song_detail.get("AudioUrl") or song_detail.get("AudioURL")
                if not audio_url:
                    raise RuntimeError(
                        f"QuerySong success but no AudioUrl (log_id={log_id}): {text_resp[:500]}"
                    )
                return audio_url
            if status == 3:  # failed
                failure = result.get("FailureReason") or {}
                raise RuntimeError(
                    f"BigMusic task failed: code={failure.get('Code')} msg={failure.get('Msg')}"
                )
            # status 0 (waiting) or 1 (processing) — keep polling.

        raise TimeoutError(
            f"BigMusic generation timed out after {self._MAX_WAIT}s (task_id={task_id})"
        )

    # --- error extraction ---

    @staticmethod
    def _extract_error(payload: dict[str, Any]) -> str | None:
        """Pull a human-readable error out of either envelope form, or None."""
        meta = payload.get("ResponseMetadata") or {}
        err = meta.get("Error")
        if err:
            code = err.get("CodeN") or err.get("Code")
            msg = err.get("Message")
            return f"{code}: {msg}"
        # Top-level error fallback (Result null)
        if payload.get("Code") and not payload.get("Result"):
            return f"{payload.get('Code')}: {payload.get('Message')}"
        return None

    # --- download ---

    def _download(self, audio_url: str, inputs: dict[str, Any]) -> Path:
        """Download the audio file. Format sniffed from URL query + magic bytes."""
        import requests

        # Sniff format from URL query (mime_type=audio_<kind>) before download.
        sniffed_ext = self._sniff_ext_from_url(audio_url)

        output_path = Path(
            inputs.get("output_path", f"volc_bigmusic_output.{sniffed_ext or 'wav'}")
        )
        output_path.parent.mkdir(parents=True, exist_ok=True)

        resp = requests.get(audio_url, timeout=120)
        resp.raise_for_status()
        content = resp.content

        # If caller didn't pin an extension, refine from magic bytes.
        if not inputs.get("output_path"):
            magic_ext = self._sniff_ext_from_magic(content)
            if magic_ext and magic_ext != output_path.suffix.lstrip("."):
                output_path = output_path.with_suffix(f".{magic_ext}")

        output_path.write_bytes(content)
        return output_path

    @staticmethod
    def _sniff_ext_from_url(url: str) -> str | None:
        # Look for mime_type=audio_<kind> in the query string.
        marker = "mime_type=audio_"
        idx = url.find(marker)
        if idx == -1:
            return None
        tail = url[idx + len(marker) :]
        kind = tail.split("&", 1)[0].lower()
        return kind or None

    @staticmethod
    def _sniff_ext_from_magic(content: bytes) -> str | None:
        if len(content) < 4:
            return None
        head = content[:4]
        if head[:4] == b"RIFF":
            return "wav"
        if head[:4] == b"OggS":
            return "ogg"
        if head[:4] == b"fLaC":
            return "flac"
        if head[:3] == b"ID3" or (head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
            return "mp3"
        return None
