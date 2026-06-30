---
name: volcengine-asr
description: Volcengine Doubao Speech 2.0 录音文件识别 (volc.seedasr.auc) — Layer 3 knowledge loaded when OpenMontage uses tools/analysis/volc_asr.py. Best Chinese-language ASR available, cheap, zero local GPU. Produces transcript JSON + SRT + VTT with semantic punctuation. Use for Mandarin/Cantonese videos, mixed CN/EN content, podcasts, lectures, vlogs. When the SRT is destined for burned-in Chinese subtitles, ALSO load the `chinese-subtitles` skill for line-breaking/punctuation/typography rules — raw ASR output needs re-segmentation to look correct on screen.
---

# Volcengine Doubao Speech 2.0 ASR (volc.seedasr.auc)

ByteDance's Doubao Speech 2.0 录音文件识别 — the recording-file (async submit + poll) endpoint of Volcengine's seedasr family. It's the strongest off-the-shelf ASR for Chinese as of 2026/06, dramatically better than Whisper-large-v3 on Mandarin, Cantonese, and CN/EN code-switched audio. Punctuation, ITN (inverse text normalization), and DDC (disfluency removal) are all enabled by default in the OpenMontage wrapper.

The full client + subtitle splitter + SRT/VTT renderer is **inlined** into `tools/analysis/volc_asr.py` — there is no external dependency on the vst project. This skill documents what the tool actually does so the agent can drive it intelligently.

## When this skill is loaded

This file is auto-loaded by the OpenMontage agent runtime whenever `tools/analysis/volc_asr.py` (`VolcAsr`, `name="volc_asr"`) is selected by the tool router, or whenever the user explicitly asks for "Volcengine / Doubao / 豆包 / 火山 ASR / 录音文件识别 / volc.seedasr.auc / 中文字幕生成".

Always read this skill **before** calling `volc_asr.execute({...})`. The input schema is permissive but the failure modes (empty audio, oversize file, no audio stream, missing ffmpeg) all benefit from the recipes below.

Reference implementation (read-only): `~/code/my_project/video-subtitle-tool/`. Upstream API doc: https://www.volcengine.com/docs/6561/1354868.

## Quick decision guide — which ASR tool?

| Tool | Strength | When to pick |
|---|---|---|
| **`volc_asr`** (this) | Best Mandarin/Cantonese/CN-EN code-switch; cheap; emits SRT + VTT + segments[] in one shot; no local GPU | Default for any audio whose primary language is Chinese, or whose source is Chinese-internet (Bilibili, Douyin, Xiaohongshu, podcasts). Also fine for monolingual English if budget matters. |
| **`transcriber`** (WhisperX) | Offline, no API key, word alignment via wav2vec; experimental in OM | When network/API key unavailable, content is strictly English/European, or strict offline requirement. GPU-heavy — slow on CPU. **EXPERIMENTAL** — fallback only. |
| **`transcript_fetcher`** | Free, instant, exact creator-supplied captions | Source is YouTube/Bilibili with existing CC. Always try this **first** if URL is youtube/bilibili — saves API spend and gives speaker-curated text. |
| **ElevenLabs Scribe v2** (`speech-to-text` skill) | Speaker diarization, 90+ languages, audio_event tagging | Multi-speaker English-first content where WHO-said-WHAT matters. Not via `volc_asr`. |

Routing rule: `is_youtube_or_bilibili → transcript_fetcher → if empty, volc_asr → if Chinese-aware fails → ElevenLabs → if offline, transcriber`.

## Input handling

| Input ext | What happens | Notes |
|---|---|---|
| `.mp4 .mov .mkv .webm .m4v .avi .flv` | ffmpeg extracts audio to `output_dir/<stem>.<ext>`, then submits | Requires `ffmpeg` + `ffprobe` in PATH. Tool returns `ToolStatus.UNAVAILABLE` if missing. |
| `.mp3 .wav .ogg` | Submitted directly, no ffmpeg pass | Skip the extraction round-trip when you already have audio. |
| `.m4a .flac .aac .aiff .opus .webm-audio` | ffmpeg re-encodes to `audio_format` preset (default mp3) | Volcengine's payload accepts only `raw / wav / mp3 / ogg` — the wrapper transcodes anything else. |
| no audio stream | Returns `success=False, error="No audio stream found in <path>"` | Probed via `ffprobe -show_entries stream=codec_type`. |

