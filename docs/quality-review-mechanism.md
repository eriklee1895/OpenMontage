# OpenMontage 视频质检（Review / QA）机制技术笔记

> 调研范围：视频**渲染（compose 阶段）前后**的质量门禁与自审机制，以及贯穿全流程的评审元技能。
> 结论先行：OpenMontage **有**质检环节，且是**强制**的；但它不是一个独立的“质检 Agent 角色”，而是**同一个执行 Agent 按协议自审 + 工具内确定性门禁**的双层体系。

---

## 0. TL;DR

- 质检分**两层**，缺一不可：
  1. **指令驱动的自审层**（Agent 读 `skills/meta/reviewer.md` 对自己的产出打分）——负责**主观 / 创意 / 语义**判断。
  2. **工具内确定性门禁层**（`tools/video/video_compose.py` 里的 Python 代码）——负责**客观 / 可机检**的硬约束，直接**阻断**不合格的渲染。
- compose 阶段会产出两个工件：`render_report`（渲染报告）**和** `final_review`（自审报告，schema 强制）。没有 `final_review`，reviewer 会判定为 **CRITICAL**。
- 渲染**前**有门禁 `_pre_compose_validation()`：交付承诺违规 / 幻灯片风险“fail” / 缺 `renderer_family` → **直接 BLOCK，拒绝渲染**。
- 渲染**后**有自审 `_run_final_review()`：7 项检查（探测、抽帧、音频、承诺保真、字幕、转录比对、状态判定）→ 产出 `final_review`，`status=fail` 时工具返回 `success=False`，成片被拒绝。
- compose-director 技能的 **Step 6** 是给 Agent 的“逐帧+转录+呈现用户”强制清单（6a–6f，明令“不得跳过任何一步”）。
- 是否需要**人工审批**：compose “Rarely”（用户可要求预览），`publish` “Always”。

---

## 1. 设计哲学与一个重要澄清

`AGENT_GUIDE.md` 声称：

> **Python = tools + persistence.** No orchestration logic, creative decisions, review logic, or checkpoint policy in Python code.

字面上像是“Python 里没有 review 逻辑”。但**实际代码并非纯粹如此**，而是一种**刻意的混合**：

| 判断类型 | 承载位置 | 例子 |
|---|---|---|
| **可机检的客观约束** | Python 工具代码（`video_compose.py`） | 容器是否有效、有无音频流、时长漂移、幻灯片风险分、交付承诺 motion 比例、runtime 是否被静默替换、atelier 是否复用了库存组件 |
| **主观 / 创意 / 语义判断** | 指令技能（`skills/meta/reviewer.md`、`compose-director.md`） | 画面是否好看、hook 是否有张力、字幕可读性、“这条片子能不能是任何别家产品的片子”（distinctness） |

**要点**：工具里的确定性门禁不是为了替 Agent 做创意决策，而是为了**防止“doctrine bypass”**——防止 Agent（无论出于疏忽还是偷懒）跳过关键校验、静默降级、或悄悄把 hero 片子退化成幻灯片。它是“护栏”，不是“导演”。理解这一点，才能看懂为什么同一件事（比如交付承诺）在 skill 层和 code 层**各校验一次**。

---

## 2. 机制全貌

```mermaid
flowchart TD
    subgraph EDIT[edit 阶段产出]
        ED[edit_decisions<br/>含 render_runtime / renderer_family / delivery_promise]
    end

    ED --> PRE{{"_pre_compose_validation()<br/>渲染前门禁（代码）"}}
    PRE -- "承诺违规 / 幻灯片 fail / 缺 renderer_family" --> BLOCK[["BLOCK<br/>ToolResult(success=False)<br/>拒绝渲染"]]
    PRE -- pass --> ROUTE[按 render_runtime 路由<br/>remotion / hyperframes / ffmpeg / atelier]

    ROUTE --> RENDER[渲染出 MP4]
    RENDER --> FR{{"_run_final_review()<br/>渲染后自审（代码）"}}

    FR --> C1[1. ffprobe 技术探测]
    FR --> C2[2. 抽 4 帧视觉抽检]
    FR --> C3[3. volumedetect 音频抽检]
    FR --> C4[4. 交付承诺保真 + runtime 换轨检测]
    FR --> C5[5. 字幕检查]
    FR --> C6[6. 转录 vs 脚本比对]
    C1 & C2 & C3 & C4 & C5 & C6 --> STATUS{status?}

    STATUS -- fail --> REJECT[["success=False<br/>成片被拒 / re_render / re_author"]]
    STATUS -- "pass / revise" --> FRART[产出 final_review 工件]

    FRART --> STEP6[compose-director Step 6<br/>Agent 逐帧+转录+呈现用户（技能）]
    STEP6 --> REV[skills/meta/reviewer.md<br/>Final Self-Review 复核（技能）]
    REV --> CKPT[checkpoint + 可选人工审批]
    CKPT --> PUBLISH[publish 阶段<br/>要求 final_review.status=pass]
```

