# Captions & Subtitles — Source Selection & Styling

This skill teaches the agent HOW to produce narration subtitles/captions in
OpenMontage. The critical rule is **source routing**: pick the right caption
source based on where the audio came from. Picking the wrong source costs
money, time, and accuracy (e.g., running ASR on self-generated TTS produces
avoidable errors like "鼙鼓" → "羊皮鼓").

## 1. Source routing rule (HARD RULE)

Ask one question: **who produced the narration audio?**

| Audio origin                                                | Caption source tool       | Why                                                                                  |
|-------------------------------------------------------------|---------------------------|--------------------------------------------------------------------------------------|
| **Self-generated via TTS** (we have the script) — cinematic, animated-explainer, hybrid, avatar-spokesperson, screen-demo, animation | **`tts_to_captions`**     | Ground-truth text is in the script; per-act durations are in `tts_manifest.json`. Zero cost, zero ASR errors. |
| **User-supplied audio / external source** — talking-head, podcast-repurpose, clip-factory, reference video, dubbed track, raw recording | **`volc_asr`** (preferred for Chinese) or **`transcriber`** (WhisperX, multilingual) | No script exists; ASR is the only way.                                               |
| **Both TTS and user audio** (hybrid, e.g. narrator + interviewee quotes) | **`tts_to_captions` for narrated sections; `volc_asr`/`transcriber` for the rest**; concatenate resulting CaptionCue arrays. | Per-source accuracy.                                                                 |

If in doubt: prefer `tts_to_captions` when a `script.json` exists alongside the
narration, otherwise fall back to ASR.

The two tools converge on a single canonical cue shape:

```ts
// CaptionCue (shared by TtsToCaptions, VolcAsr, SubtitleGen, ChineseSubtitle)
{ text: string; startMs: number; endMs: number }
```

This is the same shape Remotion's `<ChineseSubtitle>` consumes and the Pillow
`burn_subtitles` tool accepts. Subtitle rendering is source-agnostic.

## 2. When to use which renderer

Three render paths, pick based on `render_runtime`:

| Runtime     | Mechanism                                                                           | Best for                                                                                           |
|-------------|-------------------------------------------------------------------------------------|----------------------------------------------------------------------------------------------------|
| `remotion`  | Pass `subtitleCaptions: CaptionCue[]` as a prop; `<ChineseSubtitle>` renders Songti pill. | Chinese narration (chinese_pill preset), any video where Remotion is already doing overlays.       |
| `ffmpeg`    | Pass `subtitles.source: <path>.srt` to video_compose; libass burns the file.        | Non-Remotion renders; English/word-highlight via SubtitleGen word_by_word/karaoke SRT.             |
| `pillow`    | `tools/video/burn_subtitles.py` paints frames via Pillow → piped to ffmpeg.         | Matching the chinese-subtitles skill's tight Songti pill look when libass styling is insufficient. |

Prefer the in-Remotion path for Chinese documentaries: it produces the exact
rounded-pill + 2px black outline look from `.agents/skills/chinese-subtitles/`,
and avoids macOS libass styling limitations.

## 3. Presets

Use the splitter preset that matches the visual treatment:

| Preset          | Target/Max chars | Max duration | Use case                                                                 |
|-----------------|------------------|--------------|--------------------------------------------------------------------------|
| `chinese_pill`  | 13 / 22          | 4000 ms      | **Default for Chinese narration** — single-line Songti pill, matches chinese-subtitles skill. |
| `subtitle`      | 20 / 28          | 7000 ms      | Long-form YouTube-style, English caption.                                |
| `long`          | 30 / 42          | 10000 ms     | Audiobooks, slow documentary with long lines.                            |

Overrides: pass `max_chars_per_line` / `hard_max_chars` / `max_duration_ms` to
`tts_to_captions.execute()` for non-standard layouts (e.g., wide-screen
two-line subs at 4K).

## 4. Workflow for self-TTS-narrated videos (cinematic / explainer / hybrid)

This is the path we took for the Tang dynasty MVP, and it should be the
DEFAULT for any AI-generated-narration video going forward:

1. **Script stage** → `script.json` with `acts[].narrative` (the exact TTS text).
2. **Assets stage → TTS**: iterate acts, call `tts_selector` (or `doubao_tts` directly),
   collect per-act audio paths + measured durations, write `tts_manifest.json`.
