---
name: volcengine-tts
description: Generate narration with Volcengine Doubao Speech 2.0 (seed-tts-2.0) — Mandarin, English, JP, ES, ID, PT, KO + Chinese dialects. Use when producing voiceover for Chinese-first pipelines, when the user prefers Doubao/火山引擎/豆包, when an expressive context prompt is needed, or when subtitle-grade timestamp metadata matters.
---

# Volcengine TTS (seed-tts-2.0)

Layer 3 knowledge for the OpenMontage Doubao Speech 2.0 provider. Loaded when the agent calls `tools/audio/doubao_tts.py` (provider id `doubao`) or routes through `tools/audio/tts_selector.py` with `preferred_provider="doubao"`.

This skill covers the **current API** (`seed-tts-2.0` resource, `X-Api-Key` auth, `seed-tts-2.0-standard` / `seed-tts-2.0-expressive` models). The companion `.agents/skills/doubao-tts/` skill documents the legacy workflow + async long-form endpoint and is still authoritative for character-level timestamps and the async submit/query flow — read it for the long-form subtitle pipeline. Read this one for voice selection, expressive prompting, and parameter tuning.

## When this skill is loaded

- `tools/audio/doubao_tts.py` — `DoubaoTTS().execute({...})` direct calls
- `tools/audio/tts_selector.py` — when `preferred_provider="doubao"` or the scorer picks Doubao
- Any pipeline that prefers Mandarin TTS or needs `context_texts` expressive control

The wrapping tool already handles HTTP, auth, retries, file writes, and the `.meta.json` sidecar — your job is to pick the right voice, model, and prompt.

## Quick decision guide — when to pick Doubao vs alternatives

| Use Doubao when | Use alternative |
|---|---|
| Mandarin / Chinese narration of any kind | English-only project with no Chinese — ElevenLabs / OpenAI TTS often more natural |
| User says 火山引擎 / 豆包 / Volcengine | User asks for a specific cloned voice (ElevenLabs) |
| Need character-level timestamps for hard-cut subtitles | Need real-time streaming response — Doubao HTTP is batch-only |
| Need dialect (Sichuan / Shaanxi / Dongbei) | Need ultra-low latency interactive voice — use a streaming provider |
| Need expressive `context_texts` ("用痛心的语气说话") | Need voice cloning from a sample — that uses `seed-icl-2.0`, not this provider |
| Bilingual zh+en narration in one clip (Vivi 2.0, Tina 2.0) | Need >30 s of continuous music synthesis — wrong tool, use `volc_bigmusic` |

Animated-explainer Chinese pipelines should default to Doubao. Talking-head English pipelines should default to ElevenLabs and only fall back to Doubao if the user requests Volcengine.

## Prompt structure — the canonical request

`DoubaoTTS` is parameter-driven, not prompt-engineered, but the **text content** and **`context_texts`** are the levers.

```python
from tools.audio.doubao_tts import DoubaoTTS

DoubaoTTS().execute({
    "text": "如果 AI 真的会改变未来，普通人到底该怎么参与？",
    "voice_id": "zh_female_vv_uranus_bigtts",   # Vivi 2.0 — safe default
    "model": "seed-tts-2.0-standard",           # or "seed-tts-2.0-expressive"
    "speech_rate": 0,                           # -50..100 (100 = 2x)
    "sample_rate": 24000,
    "output_path": "projects/<proj>/assets/audio/narration_01.mp3",
    "enable_subtitle": True,                    # DEFAULT ON — writes <path>.words.json with per-character timestamps
    # "context_texts": ["用沉稳的纪录片旁白语气朗读"],  # only with expressive
})
```

