"""Chinese-subtitle burn-in tool using a Pillow frame-pipe.

This is the reliable fallback for subtitle burn-in on environments where
FFmpeg is built without libass / freetype / fribidi (common on macOS
Homebrew ffmpeg 7+). It decodes frames to raw RGB24, draws a pill-shaped
semi-transparent caption bar + outlined Chinese text via Pillow, and
re-encodes through FFmpeg.

Style defaults follow the ``chinese-subtitles`` Layer-3 skill (Songti SC
at 720p, tight rounded pill, black outline, bottom-aligned). Do NOT
change these defaults without updating that skill.

Modes:
  - srt: burn an SRT file onto a video (main mode)
  - ass/vtt: same — any FFmpeg-recognizable subtitle format is accepted
    after conversion, but SRT is preferred (no markup needed).

On systems where the FFmpeg ``subtitles`` filter IS available, you can
set ``force_ffmpeg_subtitles=true`` to skip the Pillow path. We do NOT
auto-detect because detection cost is high and libass builds are often
partially broken; if you're on this tool, you already know you need it.
"""

from __future__ import annotations

import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw, ImageFont

from tools.base_tool import (
    BaseTool,
    Determinism,
    ExecutionMode,
    ResourceProfile,
    RetryPolicy,
    ToolResult,
    ToolRuntime,
    ToolStability,
    ToolTier,
)


# ---- Defaults (keep in sync with .agents/skills/chinese-subtitles/SKILL.md) ---
_MACOS_SONGTI = "/System/Library/Fonts/Supplemental/Songti.ttc"
_MACOS_SONGTI_INDEX = 1  # Regular
_DEFAULT_FONT_SIZE_720 = 36
_DEFAULT_BAR_HEIGHT_720 = 56
_DEFAULT_BAR_PAD_X_720 = 36
_DEFAULT_BAR_MARGIN_BOTTOM_720 = 32
_DEFAULT_BAR_ALPHA = 150  # 0-255 (~60%)
_DEFAULT_BAR_RADIUS_720 = 6
_DEFAULT_OUTLINE_WIDTH = 2
_FONT_COLOR = (255, 255, 255, 255)
_OUTLINE_COLOR = (0, 0, 0, 255)


def _ffmpeg_has_libass(ffmpeg: str) -> bool:
    """Probe whether this ffmpeg binary was built with --enable-libass.

    We auto-detect instead of assuming absence (Homebrew ffmpeg on macOS ships
    without libass, but ffmpeg-full and most Linux builds include it).
    """
    try:
        r = subprocess.run(
            [ffmpeg, "-filters", "-hide_banner"],
            capture_output=True, text=True, timeout=10,
        )
        return bool(re.search(r"\bass\b|\bsubtitles\b", r.stdout))
    except Exception:
        return False


def _parse_srt(p: Path) -> list[tuple[float, float, str]]:
    """Parse an SRT file into [(start_s, end_s, text), ...]."""
    entries: list[tuple[float, float, str]] = []
    blocks = re.split(r"\n\s*\n", p.read_text(encoding="utf-8").strip())
    for b in blocks:
        lines = b.strip().splitlines()
        if len(lines) < 3:
            continue
        m = re.match(
            r"(\d+):(\d+):(\d+)[,.](\d+)\s*-->\s*(\d+):(\d+):(\d+)[,.](\d+)",
            lines[1],
        )
        if not m:
            continue
        g = [int(x) for x in m.groups()]
        start = g[0] * 3600 + g[1] * 60 + g[2] + g[3] / 1000
        end = g[4] * 3600 + g[5] * 60 + g[6] + g[7] / 1000
        # Only take the first non-empty text line (single-line caption).
        text = next((ln.strip() for ln in lines[2:] if ln.strip()), "")
        # Strip trailing Chinese/English punctuation per the skill rule.
        text = re.sub(r"[，。！？；：、,.!?;:]+$", "", text)
        if text:
            entries.append((start, end, text))
    return entries


def _ffprobe_video(src: Path, ffprobe: str) -> tuple[float, int, int, int]:
    """Return (fps, width, height, total_frames)."""
    r = subprocess.run(
        [ffprobe, "-v", "error", "-select_streams", "v:0", "-count_packets",
         "-show_entries", "stream=r_frame_rate,width,height,nb_read_packets",
         "-of", "csv=p=0", str(src)],
        capture_output=True, text=True, check=True,
    )
    parts = r.stdout.strip().split(",")
    # csv=p=0 returns fields in the order they appear in -show_entries: width,height,r_frame_rate,nb_read_packets
    w, h, rate, total = int(parts[0]), int(parts[1]), parts[2], int(parts[3])
    num, den = rate.split("/")
    fps = float(num) / float(den)
    return fps, w, h, total