---

## 3. 渲染前门禁：`_pre_compose_validation()`

**位置**：`tools/video/video_compose.py:1172`，在 `_render()` 内于路由到任何 runtime **之前**被调用（`video_compose.py:1332`）。返回一个失败的 `ToolResult` 即代表**阻断渲染**，返回 `None` 才放行。

三项检查：

| # | 检查 | 触发条件 | 处置 |
|---|---|---|---|
| 1 | **交付承诺（delivery promise）** | `DeliveryPromise.validate_cuts()` 判定 `valid=False`（如 motion-led 承诺但 motion 比例低于阈值） | **BLOCK** |
| 2 | **幻灯片风险（slideshow risk）** | `score_slideshow_risk()` 的 `verdict == "fail"`（均分 ≥ 4.0） | **BLOCK** |
| 2' | 幻灯片风险 `verdict == "revise"`（均分 ≥ 3.0） | 仅 **WARN**（记录日志，不阻断） |
| 3 | **缺 `renderer_family`** | `edit_decisions` 里没有 `renderer_family` | **BLOCK**（该字段必须在 proposal 阶段锁定） |
| - | 无 `delivery_promise` 字段 | — | 仅 WARN（跳过承诺校验） |

> **设计意图**：把“会毁掉成片”的三类问题挡在昂贵的渲染**之前**，不浪费渲染时间与 token。

### 3.1 交付承诺分类器 `lib/delivery_promise.py`

- `PromiseType` 枚举：`motion_led / source_led / data_explainer / teacher_explainer / screen_demo / avatar_presenter / hybrid / localization`。
- 每种承诺有 `PROMISE_RULES`：是否允许静态兜底（`still_fallback_allowed`）、是否要求视频生成、最低 motion 比例（`min_motion_ratio`）。例如 `motion_led` 要求 **≥ 0.7** 的真实 motion 且**不允许**静态兜底。
- `validate_cuts()` 的关键判定：把每个 cut 归类为 **真实 motion**（`video/animation/avatar` 或 mp4/mov 等扩展名）、**幻灯片语法**（`text_card / stat_card / chart / kpi_grid / callout` 等 Remotion 组件）、**静态**。
- **核心细节**：`motion_ratio = 真实 motion / 总数`，**动画幻灯片不计入 motion**。这是防止“用带转场的文字卡冒充 motion”的关键。

### 3.2 幻灯片风险打分器 `lib/slideshow_risk.py`

6 个维度，各 0–5 分（越低越好），取均分定档：

- `repetition`（重复布局）、`decorative_visuals`（装饰而非表意）、`weak_motion`（有运动但无叙事目的）、`weak_shot_intent`（无取景/揭示理由）、`typography_overreliance`（过度依赖文字）、`unsupported_cinematic_claims`（自称电影感却无结构）。
- 判档：`< 2.0 strong` / `< 3.0 acceptable` / `< 4.0 revise` / `≥ 4.0 fail`。

---

## 4. 渲染后自审：`_run_final_review()`

**位置**：`tools/video/video_compose.py:1932`。这是“治理契约”的核心——**渲染 runtime 必须在标记阶段完成前，探测真实产出文件**。产出物符合 `schemas/artifacts/final_review.schema.json`。在多条渲染路径末尾都会被调用（`video_compose.py:833` atelier、`1439`、`1562`、`1622`）。

7 项检查：

### 4.1 技术探测（`technical_probe`，ffprobe）
- 校验容器有效、分辨率、fps、**是否存在音频流**、码率、文件大小。
- **时长漂移**：与 `target_duration` 比，**> 25%** 记为 issue（注意：manifest 的 `success_criteria` 写的是 ±5% 目标，但工具**硬报警阈值是 25%**——5% 是期望，25% 是红线）。
- 时长 < 1s → “suspiciously short”；分辨率 < 320×240 → 过低；**无音频流** → issue。