> **字级时间戳（默认开启）：**
> 按[官方文档](https://www.volcengine.com/docs/6561/2528925?lang=zh)，在 `audio_params` 下传 `"enable_subtitle": true`（默认即 true），服务端会在 stream 每个 `sentence` 帧的 `words[]` 里返回每个字的 `{word, startTime, endTime, confidence}`（单位秒）。DoubaoTTS 工具自动聚合多句、转成毫秒、写入 `<output_path>.words.json` 侧车，供 `TtsToCaptions` 做音素级精确对齐。唯一的接口就是 HTTP 单向流 `/api/v3/tts/unidirectional`（X-Api-Key 新鉴权，resource `seed-tts-2.0`）。
>
> **延迟代价（实测，同一声线/语速/文本 N=7 轮对照）：**
> - 首字节（TTFB）：~300ms，开/关一致（**听到第一个字的时间不受影响**）
> - 总请求耗时：开字幕后 +600ms 左右（服务端在音频发完后跑 forced alignment，多发 1–2 个 metadata 帧，不携带音频）
> - 音频字节、计费字符数、chunk 数：完全一致（**不多花钱、音频不变**）
>
> **为什么默认开：**
> 多出来的 600ms 不是"声音晚到 600ms"——音频字节流和关字幕时完全同时到达，边收边播零延迟。额外开销是"音频已经发完，metadata 多算了 600ms"。在 OpenMontage 的离线批处理 pipeline（assets 阶段发 TTS → 存盘 → 下一步），这 600ms/句埋在分钟级的视频生成/渲染总时间里完全看不见。火山官方默认关是因为他们要服务实时对话/智能硬件（那里最后几个字的字幕高亮会晚 600ms 定稿），OpenMontage 不是那个场景。
>
> **什么时候传 `enable_subtitle=False`：**
> - 低延迟实时播放/对话场景（流式播到哪对齐到哪，最后几字字幕会滞后 600ms 定稿）
> - benchmark / debug 对照实验（测纯音频延迟、对比不同声线对齐质量）
>
> **关掉之后的下游影响（重要）：**
> `TtsToCaptions` 检测到 `<path>.words.json` 侧车缺失时，**静默回退**到字符比例分配时间戳——不会报错，但 cue 切点会变钝（不再精确落在呼吸点）。这个回退是**可观测**的：看 `TtsToCaptions` 输出的 `word_aligned_acts` / `char_proportional_acts` 计数，`char_proportional_acts > 0` 就说明有段落没拿到字级对齐。

### Text content rules (these affect output quality more than any knob)

1. **Punctuation is pacing.** Chinese commas `，` give a short breath, periods `。` a longer one, question marks `？` a rising inflection. Strip excess ellipses `……` unless you actually want a long pause — the model holds them.
2. **Numbers read literally.** `2026` reads as 二零二六, not 两千零二十六. Force a reading by writing it as you want it spoken: `二零二六年` or `两千零二十六年`. Same for `3.5%` → `百分之三点五`.
3. **English-in-Chinese.** Single English words inside Chinese text are pronounced English. For acronyms, write them as the user would say them: `A I` if you want letters, `AI` if you want the loanword. Doubao mostly handles `GPT-4`, `iPhone`, `API` correctly. Long English sentences inside Chinese will switch the model into English mode mid-clip — split the request instead.
4. **No emoji, no Markdown.** Strip both before sending. `**重点**` will read literally as "星星 重点 星星".
5. **LaTeX / math.** Doubao does not parse `$\\alpha$`. Spell it out: `阿尔法`. The wrapper does not pre-process — feed clean text.

### `context_texts` — the expressive control surface

Only honored by `seed-tts-2.0-expressive`. Pass a list of natural-language style instructions:

```python
"model": "seed-tts-2.0-expressive",
"context_texts": [
    "用深夜电台主持人一样温柔低沉的语气朗读",
    "重点词稍作停顿，结尾下沉",
],
```

Patterns that land reliably:
- `用 <职业/角色> 的语气` — `新闻播音员`, `纪录片旁白`, `脱口秀主持人`, `历史老师`
- `用 <情感> 的语气` — `痛心`, `兴奋`, `严肃`, `调侃`, `怀念`, `愤怒`
- `语速 <稍快|稍慢>` — micro-tuning on top of `speech_rate`
- `重点词加重` — emphasis hint

`context_texts` is **not billed** — only the `text` content counts. Use it generously when the standard model sounds flat.

## Parameter cheat sheet

| Param | Default | Range / values | Notes |
|---|---|---|---|
| `voice_id` | `DOUBAO_SPEECH_VOICE_TYPE` env | see speaker table below | Required practically; pick from catalog |
| `resource_id` | `seed-tts-2.0` | leave as-is | Only change for legacy resources |
| `model` | `seed-tts-2.0-standard` | `standard` / `expressive` | Expressive is higher latency, accepts `context_texts` |
| `speech_rate` | `0` | `-50` (0.5x) to `100` (2x) | Start at `0`. If too long, try `25` before re-cutting text |
| `sample_rate` | `24000` | 8000 / 16000 / 22050 / 24000 / 32000 / 44100 / 48000 | 24000 is the sweet spot — higher only matters for music beds |
| `format` | `mp3` | mp3 / pcm / ogg_opus / wav | Use `mp3` for delivery, `wav` if downstream needs lossless |
| `pitch` | `0` | `-12` to `+12` semitones | Subtle changes only — heavy shifts sound chipmunked |
| `volume` | `0` | `-50` to `100` | Normalize in compose, not here |
| `silence_duration` | `0` | `0`–`30000` ms | Tail silence; useful for clean cuts in compose |
| `enable_subtitle` | `true` | bool | Default ON. Returns per-character word timestamps in the stream, written to `<output_path>.words.json` as `[{word,startMs,endMs,confidence}]` (ms). Powers TtsToCaptions phoneme-accurate alignment. Set `false` for low-latency/realtime use (saves ~600ms tail latency, no extra billing, same audio bytes) — but then TtsToCaptions silently falls back to char-proportional cue timing (slightly blunter cut points, no error). The fallback is observable via TtsToCaptions output `word_aligned_acts` / `char_proportional_acts` counts. **Do NOT set `enable_timestamp`** (that's the old async-endpoint flag, wrong name for this API). |
| `context_texts` | — | list[str] | Only with `expressive` model |
| `output_path` | — | absolute path | Wrapper writes audio + `<path>.json` metadata sidecar |

### Common gotchas

- **`load grant: requested grant not found`** → using old `X-Api-App-Id`/`X-Api-Access-Key` flow. Set `DOUBAO_SPEECH_API_KEY` only; the wrapper sends `X-Api-Key`.
- **`speaker not found`** / **`45000001`** → typo in `voice_id`. Speaker IDs end in `_uranus_bigtts` for seed-tts-2.0. Don't trust legacy `BV###_streaming` IDs here.
- **`unsupported additions explicit_language zh-cn`** → do not pass `additions.explicit_language`. The current wrapper omits it; if you add it manually, you'll trip this on some key types.
- **Mixed-language drift mid-clip** → split into two requests with different `voice_id` and `language`, then concat in compose.

## Speaker cheat sheet — the 15 voices to know

Full catalog has 70+ voices; these are the ones to reach for first. All IDs verbatim.

### Chinese narration (most-used)
| Vibe | ID | Why |
|---|---|---|
| Warm versatile female (default) | `zh_female_vv_uranus_bigtts` | Vivi 2.0. Safe default. Also reads zh/ja/id/es-mx + Sichuan/Shaanxi/Dongbei dialects. |
| Clear professional male | `zh_male_m191_uranus_bigtts` | 云舟 2.0. Default for tech explainer / animated explainer male option. |
| Warm motherly female | `zh_female_wenroumama_uranus_bigtts` | 温柔妈妈 2.0. Storytelling, lifestyle, parenting. |
| Intellectual female | `zh_female_zhixingnv_uranus_bigtts` | 知性女声 2.0. Podcast / business / female POV essay. |
| Late-night podcast male | `zh_male_shenyeboke_uranus_bigtts` | 深夜播客 2.0. Slow, low, reflective. |
| Documentary baritone | `zh_male_cixingjieshuonan_uranus_bigtts` | 磁性解说男声 / Morgan 2.0. Nature docs, retrospective. |
| Suspense male | `zh_male_xuanyijieshuo_uranus_bigtts` | 悬疑解说 2.0. True-crime, mystery, hooks. |
| Commercial male | `zh_male_guanggaojieshuo_uranus_bigtts` | 广告解说 2.0. Punchy ads / promos. |
| Inspirational female | `zh_female_jitangnv_uranus_bigtts` | 鸡汤女 2.0. Self-help / motivational. |

### Kids / character (Chinese)
| Vibe | ID | Why |
|---|---|---|
| Kids storybook | `zh_female_shaoergushi_uranus_bigtts` | 少儿故事 2.0. Bedtime / picture-book pacing. |
| Child character | `zh_female_peiqi_uranus_bigtts` | 佩奇猪 2.0. Bright, playful, very young. |
| Monkey King | `zh_male_sunwukong_uranus_bigtts` | 猴哥 2.0. Iconic mischievous male character. |
| Period drama female | `zh_female_gufengshaoyu_uranus_bigtts` | 古风少御 2.0. Wuxia / xianxia / costume drama. |

### English voiceover
| Vibe | ID | Why |
|---|---|---|
| US female (default) | `en_female_dacey_uranus_bigtts` | Dacey. Natural American female VO. |
| US male (default) | `en_male_tim_uranus_bigtts` | Tim. Natural American male VO. |
| US female alt | `en_female_stokie_uranus_bigtts` | Stokie. Brighter alternative to Dacey. |

### Defaults by OpenMontage pipeline
- **Animated explainer (Chinese)** → `zh_female_vv_uranus_bigtts` (Vivi). Male alt → `zh_male_m191_uranus_bigtts` (云舟).
- **Animated explainer (English)** → `en_female_dacey_uranus_bigtts`. Male alt → `en_male_tim_uranus_bigtts`.
- **Talking-head Chinese essay** → `zh_female_zhixingnv_uranus_bigtts` (知性女声) or `zh_male_shenyeboke_uranus_bigtts`.
- **Documentary / retrospective** → `zh_male_cixingjieshuonan_uranus_bigtts` (磁性解说男声).
- **Kids / children's content** → `zh_female_shaoergushi_uranus_bigtts`.

For the full 70+ voice catalog, read `/Users/eriklee/.claude/skills/erik-volcengine-tts/references/volcengine-speakers.md` (read-only reference).

## Timestamp alignment — when it matters

With `enable_subtitle: True` (default), the wrapper persists per-character timestamps to `<output_path>.words.json`. Each entry has:
- `word` — the literal character/word substring spoken (punctuation attached to the preceding character)
- `startMs`, `endMs` — millisecond-accurate timing relative to the audio start
- `confidence` — 0–1 alignment confidence
- Sentence-level boundaries (clean cut points for compose)

Use this metadata when:
- **Generating hard-burned subtitles** — `TtsToCaptions` reads these sidecars automatically and aligns cues to real word boundaries (no char-proportional estimation needed).
- **Cutting B-roll to narration beats** — word start/end give precise cut points.
- **Animating word-by-word reveals (karaoke captions)** — `words[]` gives per-character timing.

Group captions by **semantic phrases**, not fixed character counts. Cutting mid-phrase breaks comprehension. The caption_splitter already does punctuation-aware splitting; the word timestamps then ground each chunk to real audio time.

## Long-text handling

The only supported endpoint is HTTP unidirectional streaming (`POST /api/v3/tts/unidirectional`, X-Api-Key auth, resource `seed-tts-2.0`). For text longer than ~300 Chinese chars, split on `。` sentence boundaries (never mid-sentence) and make one sync request per chunk. Pre-pend a 100–200 ms silence to chunks 2+ via `silence_duration` on the prior chunk to keep prosody clean across the join. Keep `voice_id`, `model`, `speech_rate`, `pitch`, `sample_rate` identical across all chunks so caching works. `TtsToCaptions` automatically discovers per-chunk `<path>.words.json` sidecars when the manifest lists each chunk as a separate act.

The wrapper's `idempotency_key_fields = ["text", "voice_id", "resource_id", "model", "speech_rate", "sample_rate"]` means **identical inputs reuse the cached audio** — bump `speech_rate` by 1 or change `output_path` to force a re-render during voice direction iteration.

## Recipes

### 1. Default Chinese narration (animated explainer)
```python
DoubaoTTS().execute({
    "text": "今天我们聊聊大语言模型背后的注意力机制。",
    "voice_id": "zh_female_vv_uranus_bigtts",
    "output_path": "projects/attn-explainer/assets/audio/narration_01.mp3",
})
```

### 2. Expressive documentary baritone with style direction
```python
DoubaoTTS().execute({
    "text": "二零二三年那个深秋的下午，谁也没有想到这会是一切改变的开始。",
    "voice_id": "zh_male_cixingjieshuonan_uranus_bigtts",
    "model": "seed-tts-2.0-expressive",
    "context_texts": [
        "用沉稳怀旧的纪录片旁白语气朗读",
        "结尾稍作停顿，下沉收束",
    ],
    "speech_rate": -10,
    "output_path": "projects/2023-doc/assets/audio/ep01_intro.mp3",
})
```

### 3. English talking-head with subtitle timing
```python
DoubaoTTS().execute({
    "text": "Here's the part nobody wants to admit about AI investing.",
    "voice_id": "en_female_dacey_uranus_bigtts",
    "output_path": "projects/ai-invest/assets/audio/hook.mp3",
    "enable_subtitle": True,
})
# then read projects/ai-invest/assets/audio/hook.mp3.json for sentences[].words[]
```

### 4. Suspense hook with emphasis
```python
DoubaoTTS().execute({
    "text": "他打开抽屉的那一刻，所有人都安静了。",
    "voice_id": "zh_male_xuanyijieshuo_uranus_bigtts",
    "model": "seed-tts-2.0-expressive",
    "context_texts": ["用悬疑解说的语气，重点词加重，结尾留白"],
    "silence_duration": 600,
    "output_path": "projects/mystery/assets/audio/cold_open.mp3",
})
```

### 5. Through the selector (preferred for production)
```python
from tools.audio.tts_selector import TTSSelector
TTSSelector().execute({
    "preferred_provider": "doubao",
    "text": "如果 AI 真的会改变未来，普通人到底该怎么参与？",
    "voice_id": "zh_female_vv_uranus_bigtts",
    "output_path": "projects/ai-essay/assets/audio/q01.mp3",
    "speech_rate": 0,
    "enable_subtitle": True,
})
```

## Anti-patterns

| Don't | Why |
|---|---|
| Use `seed-tts-2.0-standard` with `context_texts` | Silently ignored — burning tokens for nothing. Switch to `expressive`. |
| Pass `additions.explicit_language="zh-cn"` | Some key types reject it with `unsupported additions`. The wrapper already omits it. |
| Feed Markdown / emoji / unstripped HTML | Read literally. Strip in your text prep, not via a model knob. |
| Estimate subtitle timing from character count | Doubao's pacing varies with punctuation and `speech_rate`. Always read the `.json` sidecar. |
| Bump `speech_rate` to 50+ just to match a prior render's duration | Sounds rushed and unnatural. Re-cut the script instead. |
| Mix long English passages into a Chinese voice mid-clip | Model switches mid-render. Split into separate requests, concat in compose. |
| Use a legacy voice ID like `BV700_streaming` with `seed-tts-2.0` | Resource mismatch → `speaker permission denied`. seed-tts-2.0 voices end in `_uranus_bigtts`. |
| Re-render the full narration to tweak one word | Render the corrected sentence as its own short clip; splice in compose at the timestamp from the `.json` sidecar. |
| Print the API key into metadata / logs / project artifacts | Hard security rule. The wrapper already redacts; don't undo it. |

## Quick reference: tool signature
```python
DoubaoTTS().execute({
    "text": str,                # required, the script
    "voice_id": str,            # required practically (or set DOUBAO_SPEECH_VOICE_TYPE env)
    "output_path": str,         # required, absolute project asset path
    "model": "seed-tts-2.0-standard" | "seed-tts-2.0-expressive",
    "context_texts": list[str], # expressive model only
    "speech_rate": int,         # -50..100, 0 default
    "sample_rate": int,         # 24000 default
    "pitch": int,               # -12..12, 0 default
    "silence_duration": int,    # 0..30000 ms, 0 default
    "enable_subtitle": bool,    # True default (writes <path>.words.json)
})
# returns audio at output_path, words sidecar at <output_path>.words.json
```

Loaded by `tools/audio/doubao_tts.py` (and routed via `tools/audio/tts_selector.py`).