`audio_format` preset (default `mp3`):
- `opus` → `.ogg`, 32k bitrate (smallest, recommended for long-form when bandwidth matters)
- `mp3` → `.mp3`, 64k bitrate (default; widest compatibility)
- `wav` → `.wav`, pcm_s16le (largest, lossless — only when you need it for post)

All presets resample to **16 kHz mono** — Doubao ASR ignores higher sample rates, and mono cuts payload size by ~50%.

## Audio constraints — hard API limits

Enforced before submit (returns user error, no API spend if violated):

- **Max duration: 18000 s (5 hours)** — `MAX_AUDIO_DURATION_S`. Split longer files yourself (ffmpeg `-ss`/`-t`).
- **Max file size: 512 MiB** — `MAX_AUDIO_SIZE_BYTES`. At opus-32k a 5-hour file is ~72 MB, so duration almost always hits first; size only matters for high-bitrate WAV.
- **Container formats**: `raw / wav / mp3 / ogg` only at the wire. Anything else → ffmpeg pass.
- **Sample rate / channels**: the API accepts most rates and channel layouts, but the OpenMontage wrapper forces 16 kHz / 1ch — this is what was empirically tuned in vst and gives best WER without bloating the upload.

Polling: timeout floor 30 min, otherwise `max(audio_duration * 1.5, 30min)`. Backoff 5/10/20/30s. 5 consecutive transient failures → fatal.

## Language hints

The `language` field is **advisory only** — Doubao 2.0 always auto-detects internally. The hint is echoed into `ToolResult.data["language"]` so downstream tools have a tag; it does **not** force the model.

| Hint | Use for |
|---|---|
| `"auto"` (default) | Most content. Includes Chinese with English code-switch, Cantonese (Yue), or unknown source language. |
| `"zh"` | Pure Mandarin podcasts/lectures where the downstream pipeline needs `language="zh"` literal. Still auto-detects. |
| `"en"` | Pure English — Doubao is competent but not best-in-class; prefer ElevenLabs Scribe v2 for hero English work. |
| `"ja"` | Japanese — supported but use sparingly; verify quality on a sample first. |

**Dialects:** Mandarin (普通话) and standard Cantonese (粤语) both work well out of the box. Strong regional accents (川渝、潮汕、东北重口) work but expect occasional miss-segmentation. Topolects beyond major dialects (闽南、客家、吴语) are not officially supported.

**CN/EN code-switch:** Volcengine handles short English insertions inside Mandarin sentences ("用了 ChatGPT 之后…") very well. Long English passages inside a "zh" hint may still get transcribed correctly but punctuation may be Chinese-style on English clauses — pass `"auto"` for mixed content.

**Anti-pattern:** Do not set `language="zh"` on pure English content — the model still auto-detects, but the wrapper tags the result as Chinese, which can mislead downstream language-routed tools (TTS dub, subtitle translator).

## Output shape — `ToolResult.data` fields

```python
{
    "transcript_text":   str,            # full flat transcript with punctuation
    "segments":          list[dict],     # [{id, start (s), end (s), text, words?}, ...]
    "word_timestamps":   list[dict],     # flat [{word, start (s), end (s), probability}, ...]
    "language":          str,            # echo of input hint ("" if auto)
    "duration_seconds":  float,          # from audio_info.duration, or ffprobe fallback
    "audio_path":        str,            # path to the (possibly extracted) audio
    "srt_path":          str | None,     # written when emit_subtitles=True and utterances exist
    "vtt_path":          str | None,
    "json_path":         str,            # <stem>_transcript.json — always written
    "task_id":           str,            # Volcengine request_id (also used as task_id)
    "model":             "volc.seedasr.auc",
    "raw_response":      dict | None,    # full upstream body for debugging / re-render
}
```

Times in `segments[]` and `word_timestamps[]` are in **seconds** (rounded to 3 dp). The raw Doubao response uses milliseconds; the wrapper normalizes to the Transcriber-compatible shape so swap-out works without rewriting downstream code. `word.probability` is always `1.0` — Doubao doesn't expose per-word confidence; the field exists for API parity.

