---
name: volcengine-bigmusic
description: Generate cinematic, mood-driven instrumental BGM (no vocals) with Volcengine BigMusic / Seed-Music. Use when OpenMontage needs background music for trailers, explainers, screen demos, podcasts, or final compose — anywhere you want pure instrumental underscore rather than a song with vocals. Pay-by-duration, 30–120s tracks.
---

# Volcengine BigMusic (Seed-Music v5.0)

Loaded by `tools/audio/volc_bigmusic.py` — the OpenMontage wrapper around Volcengine's `GenBGMForTime` + `QuerySong` pay-by-duration BGM endpoint. The Python tool handles auth (Signature V4), task submission, polling, and download-URL fetching. **You only need to author the prompt and pick a few parameters.**

This is the **BGM specialist** in OpenMontage's audio stack — sitting alongside `music` (ElevenLabs, full songs with vocals) and `mmx-cli` (MiniMax Music, alternative BGM provider). The compose pipeline picks between them via `[bgm].provider` in `configs/default.toml`.

## When this skill is loaded

The agent loaded this skill because it is about to call `VolcBigMusic().execute(...)` from `tools/audio/volc_bigmusic.py`. Read this whole file before composing the prompt — BigMusic's prompt language is Chinese-first and the failure modes are non-obvious.

## Quick decision guide

| Need | Use BigMusic? | Notes |
|---|---|---|
| Cinematic underscore for trailer/teaser | **Yes** | Sweet spot. Texture + emotional arc, no vocals to fight narration |
| Background music for explainer/podcast/screen demo | **Yes** | 60–120s loops; mix at low volume under VO |
| Atmospheric / ambient bed | **Yes** | Excellent at minimal electronic, neo-classical pads, zen flutes |
| Eastern / Chinese cultural pieces | **Yes** | Native Chinese prompt language; 古筝 / 竹笛 / 五声音阶 hit reliably |
| Lo-fi study beats, jazzy chill | **Yes** | Honors specific instrument + tempo vocabulary |
| Full song with vocals, verse/chorus structure | **No** — use `music` (ElevenLabs) | BigMusic is instrumental-only |
| Lyrical content / "song about X" | **No** — use `music` (ElevenLabs) | No lyric generation in v5.0 |
| Need to sound like a specific real artist/track | **No** — copyright + similarity check will block | See `MusicSimilarityDetectionNotPassed` below |
| Backup when ElevenLabs is rate-limited or off-budget | **Yes** | Pay-by-duration; comparable cost; no credit card |

vs `mmx-cli` (MiniMax Music): BigMusic has **stronger Chinese cultural instruments**, **more reliable cinematic texture**, **WAV-native output**. MiniMax is faster and slightly cheaper but tends toward generic muzak on vague prompts. Default to BigMusic for OpenMontage cinematic compose; switch to MiniMax only on persistent `50000001` similarity failures.

## Prompt structure

BigMusic v5.0 dropped the structured `Genre/Mood/Instrument/Theme` enums — **everything is now driven by a single Chinese free-text `Text` field**. The wrapper accepts English `genre` and `mood` params but folds them into the Chinese prompt. **Author in Chinese for best fidelity**; the wrapper will pass English through but the model was trained on Chinese descriptors.

### Canonical prompt template (Chinese)

```
[场景/用途] + [具体乐器 2-4 种] + [节奏/速度] + [情绪/质感] + [纯音乐 / 无人声]
```

Concrete pattern:

```
"<场景描述> + <具体乐器列表> + <节奏速度> + <情绪关键词> + 纯音乐"
```

Example (good):
```
"科技产品发布预告片配乐，合成器 pad 与轻量打击乐，中速渐进推进，未来感、克制、留白，纯音乐"
```

Example (bad — too vague, will hit similarity check):
```
"温暖治愈的钢琴"
```

### Required ingredients (in order of importance)

1. **Scene/use context** — `预告片`, `解说`, `教学开场`, `冥想引导`, `城市夜景`, `产品演示`
2. **2-4 specific instruments** — see vocabulary tables below. **Don't list more than 4** — overstuffed instrument lists produce muddy mixes.
3. **Tempo/motion descriptor** — `轻快`, `中速`, `缓慢推进`, `渐进`, `零敲击`, `稳定鼓点`
4. **Mood/texture (2-3 words)** — emotional anchor; mix concrete (`空灵`, `紧绷`) with abstract (`治愈`, `史诗`)
5. **`纯音乐` / `无人声`** — mandatory anti-vocal tag, even though v5.0 is instrumental by default

### Genre vocabulary (proven to hit)

