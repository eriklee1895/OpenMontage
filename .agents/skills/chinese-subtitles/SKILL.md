---
name: chinese-subtitles
description: Best practices for authoring and burning Chinese-language subtitles into video for OpenMontage documentaries/explainers. Includes timing, line-breaking, punctuation, typography, and the macOS ffmpeg-without-libass Pillow-pipe fallback.
---

# Chinese Subtitles (中文字幕)

Use this skill whenever producing the final burned-in subtitle track for a Chinese-narrated video in OpenMontage. It distills lessons learned across 9 iterations on the Tang-dynasty rise-and-fall explainer (see `projects/tang-rise-and-fall-30s/`); do not re-derive these numbers.

## 1. When to use one vs two lines

| Situation | Layout |
|---|---|
| Pure Chinese narration (no translation) | **SINGLE LINE only.** Never stack two Chinese lines — that is reserved for bilingual (zh+en) tracks. |
| Bilingual: Chinese + English translation | Two lines, Chinese top / English bottom, English ~70% size, lighter weight. |

Do NOT put two Chinese lines on screen. Earlier iterations of the Tang project tried that and the user flagged it as wrong — CCTV/Bilibili documentary convention for monolingual Chinese is strictly single-line captions.

## 2. Block sizing & timing

- **Per-block length**: 5–13 Chinese characters. Hard cap **14 characters**. Shorter is fine ("八年之后", "万邦来朝", "黄巢焚长安") — don't pad.
- **On-screen duration**: 1.5–4.5 seconds per block. Target **2–3 seconds average**.
- A 60-second narration typically produces 18–26 subtitle blocks at this pace.
- Sync start/end times to the audio (use word/phoneme timestamps from the TTS tool if available; otherwise do per-section proportional split). Don't do wall-clock even splits — they drift against speech.

## 3. Punctuation

