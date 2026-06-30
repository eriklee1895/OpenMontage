---
name: seedream
description: Generate stills, posters, infographics, storyboards, and reference-conditioned images with ByteDance Seedream 5.0 via Volcengine Ark. The preferred image provider when the brief involves Chinese text rendering, Chinese cultural styles, sequential coherent image groups, or cost-sensitive 2K-4K work.
---

# Seedream 5.0 (ByteDance)

Seedream 5.0 (`doubao-seedream-5-0-260128`) is ByteDance's flagship image model, served through the Volcengine Ark API. Loaded by `tools/graphics/seedream_image.py` (`SeedreamImage`, provider `seedream`). It is the **OpenMontage default for image work that involves any of: Chinese text inside the picture, Chinese cultural visual languages, multi-frame storyboards generated in a single call, or 2K-4K stills on a budget**. Switch away only when you need (a) SOTA in-image English typography (use `openai_image` / gpt-image-2), (b) Western photoreal portraiture with very tight prompt adherence (use `flux_image`), or (c) free stock (use `pexels_image` / `pixabay_image`).

## When this skill is loaded

The OpenMontage tool runtime auto-loads this file when the agent calls `tools/graphics/seedream_image.py` (registered as `seedream_image`, provider `seedream`). Read it before constructing the `prompt` argument — Seedream rewards Chinese-language prompts and a specific structural formula that other image models do not.

## Quick decision guide

| Use Seedream when… | Use a different provider when… |
|---|---|
| Picture contains Chinese characters (titles, infographic labels, poster copy) | Picture contains long English typography → `openai_image` |
| Style is 水墨 / 国潮 / 江南水乡 / 工笔 / 写意 / 敦煌 / Y2K 国风 | Western photoreal portrait, fashion editorial → `flux_image` |
| You need a 4-12 panel coherent storyboard from ONE call | You need photoreal product shots with text-perfect packaging → `openai_image` |
| Budget matters — Seedream is materially cheaper than gpt-image-2 | You need royalty-free stock → `pexels_image` / `pixabay_image` |
| You want web search to enrich knowledge-heavy infographics | Fully abstract / creative dreamscapes with no factual basis → keep `web_search=False` or use `flux_image` |
| 2K-4K resolution requirement | Vector / SVG / matplotlib chart → use the diagram tools, not an image model |

## Prompt structure — the canonical Seedream 5.0 formula

Seedream 5.0 has a 30k+ Chinese vocabulary, 2000+ verb classifications, and a cultural-noun mapping library (e.g. `佛头青`, `霁红釉`, `瘦金体`). **Write Chinese prompts unless the user explicitly demands English.** The formula:

```
[风格锚点] + [主体 + 行为 + 环境] + [细节元素] + [色彩 + 光影 + 构图] + [分辨率/比例]
```

Equivalent expanded flow:

```
风格定调 → 主体聚焦 → 场景构建 → 细节封神
```

### Five rules that move quality the most

1. **Anchor a single dominant style at the opener.** `超写实风格，…` / `水墨写意风格，…` / `扁平等距插图风格，…`. Never mix conflicting styles (`赛博朋克 + 水墨 + 印象派` produces mush).
2. **Concrete cultural nouns beat abstract adjectives.** `白墙黑瓦的徽派建筑` > `古建筑`. `石桥横跨清澈河面，乌篷船缓缓划过` > `水乡`. `佛头青、霁红釉` > `传统颜色`.
3. **Wrap on-image text in Chinese quotes ""** so the model knows what is copy vs. scene description. `标题为"AI改变内容创作的5种方式"`.
4. **Negate with natural language**, not weights: `不要人物`, `不要文字`, `无模糊`, `无杂乱背景`.
5. **Either declare a size flag (`size="4K"`) OR mention the format in-prompt** (`适合微信公众号封面`, `适合16:9横版`, `竖版9:16`). Doing both is fine and redundant in a good way.

### In-image text — Seedream's killer feature

Use the template:

```
生成一张[用途]，标题为"[文字内容]"，使用[字效风格]，[画面背景描述]
```