Empty/silent audio → `success=True`, `transcript_text=""`, `segments=[]`, `srt_path=None`, `vtt_path=None`. **No exception** — pipelines should treat this as a valid "no speech" result.

## Subtitle splitting rules

Inherited defaults from vst, baked into the tool as `_MAX_CHARS_PER_LINE = 20`, `_MAX_DURATION_MS = 7000`. Override per-call via `max_chars_per_line` and `max_duration_ms` in `inputs`.

Algorithm (mirrors `vst.subtitle.splitter`):

1. Doubao returns semantic utterances (~27 chars/utt average for Chinese — already large-model-segmented).
2. If `len(text) ≤ max_chars AND duration ≤ max_duration_ms` → keep as one cue.
3. Else find **best punctuation cut** (`。！？，；!?,;.`) closest to text midpoint such that both halves fit `max_chars`.
4. If no punctuation works, find largest **inter-word silence ≥ 300 ms** that sits on a word boundary.
5. If neither, keep the long cue (renderer/player handles soft wrap).
6. Recursively split each half.
7. **Merge short adjacent pieces** (< 8 chars or < 1.5 s) when the gap is ≤ 500 ms and the merged cue still fits constraints — prevents single-character flashes.

Behavior per language:
- **Chinese**: text is already character-dense, `max_chars=20` ≈ a comfortable two-line cue. Drop to `12` for TikTok/Reels style tight captions.
- **English**: a "char" is a Latin character, so `max_chars=20` becomes too tight (≈3 words). Use `max_chars=42` for English-only content (standard CEA-608 line length).

## Common error codes

Status codes ride in the `X-Api-Status-Code` HTTP header (NOT the body). The wrapper classifies them and produces `success=False, error=<human readable>` for user/auth/fatal classes.

| Code | Class | Cause | What to do |
|---|---|---|---|
| `20000000` | success | task complete | Use result. |
| `20000001 / 20000002` | running | task still processing | Wrapper auto-polls, no action. |
| `20000003` | **empty** | silent audio / pure background music / unintelligible | Wrapper returns `success=True` with empty transcript — treat as "no speech". |
| `45000001` | user (or **auth** if message contains "auth/key/unauthor") | invalid params, missing field, OR bad API key | Check `VOLC_SPEECH_API_KEY`. If params, inspect `audio_format` and file path. |
| `45000002` | empty | uploaded audio was empty bytes | ffmpeg likely produced 0-byte output — check disk space and the source file. |
| `45000151` | user | wrong audio format header | Should be impossible via wrapper (only mp3/wav/ogg sent); indicates corruption. |
| `HTTP 401 / 403` | auth | API key rejected at gateway | Re-issue key via Volcengine console → 应用管理 → 豆包录音文件识别模型 2.0. |
| `HTTP 5xx` / network drop | transient | server-side blip | Wrapper retries submit once (5 s sleep) and polls with 5/10/20/30 backoff up to 5 consecutive failures. |

Env-var resolution order: `VOLC_SPEECH_API_KEY` → legacy `DOUBAO_SPEECH_API_KEY` → `./.env` → `~/.volcengine.env`. The wrapper scrubs the API key out of any error message before it reaches the user.

## Recipes

All examples assume the standard OpenMontage registry pattern:

```python
from tools.tool_registry import registry
registry.ensure_discovered()
asr = registry.get("volc_asr")
```

### 1) Pure transcription, no subtitle files

```python
out = asr.execute({
    "input_path": "/abs/path/podcast_ep_42.mp3",
    "emit_subtitles": False,
})
text = out.data["transcript_text"]
segs = out.data["segments"]   # list of {id, start, end, text, words?}
```

### 2) Video → SRT + VTT (the canonical flow)

```python
out = asr.execute({
    "input_path": "/abs/path/lecture.mp4",
    "output_dir": "/abs/path/projects/lecture/transcripts",
    "language": "auto",
})
# Writes: lecture_transcript.json + lecture.srt + lecture.vtt + lecture.mp3 (extracted)
srt_path = out.data["srt_path"]
```

### 3) Long-form podcast (>30 min) — Chinese, opus-encoded to save bandwidth