def _resolve_font(path: str | None, index: int, size: int) -> tuple[ImageFont.FreeTypeFont, str]:
    """Resolve a TTF/TTC font, falling back to macOS Songti, then Pillow default."""
    candidates: list[tuple[str, int]] = []
    if path:
        candidates.append((path, index))
    # macOS default historical font
    if sys.platform == "darwin" and Path(_MACOS_SONGTI).exists():
        candidates.append((_MACOS_SONGTI, _MACOS_SONGTI_INDEX))
    # DejaVu / Noto CJK paths for Linux
    for fb in ("/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
               "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
               "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"):
        if Path(fb).exists():
            candidates.append((fb, 0))
    for fp, fi in candidates:
        try:
            idx = fi if str(fp).lower().endswith(".ttc") else 0
            return ImageFont.truetype(fp, size, index=idx), fp
        except Exception:
            continue
    # Last-resort bitmap font (will not render Chinese correctly!)
    return ImageFont.load_default(), "<default-bitmap>"


class BurnSubtitles(BaseTool):
    name = "burn_subtitles"
    version = "0.1.0"
    tier = ToolTier.CORE
    capability = "video_post"
    provider = "pillow"
    stability = ToolStability.BETA
    execution_mode = ExecutionMode.SYNC
    determinism = Determinism.DETERMINISTIC
    runtime = ToolRuntime.LOCAL

    dependencies = ["cmd:ffmpeg", "cmd:ffprobe", "py:Pillow"]
    install_instructions = (
        "Requires ffmpeg, ffprobe, and Pillow (`pip install Pillow`). "
        "No libass needed — captions are rendered frame-by-frame via Pillow."
    )
    agent_skills = ["chinese-subtitles", "ffmpeg"]

    capabilities = ["subtitle_burn", "caption_render", "pillow_pipe_render"]

    input_schema = {
        "type": "object",
        "required": ["input_path", "srt_path", "output_path"],
        "properties": {
            "input_path": {
                "type": "string",
                "description": "Source video (any ffmpeg-decodable format).",
            },
            "srt_path": {
                "type": "string",
                "description": "SRT subtitle file (UTF-8). Punctuation will be stripped per the chinese-subtitles skill.",
            },
            "output_path": {
                "type": "string",
                "description": "Output mp4 path. Parent directory will be created.",
            },
            "font_path": {
                "type": "string",
                "description": "Optional override for TTF/TTC font. Defaults to macOS Songti SC Regular (historical-documentary style).",
            },
            "font_index": {
                "type": "integer",
                "default": 0,
                "description": "Face index inside a .ttc collection. For Songti.ttc Regular use 1.",
            },
            "font_size": {
                "type": "integer",
                "description": "Font size in pixels. Auto-scaled from 720p default (36) if omitted.",
            },
            "font_color": {
                "type": "string",
                "default": "#FFFFFF",
                "description": "Font color as #RRGGBB hex.",
            },
            "outline_width": {
                "type": "integer",
                "default": _DEFAULT_OUTLINE_WIDTH,
                "description": "Black outline width in pixels (for readability on bright scenes).",
            },
            "bar_alpha": {
                "type": "integer",
                "default": _DEFAULT_BAR_ALPHA,
                "minimum": 0, "maximum": 255,
                "description": "Caption-bar alpha (0-255). 150 ≈ 60% opacity.",
            },
            "bar_height": {
                "type": "integer",
                "description": "Caption-bar height in pixels. Auto-scaled from 720p default if omitted.",
            },
            "bar_pad_x": {
                "type": "integer",
                "description": "Horizontal padding inside the caption bar. Auto-scaled if omitted.",
            },
            "bar_margin_bottom": {
                "type": "integer",
                "description": "Gap between bar bottom edge and video bottom. Auto-scaled if omitted.",
            },
            "bar_radius": {
                "type": "integer",
                "description": "Rounded-corner radius of the caption pill. 0 = sharp rectangle. Auto-scaled if omitted.",
            },
            "audio_bitrate": {
                "type": "string",
                "default": "192k",
            },
            "video_crf": {
                "type": "integer",
                "default": 20,
            },
            "force_pillow": {
                "type": "boolean",
                "default": False,
                "description": "Force Pillow frame-pipe path even when libass is available.",
            },
        },
    }

    resource_profile = ResourceProfile(
        cpu_cores=4, ram_mb=2048, vram_mb=0, disk_mb=2000, network_required=False,
    )
    retry_policy = RetryPolicy(max_retries=0)
    idempotency_key_fields = ["input_path", "srt_path", "output_path", "font_size"]
    side_effects = ["writes captioned video to output_path"]
    user_visible_verification = [
        "Spot-check frames at bright, dark, busy, and close-up moments for readability",
        "Captions should be single-line tight pills near the bottom (see chinese-subtitles skill)",
        "Audio/video sync must hold across the whole file",
    ]

    def execute(self, inputs: dict[str, Any]) -> ToolResult:
        ffmpeg = shutil.which("ffmpeg")
        ffprobe = shutil.which("ffprobe")
        if not ffmpeg or not ffprobe:
            return ToolResult(success=False, error="ffmpeg/ffprobe not found on PATH")

        src = Path(inputs["input_path"])
        srt = Path(inputs["srt_path"])
        out = Path(inputs["output_path"])
        if not src.exists():
            return ToolResult(success=False, error=f"Input not found: {src}")
        if not srt.exists():
            return ToolResult(success=False, error=f"SRT not found: {srt}")
        out.parent.mkdir(parents=True, exist_ok=True)

        start = time.time()

        # Path selection:
        #  - force_pillow=True or no libass → Pillow frame-pipe (our tight rounded-pill style)
        #  - use_libass=True → ffmpeg subtitles filter (faster, but plain ASS-style; no rounded pill)
        #  - default → Pillow (preserves the pill style; it's what this tool is built for)
        use_libass = bool(inputs.get("use_libass", False))
        force_pillow = bool(inputs.get("force_pillow", False))

        if use_libass and not force_pillow:
            if _ffmpeg_has_libass(ffmpeg):
                result = self._ffmpeg_subtitles_fallback(ffmpeg, src, srt, out, inputs, start)
                # If libass path worked, return; otherwise fall through to Pillow
                if result.success:
                    return result
            # libass unavailable or failed → fall through to Pillow

        return self._pillow_render(ffmpeg, ffprobe, src, srt, out, inputs, start)

    # ---- FFmpeg libass fast path (optional, plain SRT-style subtitles) -------

    def _ffmpeg_subtitles_fallback(
        self, ffmpeg: str, src: Path, srt: Path, out: Path, inputs: dict[str, Any], start: float,
    ) -> ToolResult:
        srt_esc = str(srt).replace("\\", "/").replace(":", "\\:")
        size = inputs.get("font_size", _DEFAULT_FONT_SIZE_720)
        cmd = [
            ffmpeg, "-y", "-loglevel", "error", "-i", str(src),
            "-vf", (
                f"subtitles='{srt_esc}':force_style="
                f"'FontName=Songti SC,FontSize={size},"
                "PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,"
                "Outline=2,BorderStyle=1,Alignment=2,MarginV=40'"
            ),
            "-c:v", "libx264", "-preset", "medium",
            "-crf", str(inputs.get("video_crf", 20)), "-pix_fmt", "yuv420p",
            "-c:a", "aac", "-b:a", inputs.get("audio_bitrate", "192k"),
            str(out),
        ]
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode != 0:
            return ToolResult(success=False, error=f"ffmpeg subtitles error: {r.stderr[:500]}")
        return ToolResult(success=True, data={"method": "ffmpeg_libass", "output": str(out)},
                          artifacts=[str(out)], duration_seconds=round(time.time() - start, 2))

    # ---- Pillow pipe path (default) ----------------------------------------

    def _pillow_render(
        self, ffmpeg: str, ffprobe: str, src: Path, srt: Path, out: Path,
        inputs: dict[str, Any], start: float,
    ) -> ToolResult:
        fps, w, h, total_frames = _ffprobe_video(src, ffprobe)

        # Compute scaled metrics — defaults are tuned for 720p, scale linearly
        # with height (works for 1080p; intermediate resolutions round).
        scale = h / 720.0

        def scaled(v720: int, override: Any) -> int:
            if override is not None:
                return int(override)
            return max(1, int(round(v720 * scale)))

        font_size = scaled(_DEFAULT_FONT_SIZE_720, inputs.get("font_size"))
        bar_h = scaled(_DEFAULT_BAR_HEIGHT_720, inputs.get("bar_height"))
        pad_x = scaled(_DEFAULT_BAR_PAD_X_720, inputs.get("bar_pad_x"))
        margin_b = scaled(_DEFAULT_BAR_MARGIN_BOTTOM_720, inputs.get("bar_margin_bottom"))
        radius = scaled(_DEFAULT_BAR_RADIUS_720, inputs.get("bar_radius"))
        alpha = int(inputs.get("bar_alpha", _DEFAULT_BAR_ALPHA))
        outline_w = int(inputs.get("outline_width", _DEFAULT_OUTLINE_WIDTH))

        font, font_resolved = _resolve_font(
            inputs.get("font_path"),
            int(inputs.get("font_index", _MACOS_SONGTI_INDEX)),
            font_size,
        )

        entries = _parse_srt(srt)
        # Pre-compute (start_frame, end_frame, text) for lookup.
        frame_entries = [
            (int(round(s_ * fps)), int(round(e_ * fps)), t)
            for (s_, e_, t) in entries
        ]

        dec = subprocess.Popen(
            [ffmpeg, "-loglevel", "error", "-i", str(src),
             "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
        )
        enc = subprocess.Popen(
            [ffmpeg, "-y", "-loglevel", "error",
             "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{w}x{h}",
             "-r", f"{fps}", "-i", "-",
             "-i", str(src),
             "-map", "0:v:0", "-map", "1:a:0",
             "-c:v", "libx264", "-preset", "medium",
             "-crf", str(inputs.get("video_crf", 20)), "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", inputs.get("audio_bitrate", "192k"),
             "-shortest", str(out)],
            stdin=subprocess.PIPE, stderr=subprocess.PIPE,
        )

        frame_size = w * h * 3
        buf = bytearray(frame_size)
        n = 0

        def _hex_to_rgba(hx: str) -> tuple[int, int, int, int]:
            hx = hx.lstrip("#")
            return (int(hx[0:2], 16), int(hx[2:4], 16), int(hx[4:6], 16), 255)

        font_color = _hex_to_rgba(inputs.get("font_color", "#FFFFFF"))

        def _outlined(draw: ImageDraw.ImageDraw, x: int, y: int, text: str) -> None:
            if outline_w > 0:
                for dx in range(-outline_w, outline_w + 1):
                    for dy in range(-outline_w, outline_w + 1):
                        if dx == 0 and dy == 0:
                            continue
                        draw.text((x + dx, y + dy), text, font=font, fill=_OUTLINE_COLOR)
            draw.text((x, y), text, font=font, fill=font_color)

        try:
            while True:
                chunk = dec.stdout.read(frame_size)
                if not chunk or len(chunk) < frame_size:
                    break
                buf[:] = chunk
                img = Image.frombuffer("RGB", (w, h), bytes(buf), "raw", "RGB", 0, 1).convert("RGBA")
                active = None
                for fs, fe, t in frame_entries:
                    if fs <= n < fe:
                        active = t
                        break
                if active:
                    bbox = font.getbbox(active)
                    tw = bbox[2] - bbox[0]
                    th = bbox[3] - bbox[1]
                    bar_w = tw + pad_x * 2
                    bar_x = (w - bar_w) // 2
                    bar_y = h - margin_b - bar_h
                    # Rounded pill (or rectangle if radius is 0)
                    bar_layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
                    bd = ImageDraw.Draw(bar_layer)
                    if radius > 0:
                        bd.rounded_rectangle(
                            [bar_x, bar_y, bar_x + bar_w, bar_y + bar_h],
                            radius=radius, fill=(0, 0, 0, alpha),
                        )
                    else:
                        bd.rectangle(
                            [bar_x, bar_y, bar_x + bar_w, bar_y + bar_h],
                            fill=(0, 0, 0, alpha),
                        )
                    img.alpha_composite(bar_layer)
                    tx = (w - tw) // 2
                    ty = bar_y + (bar_h - th) // 2 - bbox[1]
                    _outlined(ImageDraw.Draw(img), tx, ty, active)
                enc.stdin.write(img.convert("RGB").tobytes())
                n += 1
        finally:
            dec.stdout.close()
            dec.wait()
            enc.stdin.close()
            err = enc.stderr.read().decode()
            rc = enc.wait()

        if rc != 0:
            return ToolResult(
                success=False,
                error=f"ffmpeg encode failed (rc={rc}): {err[-500:]}",
            )

        return ToolResult(
            success=True,
            data={
                "method": "pillow_pipe",
                "output": str(out),
                "resolution": f"{w}x{h}",
                "fps": round(fps, 3),
                "frames_rendered": n,
                "caption_entries": len(entries),
                "font": font_resolved,
                "font_size": font_size,
                "bar_height": bar_h,
                "bar_pad_x": pad_x,
                "bar_margin_bottom": margin_b,
                "bar_alpha": alpha,
                "bar_radius": radius,
                "outline_width": outline_w,
            },
            artifacts=[str(out)],
            duration_seconds=round(time.time() - start, 2),
        )