Sixteen recognized text-effect families: `金属质感`, `3D立体`, `霓虹发光`, `水墨书法`, `卡通圆润`, `科技未来感`, `玻璃透明`, `火焰燃烧`, `冰霜冷调`, `液体流动`, `浮雕立体`, `裂纹粗糙`, `渐变柔和`, `泡泡饱满`, `镜像倒影`, `毛玻璃模糊`. Keep the title 2-8 characters; over 15 characters risks deformation. Mixed Chinese+English is OK but `AI时代` renders far more reliably than `Artificial Intelligence时代`. Do NOT count on pixel-perfect placement — for layout-critical headlines, render the background here and overlay text in Remotion.

## Parameter cheat sheet

The tool is invoked as:

```python
SeedreamImage().execute({
    "prompt": "...",                  # required, Chinese strongly preferred
    "size": "2K",                     # "2K" (default) | "3K" | "4K" | "WxH" e.g. "2048x2048"
    "sequential": False,              # True → storyboard / linked frames in ONE call
    "max_images": 4,                  # 1-15, only meaningful when sequential=True
    "reference_image": "path or URL", # local file → base64; up to 14 refs; accepts list too
    "web_search": True,               # default ON — turn OFF for purely creative prompts
    "watermark": False,               # default OFF
    "output_format": "png",           # "png" | "jpeg" | "jpg"
    "output_path": "projects/<p>/assets/images/hero.png",
    "model": "doubao-seedream-5-0-260128",  # override only if you must
})
```

| Param | Guidance |
|---|---|
| `size` | `2K` is the native output and fastest. `4K` is AI-upscaled with more detail but slower. Custom `WxH` must total in `[3,686,400, 16,777,216]` pixels (i.e. between 2560×1440 and 4096×4096) with aspect ratio ≤ 16:1. Don't ask for `1024×1024` — the API will 400. |
| `sequential` + `max_images` | One API call returns N linked frames. Use 4-8 for storyboards, 6-12 for comics. The model maintains character/style consistency across the set far better than calling `generate` N times. |
| `reference_image` | Local paths auto-encode to base64 data URLs; URLs pass through. JPEG/PNG/WEBP/BMP/TIFF/GIF/HEIC/HEIF, ≤30 MB each, max 14. For style transfer say `参考图片的风格`; for character placement say `将图1的角色放入图2的背景中`. |
| `web_search` | Leave ON for infographics, science diagrams, brand-aware posters, anything that benefits from fresh knowledge. Turn OFF for abstract art, ink wash, dreamscapes — search can pollute pure-aesthetic prompts. |
| `watermark` | Off by default. Only enable if the user wants the Seedream watermark for attribution. |
| `output_format` | `png` for posters/text-heavy/transparency-adjacent, `jpeg` for photoreal scenes where file size matters. |

### Gotchas