```python
out = asr.execute({
    "input_path": "/abs/path/3hour_podcast.mp4",
    "audio_format": "opus",         # .ogg @ 32k → ~22 MB for 3h
    "max_chars_per_line": 24,       # slightly looser for sit-down speech
    "max_duration_ms": 8000,
})
# Wrapper polls up to max(duration*1.5, 30min). 3h audio → up to 4.5h polling budget.
```

If you hit the 5h hard cap, split with ffmpeg **before** calling:
```bash
ffmpeg -i input.mp4 -ss 0    -t 17000 -c copy part1.mp4
ffmpeg -i input.mp4 -ss 17000        -c copy part2.mp4
```

### 4) Re-run on already-extracted audio (skip ffmpeg)

Once you've run a video once, the extracted audio sits next to the JSON. Re-running with the audio path skips extraction and saves ~10-30 s per pass:

```python
out = asr.execute({
    "input_path": "/abs/path/projects/lecture/transcripts/lecture.mp3",
    "emit_subtitles": True,
})
```

Note: the tool does NOT cache the ASR response itself — every call hits the API. (The reference `vst` CLI has a SHA1 fingerprint cache; the OpenMontage port does not currently expose it. Plan accordingly when iterating on subtitle params.)

### 5) Tight TikTok/Reels captions (Chinese)

```python
out = asr.execute({
    "input_path": "/abs/path/reel.mov",
    "max_chars_per_line": 12,       # one short line per cue
    "max_duration_ms": 3500,        # ≤ 3.5s on screen — readable at scroll speed
    "audio_format": "mp3",
})
```

### 6) English-only content with looser line length

```python
out = asr.execute({
    "input_path": "/abs/path/interview_en.wav",
    "language": "en",
    "max_chars_per_line": 42,       # standard English subtitle width
    "max_duration_ms": 6000,
})
```

## Anti-patterns

| Don't | Why |
|---|---|
| Submit clips with loud music + faint voice | Doubao prioritizes the dominant audio stream; music-heavy mixes produce empty (`20000003`) or hallucinated transcripts. De-mix or duck music first (e.g., `demucs`). |
| Expect speaker diarization | Doubao 2.0 does not label speakers. Multi-speaker overlap is transcribed as a single stream with no `speaker_id`. For diarization, switch to ElevenLabs Scribe v2 (`diarize=True`). |
| Set `language="zh"` on English content | The hint doesn't change recognition (auto-detect always runs) but it mistags `data["language"]`, which can mislead downstream language-routed tools. Use `"auto"` for mixed/unknown. |
| Use `wav` preset for long-form | 5h WAV ≈ 550 MB — exceeds 512 MiB cap. Use `opus` (default-ish) or `mp3` for anything > 30 min. |
| Re-encode an already-clean mp3 | Pass mp3/wav/ogg directly — the wrapper detects and skips ffmpeg. |
| Treat empty result as failure | `success=True, transcript_text=""` means the audio truly had no recognized speech. Downstream pipelines should write a 0-cue subtitle file (the wrapper already does) and continue. |
| Re-run repeatedly with different `max_chars_per_line` to tune | Every call hits the API. Run once with raw output, then re-split locally using `data["segments"]` + your own splitter — or copy the `_split_utterance` logic out of the tool. |

## Integration notes — OpenMontage pipelines

- **`localization-dub` pipeline**: reads `srt_path` as the source-language subtitle file. Pass it straight into the translator + TTS step. Keep `max_duration_ms ≤ 6000` so target-language TTS has timing headroom.
- **`clip-factory` / hook-finder**: uses `segments[]` with `start`/`end` (seconds) to score line-level hookiness and cut around them. Each segment is one Doubao utterance — already semantically coherent.
- **`podcast-repurpose`**: uses `transcript_text` (full flat text) as input to summarization + chapter extraction. Don't reconstruct from segments — the joined text already has Doubao's restored punctuation and ITN (numbers, dates, units).
- **`subtitle-burn`**: reads `srt_path` and burns via ffmpeg `subtitles=` filter. Set `emit_subtitles=True` (default) and let the wrapper produce the file rather than re-rendering from `segments[]`.
- **Cost discipline**: Volcengine 录音文件识别 standard tier prices around ~¥0.008/min as of 2026 — roughly 1/20th the ElevenLabs rate. Default to `volc_asr` for any Chinese content, batch jobs, or cost-capped pipelines. Reserve Scribe v2 for diarization-required English work.