- **Strip all TRAILING sentence punctuation**: `，。！？；：、` must not appear at the end of a block.
- Internal punctuation (commas/caesuras mid-phrase) can be kept only if it helps the reader parse, but prefer to split there instead.
- No leading punctuation.
- Keep Arabic numerals/digits as-is when they appear ("七五五年", "九零七年", "二百八十九年", "七千五百万" — transcribe numbers in Chinese form per the script, unless it's a Western date/statistic).

## 4. Line-breaking rules

Split at natural speech pause points:
- Primary breaks at `，` and `。` positions (i.e., where the narrator breathes).
- Secondary breaks after topic shifts / between subject and predicate.
- **Never split**:
  - Person names (李世民, 杨贵妃, 安禄山)
  - Place names (长安, 玄武门, 马嵬坡)
  - Numbers and year expressions (六一八年, 二百八十九年, 七五五年)
  - 4-character idioms (渔阳鼙鼓, 万邦来朝) — keep them on one block
- If a phrase would exceed 14 chars, split into two consecutive blocks (each single-line) rather than wrapping.

Good:
```
公元六一八年         (6 chars, ~2s)
李渊建唐于长安       (7 chars, ~2.5s)
...
二百八十九年大唐谢幕  (11 chars, ~4s at the end for punch)
```

Bad:
```
公元六一八年
李渊建唐于长安       ← two Chinese lines, looks like bilingual
公元六一八年，李渊建唐   ← trailing comma, over 12 chars but could work; strip comma
渔阳             ← orphan 2 chars; "鼙鼓动地而来" on next line breaks the idiom
```

## 5. Typography (video render)

The "CCTV historical documentary" look:

| Parameter | Value (1280×720 / 720p) | Scale for 1080p |
|---|---|---|
| Font | **Songti SC (宋体)** Regular | same |
| Font path (macOS) | `/System/Library/Fonts/Supplemental/Songti.ttc`, use `index=1` | same |
| Font size | 34–36 pt | 50–54 pt |
| Font color | white `(255,255,255)` | same |
| Outline | black, **1–2 px** (use Pillow multi-offset draw) | 2–3 px |
| Background bar | **tight pill** — width = text_width + 2×pad_x, centered horizontally (NOT full-width bar) | same |
| Bar opacity | ~150/255 alpha (≈60%) | same |
| Bar height | ~56 px (single-line) | ~84 px |
| Bar horizontal padding | ~36 px each side | ~54 px |
| Bar corner radius | 6 px rounded corners | 9 px |
| Bar bottom margin | ~32 px from bar bottom to video edge | ~48 px |
| Horizontal alignment | center (bar + text both centered) | same |
| Vertical alignment within bar | middle | same |

**Do NOT use a full-width black bar** (i.e. spanning 100% of video width). That wastes a lot of screen real estate on short captions like "八八零年" or "万邦来朝" and obscures the image. The modern streaming-documentary convention (Netflix, iQiyi, Bilibili) is a tight rounded pill that hugs the text — it reads as a caption, not as a lower-third graphic.

Font notes:
- `ImageFont.truetype(path, size, index=1)` — the `index=` arg is required for `.ttc` font collections; without it you'll get the wrong face (e.g. Bold instead of Regular).
- PingFang SC (苹方) is sans-serif and feels modern/news, not historical-documentary. Use it for contemporary/explainer pieces, not for period content.
- STHeiti (华文黑体) renders the translucent bar less cleanly; avoid.

## 6. Burn-in tooling

Use the `burn_subtitles` BaseTool at `tools/video/burn_subtitles.py` — it is
purpose-built for this and defaults to every value in §5 (Songti SC, tight
pill, 60% alpha, 2px outline, bottom margin 32px at 720p, auto-scales to
1080p). It works on macOS where Homebrew ffmpeg lacks libass.

```python
BurnSubtitles().execute({
    "input_path":  "path/to/source.mp4",
    "srt_path":    "path/to/subtitles.srt",   # trailing punctuation auto-stripped
    "output_path": "path/to/final.mp4",
    # optional overrides — omit to use skill defaults
    # "font_path": "...", "font_size": 54, "bar_alpha": 150, ...
})
```

If you are NOT running inside OpenMontage (e.g. standalone debugging),
the fallback pattern is a Pillow frame-by-frame render piped as rawvideo
to ffmpeg. The reference implementation lives in the tool above. Pattern:

1. Probe fps & frame count with ffprobe (`r_frame_rate`, `nb_read_packets`).
2. Decode source with `ffmpeg -f rawvideo -pix_fmt rgb24 -` → read rgb24 frames from stdout.
3. For each frame: convert to PIL Image (RGBA), alpha-composite the tight rounded
   pill centered horizontally near the bottom, draw outlined text centered,
   convert back to RGB, emit raw bytes.
4. Encode with `ffmpeg -f rawvideo -pix_fmt rgb24 -s WxH -r FPS -i - -i source.mp4 -map 0:v:0 -map 1:a:0 -c:v libx264 -crf 20 -pix_fmt yuv420p -c:a aac -b:a 192k -shortest out.mp4`.
5. Subtitle lookup per frame should be **time-based** (`frame_n / fps`) compared against parsed SRT start/end — don't pre-compute a per-frame index before knowing the real fps, or you'll drift.

Transient warnings you can ignore:
- "Non-monotonic DTS" from concat demuxer when stitching Seedance clips — output plays fine.
- Last 1–3 frames of audio extending past video when `-shortest` is set (expected).

## 7. Producing the SRT from ASR / TTS timestamps

When you have per-word or per-phoneme timestamps (doubao TTS can emit word-level timing, Volc ASR emits utterance timing):
1. Group words into blocks by the 5–13 char / 1.5–4.5s rules above.
2. If you only have per-section TTS durations (not word timestamps), split each section proportionally by character count, then hand-tune the boundaries so each break lands on a comma/period.
3. After producing the SRT, always do a sanity pass reading it aloud — if a line feels like you'd run out of breath saying it in the allotted time, split it.
4. Write SRT in UTF-8, CRLF or LF line endings both work with ffmpeg/Pillow parsers.

## 8. Quality checklist before final render

- [ ] Every block is single-line (pure-Chinese) or zh/en two-line (bilingual).
- [ ] No block ends with punctuation `，。！？；：、`.
- [ ] No block exceeds 14 Chinese characters.
- [ ] No name / number / 4-char idiom is split across blocks.
- [ ] Every block's duration is between 1.5s and 4.5s.
- [ ] Font is Songti SC index 1 (historical) or PingFang SC (modern) — never the .ttc default face.
- [ ] Bar is a **tight pill** sized to the text (with ~36px side padding), rounded ~6px corners, NOT a full-width strip.
- [ ] Bar bottom sits ~32px above the video edge at 720p (not higher).
- [ ] Bar alpha is ~150/255 (not fully opaque, not invisible).
- [ ] Text has a 1–2px black outline (critical over bright scenes like snow/sunset/fire).
- [ ] Spot-check 3–4 frames: one bright (sky/snow), one dark (night/silhouette), one busy (crowd/architecture), one close-up.