| Tag (CN) | English equivalent | Best for |
|---|---|---|
| `电影感` / `史诗` | cinematic / epic | Trailers, hero shots, climax beats |
| `极简电子` / `氛围` | minimal electronic / ambient | Screen demos, focus, meditation |
| `新古典` / `室内乐` | neo-classical / chamber | Documentary, explainer, retrospective |
| `城市爵士` / `Lo-Fi` | urban jazz / lo-fi | Podcast intro, casual vlog |
| `东方禅意` / `国风` | Eastern zen / Chinese traditional | Cultural, tourism, tea/wellness |
| `轻快流行` / `励志` | upbeat pop / motivational | Course intros, product hype |
| `黑色电影` / `悬疑` | film noir / suspense | Mystery, true-crime, thriller cold-open |
| `节奏蓝调` / `R&B` | R&B / soul | Lifestyle, beauty, fashion |

**Avoid these triggers** — they over-match the training corpus and frequently fail similarity check: `温暖治愈`, `轻柔舒缓`, `钢琴曲`, `纯钢琴`, `森林` (alone), `星空` (alone). Combine them with 2+ other specific descriptors.

### Mood vocabulary by use case

| OpenMontage use case | Mood phrase to drop in |
|---|---|
| Trailer drop-in | `紧张推进 / 蓄势爆发 / 戏剧化` |
| Explainer underscore | `沉稳清晰 / 留白 / 思考感` |
| Screen demo ambient | `极简 / 专注 / 零干扰 / 缓慢演化` |
| Cinematic teaser | `空灵悠远 / 蓄力 / 渐进式张力` |
| Course/edu intro | `明亮温暖 / 启发感 / 上扬旋律` |
| Podcast intro/outro | `城市感 / 慵懒 / 鼓刷质感` |
| Culture / wellness | `禅意 / 东方留白 / 自然采样` |

### Instrument vocabulary

Reliable (use freely): `钢琴`, `木吉他`, `合成器 pad`, `弦乐`, `大提琴`, `小提琴 solo`, `竹笛`, `古筝`, `尺八`, `电钢琴`, `808 鼓`, `刷鼓`, `低频 bass`, `音乐盒`, `Rhodes`, `定音鼓`, `军鼓 rim`.