3. **Assets stage → Captions**: call `tts_to_captions.execute({script, tts_manifest, preset: "chinese_pill", output_path: "artifacts/captions.json"})`.
   - Do NOT call `volc_asr` or `transcriber` on the narration audio — wasteful and lossy.
4. **Edit stage**: record `edit_decisions.subtitles = {enabled: true, style: "chinese_pill", captions: <array>, captions_source: "tts_ground_truth", margin_bottom: 80}`.
5. **Compose stage (Remotion)**: pass `subtitleCaptions: captions[]` in Remotion props; `<ChineseSubtitle>` renders them. No post-burn needed.
6. **Compose stage (FFmpeg fallback)**: call `subtitle_gen.execute({captions, format: "srt", output_path})` to emit SRT, then pass `subtitles.source` to video_compose.

## 5. Workflow for user-supplied audio (talking-head / podcast)

1. **Script/Assets stage**: call `volc_asr` (Chinese) or `transcriber` (WhisperX, multilingual) on the source audio. Collect segments with word timings.
2. Pass ASR output through `subtitle_gen.execute({segments, format: "json", ...})` using word-by-word or karaoke highlight for TikTok/Reels style.
3. For Chinese dialogue that needs the pill style, pass `volc_asr`'s built-in `captions` array directly (it already runs punctuation-aware splitting with `caption_style: "chinese_pill"`) — do NOT re-split.
4. Pass `corrections` dict to SubtitleGen for predictable ASR errors (proper nouns, product names).

## 6. Anti-patterns (DO NOT)

- **DO NOT** run VolcAsr/Transcriber on audio that OpenMontage just generated via TTS. It burns money, adds latency, and introduces transcription errors for rare words. The ground-truth path exists specifically to avoid this.
- **DO NOT** hand-roll caption splitting in ad-hoc Python. Use `tools.subtitle.caption_splitter` (text-only) or let `tts_to_captions` / `volc_asr` do it. Repeated splitter implementations drift.
- **DO NOT** mix second-based and millisecond-based timestamps without conversion. The canonical interchange shape is `{startMs, endMs}` (ms); SRT/VTT renderers convert internally.
- **DO NOT** put two lines of pure Chinese subtitles on screen at once. The chinese-subtitles skill mandates single-line; use shorter cues.
- **DO NOT** burn captions via FFmpeg libass if you want the Songti pill look. Use Remotion ChineseSubtitle or Pillow burn_subtitles; libass cannot reproduce the rounded pill + tight fit + 2px black-outline look.

## 7. Validation

After generating captions, always verify:

1. **Character parity for Chinese narration**: sum of CJK chars across captions == sum of CJK chars in the script narration. Catches accidental character drops from over-aggressive punctuation stripping.
2. **No cue exceeds hard_max_chars for the chosen preset** (22 for chinese_pill). Long lines overflow the pill at 1080p.
3. **Last cue endMs ≈ total TTS duration ± 200 ms**. Drift means bad act-joins in the manifest.
4. **Spot-check proper nouns** (names, places, rare words) appear exactly as in the script. This is the primary reason ground-truth beats ASR.

## 8. Relevant files

- `tools/subtitle/caption_splitter.py` — shared pure-Python splitter + time distributor + `CaptionCue` dataclass.
- `tools/audio/tts_to_captions.py` — `TtsToCaptions` BaseTool (script + manifest → captions).
- `tools/analysis/volc_asr.py` — `VolcAsr` with built-in chinese_pill splitter and `captions` output key.
- `tools/analysis/transcriber.py` — `Transcriber` (WhisperX) for multilingual ASR.
- `tools/subtitle/subtitle_gen.py` — `SubtitleGen` BaseTool (segments-or-captions → SRT/VTT/JSON).
- `remotion-composer/src/components/ChineseSubtitle.tsx` — Songti pill React component (ms-based CaptionCue[]).
- `tools/video/burn_subtitles.py` — Pillow frame-pipe burner (matches chinese-subtitles skill exactly).
- `.agents/skills/chinese-subtitles/SKILL.md` — typography spec for Chinese pill subtitles (font sizes, padding, radius, outline).
- `schemas/artifacts/captions.schema.json` — JSON schema for CaptionCue[].
- `schemas/artifacts/edit_decisions.schema.json` — `subtitles.captions` and `subtitles.captions_source` fields.