### 4.2 视觉抽检（`visual_spotcheck`）
- 在 **10% / 35% / 65% / 90%** 四个时间点用 ffmpeg 各抽 1 帧 PNG。
- **黑帧启发式**：PNG < 2000 字节 → 判为黑帧（可能缺资源/渲染段失败）。
- 抽帧 < 4 张 → issue。schema 要求 `frames_sampled >= 4`。

### 4.3 音频抽检（`audio_spotcheck`，ffmpeg volumedetect）
- 解析 `mean_volume` / `max_volume`：
  - `mean < -60 dB` → “effectively silent”（**关键词命中 → 触发 revise**）。
  - `mean > -40 dB` → 认为有旁白；`mean > -50 dB` → 认为有音乐（保守推断）。
  - `max > -0.5 dB` → 疑似削波（clipping）。

### 4.4 交付承诺保真 + runtime 换轨检测（`promise_preservation`）
- 复算 `motion_ratio_actual`；`motion_led` 承诺但 motion < 50% → `silent_downgrade_detected = true`（**关键词 → revise**）。
- **runtime 换轨检测**（三级来源，优先级递减）：
  1. `proposal_packet.production_plan.render_runtime`（权威）
  2. `edit_decisions.metadata.proposal_render_runtime`（edit 阶段显式拷贝以启用检测）
  3. 都没有 → `runtime_swap_check = "skipped"`，**改由 reviewer 技能做跨工件比对**。
- 若锁定 runtime ≠ 实际 runtime → `runtime_swap_detected = true` 且记为契约违规。
- **实践要点**：compose-director 强调调用 `video_compose.execute()` 时**必须传 `proposal_packet`**，否则换轨检测被跳过，只能退回到 reviewer 的跨工件比对。

### 4.5 字幕检查（`subtitle_check`）
- 从 `edit_decisions.subtitles.enabled` 判断是否**应有**字幕。
- 探测是否有字幕流；若是烧录（burn-in）字幕检测不到流，则回退检查 `source` 文件是否存在，存在则视为已烧录、`coverage_ratio=1.0`。

### 4.6 转录 vs 脚本比对（`transcript_comparison`）
- 专抓**内容级 TTS 失败**——经典陷阱如“Chirp 把 `...` 读成单词 dot / tts punctuation leak（把标点念出来）”，这类问题**音量检查抓不到**。
- **仅当**调用方同时传入 `narration_transcript_path` 和 `script_text` 才运行；跳过时会在 issues 里留痕，让“沉默”可见。

### 4.7 状态判定与处置
关键词命中即升级为 critical：

```
critical 关键词 = ["silent downgrade", "delivery promise violation",
                   "effectively silent", "ffprobe failed",
                   "suspiciously short", "tts punctuation leak"]
```

| 条件 | `status` | `recommended_action` |
|---|---|---|
| 命中 critical 关键词 | `revise` | `re_render` |
| 有一般 issue（非 critical） | `pass` | `present_to_user` |
| 无 issue | `pass` | `present_to_user` |
| **容器无效**（`valid_container=False`） | `fail` | `re_render` |

`status="fail"` 时，`_render_via_atelier` 等路径会返回 `ToolResult(success=False)`，**成片被拒**。

---

## 5. Atelier（手工定制模式）额外门禁

hero / 品牌 / 定制片走 `composition_mode="atelier"`，除通用 `_run_final_review` 外，追加 `_run_atelier_checks()`（`video_compose.py:965`）：

- **库存复用检测**（`stock_reuse_detected`）：用正则扫描项目源码，若 `import ... from "../../src/components/..."` 之类**复用了库存创意组件** → 记 `offending_imports`，**升级 `status="fail"`、`recommended_action="re_author"`，渲染被拒**。理由：库存注册表是“机制字典（mechanics codex）”，不是“零件箱（parts bin）”。
- **艺术方向声明**（`art_direction_declared`）：缺 `bespoke.art_direction` → 仅 **WARNING**（进 issues，不 fail），强制把 `bespoke-composition.md` 第 1 步“为每条片子承诺一套全新艺术方向”落到纸面。
- reviewer 技能在 atelier 下还要求人工回答**distinctness 三问**（“这片能不能是任何别家产品的片子？”“有没有复用我以前做过的观感？”“hero 组件是不是变成了脚手架？”）——这是工具无法自动化的**taste call**，reviewer 不作答本身即 CRITICAL。

---

## 6. compose-director 技能 Step 6：Agent 的强制自审清单