- **Prompt length cap.** ~300 Chinese characters or ~600 English words. Longer prompts may be silently truncated — keep the style anchor and on-image text in the first third.
- **No seed control.** Seedream does not expose deterministic seeds in this tool. Re-rolls produce variation; lock composition by tightening the prompt, not by seeding.
- **Custom `WxH` validation is client-side.** A `512x512` size will be rejected before the API call.
- **Sequential mode is not a batch loop.** It is ONE call producing N coherent frames. For unrelated batch work, loop with separate `execute` calls (or use the underlying script's `generate-batch`).
- **4K ≠ native.** It's AI-enhanced from a 2K base. If you need maximum prompt fidelity, render `2K` and upscale downstream.

## Recipes

### 1. Chinese-text poster / WeChat cover

```python
SeedreamImage().execute({
    "prompt": (
        "生成一张微信公众号封面图，标题为\"AI 时代的内容创作\"，"
        "使用金属质感3D字体，银色拉丝高光效果，"
        "深蓝色科技感背景，数据流光线条与微粒光点，"
        "构图居中，留白克制，适合16:9横版"
    ),
    "size": "2K",
    "output_path": "projects/<proj>/assets/images/wechat_cover_01.png",
})
```

### 2. Chinese cultural illustration (ink wash / 江南水乡)

```python
SeedreamImage().execute({
    "prompt": (
        "水墨写意风格，江南水乡诗意画卷，"
        "白墙黑瓦徽派建筑，石桥横跨清澈河面，乌篷船缓缓划过，"
        "岸边桃花盛开，晨雾缭绕，水面倒映天空，"
        "墨色层次丰富，宣纸质感，留白克制，4K高清，16:9横版"
    ),
    "size": "4K",
    "web_search": False,
})
```

### 3. Sequential storyboard (single call, 4 linked frames)

```python
SeedreamImage().execute({
    "prompt": (
        "生成一组共4张连贯分镜，故事书模式，角色形象保持一致："
        "场景1（特写）宇航员在飞船舱内检查仪表；"
        "场景2（中景）警报响起，陨石群朝飞船袭来；"
        "场景3（远景）飞船紧急机动躲避，火光四溅；"
        "场景4（特写）宇航员擦汗，舷窗外是星空。"
        "电影感冷色调，胶片颗粒，戏剧光影"
    ),
    "size": "2K",
    "sequential": True,
    "max_images": 4,
    "output_path": "projects/<proj>/assets/images/storyboard_01.png",
})
```

### 4. Knowledge-heavy infographic (web search ON)

```python
SeedreamImage().execute({
    "prompt": (
        "生成一张高质量信息图，解释啤酒酿造过程，"
        "5个步骤（糖化→煮沸→发酵→陈酿→装瓶），"
        "每步配简洁中文说明和插画，箭头连接，"
        "温暖棕色调，信息图风格，白底，2K"
    ),
    "size": "2K",
    "web_search": True,
})
```

### 5. Reference-conditioned generation (style follow)

```python
SeedreamImage().execute({
    "prompt": (
        "参考图片的风格和配色，生成秋天的城市公园场景，"
        "梧桐叶铺满步道，黄昏暖光，长椅上坐着一位读书的老人，"
        "构图舒展，景深柔和，3K"
    ),
    "reference_image": "projects/<proj>/refs/style_autumn.jpg",
    "size": "3K",
})
```

## Anti-patterns

| Don't | Why |
|---|---|
| `"a cat in a garden"` (vague English, no style anchor) | Seedream 5.0 underperforms on bare English. Switch to Chinese and add a style anchor. |
| Mix `赛博朋克 + 水墨 + 梵高印象派` in one prompt | Conflicting visual languages collapse to mush; pick one dominant. |
| Title text longer than ~15 characters | Deformation, dropped strokes, garbled glyphs. Keep titles 2-8 characters or overlay in post. |
| Request `1024x1024` custom size | Below the 3,686,400-pixel floor; client-side rejected. Use `2K` or a `WxH` that satisfies the bounds. |
| Loop `execute` calls to get a "consistent storyboard" | Use `sequential=True, max_images=N` instead — it's a single call with proper cross-frame coherence. |
| Leave `web_search=True` for pure aesthetic / fantasy art | Search results can pollute style; turn it OFF for abstract creative work. |
| Lean on Seedream for pixel-accurate poster layout | Text position drifts. Generate the background here, overlay headlines in Remotion. |
| Mix Chinese and complex English brand names in one title | `AI时代` renders cleanly; `Artificial Intelligence 时代` often distorts. Stick to one script per glyph cluster. |
| Use this tool for vector / SVG / matplotlib output | Wrong tool class — route to `diagram_gen` or a code-rendered chart instead. |
| Stack abstract adjectives (`唯美、梦幻、高级感`) | Yields generic AI slop. Replace with concrete nouns and verbs. |

## Auth + cost notes

- Requires `ARK_API_KEY` in the environment (Volcengine Ark). Get one at `https://console.volcengine.com/ark/region:ark+cn-beijing/apikey`.
- Endpoint: `ARK_BASE_URL` (default `https://ark.cn-beijing.volces.com/api/v3`).
- Per-image cost is materially below gpt-image-2 at comparable resolution — prefer Seedream first for any Chinese-text or 2K-4K work and only upgrade to gpt-image-2 when in-image English typography or Western photoreal portraiture is the explicit blocker.