Use sparingly: full orchestras (`管弦乐团`), heavy metal kits (`重型套鼓`), specific named synth models (the model doesn't know them).

## Parameter cheat sheet

```python
VolcBigMusic().execute({
    "prompt": "...",           # Chinese free-text, see template above
    "duration": 60,            # int seconds, [30, 120], DEFAULT 60
    "genre": "cinematic",      # optional, folded into prompt
    "mood": "uplifting",       # optional, folded into prompt
    "output_path": "projects/<proj>/assets/audio/bgm_01.wav",
    "rewrite": False,          # set True on similarity-check failure retry
    "format": "wav",           # "wav" (default, ~10MB/min) | "mp3" (ffmpeg, ~1.4MB/min)
    "timeout": 300,            # poll timeout seconds
})
```

| Parameter | Guidance |
|---|---|
| `duration` | **Always ≥ 60**. 30s prompts hit `MusicSimilarityDetectionNotPassed` 3-4x more often than 60s. Use 30 only for stingers; 90-120 for full underscores. |
| `prompt` | Chinese, 25-60 characters. Too short → muzak; too long → confused mix. End with `纯音乐`. |
| `genre` / `mood` | English convenience params — the wrapper translates and prepends to `prompt`. Authoring `prompt` directly in Chinese is always better than relying on these. |
| `rewrite` | Triggers BigMusic's internal LLM prompt-rewriter. **Use on retry**, not first attempt — it costs latency and sometimes drifts the brief. |
| `format` | `wav` default (lossless, no extra deps). `mp3` requires `ffmpeg` and re-encodes at 192k. The server **only** returns WAV — `mp3` is post-processed. |
| `timeout` | Submit returns immediately with `TaskID`; the wrapper polls `QuerySong`. 60s tasks resolve in ~20s. Keep default `300` unless batch-parallel. |
| `output_path` | Suffix is **rewritten to match actual format** — the server response's `Content-Type: video/mp4` is misleading; real bytes are RIFF/WAVE. |

### Failure recovery

- `[50000001] MusicSimilarityDetectionNotPassed` — copyright/similarity check failed. Retry sequence:
  1. Rewrite prompt: add 2-3 more specific descriptors (instrument + scene + tempo)
  2. Swap mood tag: `温暖治愈` → `空灵悠远` / `城市爵士` / `极简电子`
  3. Re-invoke with `rewrite=True`
  4. Only as last resort: fall back to `mmx-cli`
- `[200028] APINoSource` — pay-by-duration billing not enabled on the Volcengine console. User-side fix, not a prompt issue. Surface to user.
- `[100010] InvalidRequestParams` — `duration` out of `[30, 120]` range. Clamp and retry.
- Timeout — task is still processing server-side; **don't resubmit**, extend timeout to 600 and re-poll the existing `TaskID` if exposed by the wrapper.

## Recipes

### 1. Cinematic trailer drop-in (epic, 60s)

```python
VolcBigMusic().execute({
    "prompt": "电影感预告片配乐，弦乐与低频鼓，缓慢蓄势到爆发，史诗、戏剧化、张力，纯音乐",
    "duration": 60,
    "output_path": "projects/<proj>/assets/audio/bgm_trailer.wav",
})
```

### 2. Explainer underscore (neo-classical, 90s, low-attention)

```python
VolcBigMusic().execute({
    "prompt": "知识解说视频背景音乐，钢琴与轻量弦乐 pad，中速稳定推进，沉稳清晰、留白、思考感，纯音乐",
    "duration": 90,
    "output_path": "projects/<proj>/assets/audio/bgm_explainer.wav",
})
```

### 3. Screen demo ambient (minimal electronic, 120s loop)

```python
VolcBigMusic().execute({
    "prompt": "产品演示极简氛围背景，合成器 pad 与低频 bass，零敲击节奏，专注、缓慢演化、未来感，纯音乐",
    "duration": 120,
    "output_path": "projects/<proj>/assets/audio/bgm_demo.wav",
})
```

### 4. Cinematic teaser cold-open (suspense, 45s)

```python
VolcBigMusic().execute({
    "prompt": "悬疑短片冷开场，电钢琴琶音与定音鼓 rim，缓慢推进，紧绷、克制、悬念蓄力，纯音乐",
    "duration": 45,
    "output_path": "projects/<proj>/assets/audio/bgm_coldopen.wav",
})
```

### 5. Eastern/cultural piece (zen flute + guzheng, 75s)

```python
VolcBigMusic().execute({
    "prompt": "文旅短片东方禅意配乐，竹笛与古筝对话，留白与五声音阶，空灵悠远、自然采样质感，纯音乐",
    "duration": 75,
    "output_path": "projects/<proj>/assets/audio/bgm_eastern.wav",
})
```

### 6. Similarity-retry pattern

First attempt failed with `[50000001]`. Rewrite and enable `rewrite`:

```python
# Original failed:    "温暖治愈的钢琴背景音乐"
# Rewritten:
VolcBigMusic().execute({
    "prompt": "课程总结回顾配乐，木吉他与音乐盒，缓慢摇曳节奏，温柔回望、淡淡惆怅、夕阳感，纯音乐",
    "duration": 60,
    "rewrite": True,
    "output_path": "projects/<proj>/assets/audio/bgm_outro.wav",
})
```

## Anti-patterns

| Don't | Why |
|---|---|
| Write English-only prompts | v5.0 was trained on Chinese descriptors; English passes through but model fidelity drops. Author in Chinese. |
| Use `duration=30` for any production track | 3-4x higher similarity-failure rate. Reserve 30s for stingers/intros only. |
| List 5+ instruments | Mix gets muddy, instruments smear. Cap at 4. |
| Use template moods (`温暖治愈`, `轻柔舒缓`, `pure piano`) alone | Over-matches training corpus → `MusicSimilarityDetectionNotPassed`. Combine with scene + tempo + texture. |
| Reference real artists/tracks/songs | Similarity check will block. Describe the *feel*, not the source. |
| Ask for vocals or lyrics | v5.0 is instrumental-only. Route to `music` (ElevenLabs) for vocals. |
| Request verse/chorus song structure | BigMusic produces continuous mood pieces, not song forms. |
| Set `format="mp3"` for the master | WAV is the native bitstream; mp3 is a lossy ffmpeg re-encode. Convert downstream if needed, not at generation time. |
| Resubmit a timed-out task | The server is still working — you'll just queue a duplicate and pay twice. Extend timeout and re-poll. |
| Mix conflicting moods (`epic AND minimal`, `upbeat AND meditative`) | Model picks one and ignores the other. Decide before prompting. |
| Hard-code `output_path` with `.mp3` extension expecting WAV | The wrapper auto-rewrites suffix to actual format. Don't fight it. |

## Verification checklist for every BGM render

- [ ] Duration matches the video segment it'll underscore (or is long enough to loop cleanly)
- [ ] No vocal artifacts (BigMusic should never produce vocals; if it did, file a bug)
- [ ] Mood reads as briefed when played under the actual VO/footage
- [ ] Output file is RIFF/WAVE (PCM 16bit / 44.1kHz / stereo) — `file <path>` confirms
- [ ] Audio level leaves headroom for compose-stage VO ducking (target around -18 to -14 LUFS)
- [ ] No similarity-check warnings in `<output>.meta.json` (if `--meta` was set)

## Integration notes

- **Final compose stage**: BGM is mixed under narration at `[bgm].volume` (typically 0.15–0.25 vs VO 1.0). The `scripts/mix_audio.sh <video> <narration> <bgm> <out>` script handles ducking.
- **Cinematic pipeline default**: BigMusic for hero-arc trailers and teaser cold-opens; ElevenLabs `music` only when vocals are part of the brief.
- **Cost discipline**: pay-by-duration; 60s WAV ≈ small fraction of a Seedance clip. Budget BGM separately from video in proposal stage.
- **Asset reuse**: A single 90–120s BGM track can underscore an entire 1–2 minute explainer. Don't regenerate per segment unless mood explicitly changes.