**位置**：`skills/pipelines/explainer/compose-director.md` Step 6，明确标注 “Mandatory — ALL steps required”，并点名**最常见的 Agent 失误是做了 6a/6c 却跳过 6b（音频转录），从而漏掉“完全没有音频”这类灾难性问题**。

| 步骤 | 动作 | 硬性 gate |
|---|---|---|
| 6a | `ffprobe` 探测成片 | **无音频流 → STOP，立即修复**，不得呈现给用户 |
| 6b | `frame_sampler` 在每个 cut 中点抽帧 | — |
| 6c | `transcriber`（WhisperX）转录**成片**音频 | 0 词 → 静音/缺失，STOP；< 脚本 80% → 被截断，排查 |
| 6d | 逐帧视觉检查 | 背景色、图片、字幕、overlay、开场、CTA 文案（防 AI 生图文字幻觉） |
| 6e | 音频检查 | 旁白是否完整、有无掐尾、配乐是否可闻 |
| 6f | 汇总**呈现给用户** | **只有用户确认或零问题，成片才算 final** |

> Step 5c 还有**渲染前**的 `composition_validator` 校验（音频超时长、缺文件、音乐短于视频等），“Do not skip this step”。

---

## 7. 通用评审元技能：`skills/meta/reviewer.md`

每个阶段（含 compose）完成后、checkpoint 之前，都要过这道“质量闸门”。

### 7.1 CHAI 三原则（来自 CMU/Harvard 研究 arXiv 2604.21718v2）
- **Accurate**：每条 finding 必须指向具体工件字段/行号/可见帧，禁止臆造批评。
- **Complete**：抓到一个错要顺藤摸瓜找同类错，宁可判“需再过一轮”。
- **Constructive**：每条 critical **必须**给出 `proposed_fix`；给不出修法就降级为 `investigation`。

### 7.2 严重度分级与两轮上限
- 分级：`critical`（必修，需带修法）/ `suggestion`（应修，带 `proposed_change`）/ `nitpick`（可修）/ `investigation`（真问题但定位不了，向后传，不阻断）。
- **注意**：`review.schema.json` 只允许 `critical / suggestion / nitpick` 三值——`investigation` 是**技能层概念，不入 schema**。
- 决策：0 critical → **Pass**；≥1 critical → **Revise 并复审（最多 2 轮）**；2 轮后仍有 → **Pass with warnings**（绝不无限阻塞）。

### 7.3 触发时机一览（专项子协议）

| 子协议 | 触发阶段 | 作用 |
|---|---|---|
| Schema 校验 | 每个阶段 | 不过即 CRITICAL，立即修 |
| Reference Alignment | 每个阶段（存在 VideoAnalysisBrief 时） | 防止编造参考、碳复制 |
| Slideshow Risk | scene_plan、edit | 复算风险分，fail→CRITICAL |
| Decision Log | proposal 之后每阶段 | 审计每个重大选择（≥2 备选、真实理由、置信度不全为 1.0） |
| Creative Differentiation | scene_plan、edit | 防“每条片都长一样” |
| Delivery Promise | edit、compose | `validate_cuts()`，motion 比例 |
| Source Understanding | research、proposal（有用户素材时） | 强制真实探测用户素材，防幻觉 |
| **Final Self-Review** | **compose、publish** | 强制存在 `final_review` 且 `status=pass` |
| Composition Authoring Mode（atelier 教条） | proposal、scene_plan/edit、compose、publish | templated↔atelier 决策、库存复用、distinctness |

**Final Self-Review 的硬判定**（compose 阶段）：
- 有 `render_report` 但无 `final_review` → **CRITICAL**。
- `status=revise` 却仍呈现给用户 → **CRITICAL**；`status=fail` 却继续流水线 → **CRITICAL**。
- 5 项必检（technical_probe / visual_spotcheck≥4 帧 / audio_spotcheck / promise_preservation / subtitle_check）数据缺失 → SUGGESTION。
- `silent_downgrade_detected=true` → **CRITICAL**。

**publish 阶段**：`final_review.status != pass` → **CRITICAL，禁止发布**。

---

## 8. Checkpoint 与人工审批：`skills/meta/checkpoint-protocol.md`

- 每个 stage 由 manifest 的 `checkpoint_required` / `human_approval_default` 控制是否落存档、是否需人工批。
- 人工审批默认策略：

| 阶段 | 人工审批 |
|---|---|
| idea | **Always**（创意方向决定一切下游） |
| script | **Always**（文案是地基） |
| scene_plan | Usually |
| assets | Rarely（自动质检足够） |
| edit | Rarely（技术装配） |
| **compose** | **Rarely**（但用户可要求预览） |
| **publish** | **Always**（对外发布前必须人工确认） |

- 呈现审批时要求“透明”：不仅给工件，还要给 **review findings、成本快照、隐患**。
- Checkpoint 也支持 `in_progress` 断点续跑（compose/assets 长循环中途失败可从失败点恢复）。

---

## 9. 工件契约（Schemas as Contracts）

compose 阶段 `produces: [render_report, final_review]`，publish 阶段 `required_artifacts_in: [render_report, final_review]`——**契约上强制**了“没有自审就不能发布”。

| Schema | 作用 |
|---|---|
| `schemas/artifacts/final_review.schema.json` | 自审报告；`required: [version, output_path, status, checks]`，`checks` 又 `required` 五项；`additionalProperties:false` |
| `schemas/artifacts/render_report.schema.json` | 渲染技术报告（编码、时长、码率等） |
| `schemas/artifacts/review.schema.json` | 阶段评审 findings（severity/disposition） |
| `schemas/artifacts/decision_log.schema.json` | 决策审计轨迹（provider/style/runtime 选择） |

---

## 10. 关键源码索引

| 关注点 | 位置 |
|---|---|
| 渲染前门禁 | `tools/video/video_compose.py:1172`（定义），`:1332`（调用） |
| 渲染后自审 | `tools/video/video_compose.py:1932`（定义），`:833/1439/1562/1622`（调用） |
| runtime 换轨检测 | `tools/video/video_compose.py:2150–2205` |
| atelier 教条检查 | `tools/video/video_compose.py:965`（`_run_atelier_checks`），`:842–849`（升级为 fail） |
| 交付承诺分类器 | `lib/delivery_promise.py`（`validate_cuts`、`PROMISE_RULES`、motion 归类） |
| 幻灯片风险 | `lib/slideshow_risk.py`（6 维、判档阈值） |
| Provider 打分 | `lib/scoring.py`（加权多维选择，非“第一个可用”） |
| 变体/节奏/素材复核 | `lib/variation_checker.py`、`lib/verify_scene_pacing.py`、`lib/source_media_review.py` |
| 评审元技能 | `skills/meta/reviewer.md` |
| compose 自审清单 | `skills/pipelines/explainer/compose-director.md` Step 5c / Step 6 |
| checkpoint 协议 | `skills/meta/checkpoint-protocol.md` |
| 阶段 gate 声明 | `pipeline_defs/animated-explainer.yaml`（`review_focus` / `success_criteria` / `produces`） |

---

## 11. 边界与局限（务实提醒）

工具内的确定性检查是**启发式**的，不是万能真值，评审 Agent 的人工复核仍然必要：

- **音频存在性**靠 `volumedetect` 均值阈值推断“有无旁白/音乐”，只能粗判，无法区分内容对错（内容对错交给 6c 转录比对，且该比对**需调用方主动传参**才运行）。
- **黑帧检测**靠 PNG 文件大小（< 2000 字节）启发式，暗场景/纯色设计可能误报或漏报。
- **时长漂移**工具红线是 25%，与 manifest 期望的 ±5% 不是一回事——±5% 达标要靠 Agent 自己盯。
- **runtime 换轨检测**依赖 `proposal_packet` 或 `metadata.proposal_render_runtime` 传入，否则被跳过。
- **distinctness / 画面美感 / hook 张力**等 taste call 工具无法自动化，只能靠 reviewer 技能强制“作答留痕”。
- 两轮修订上限后会 “Pass with warnings” 放行——**优先级是交付而非完美**，未解决项会显式记录。

---

## 12. 一句话总结

> OpenMontage 在视频渲染前后都有**强制**质检：渲染前用 `_pre_compose_validation()` 挡住会毁片的三类硬伤，渲染后用 `_run_final_review()` 做 7 项确定性探测并产出 schema 强制的 `final_review` 工件，再叠加 compose-director Step 6 的“逐帧+转录+呈现用户”清单，最后由 `reviewer.md` 元技能按 CHAI 原则复核、经 checkpoint 决定是否要人工审批。执行者是**同一个 Agent 按协议自审**，配合**工具内确定性护栏**，而非另设独立“质检 Agent”角色。
