# OpenMontage 深度调研报告：起源、原理、执行流程与分镜能力评估

> 调研日期：2026-06-29
> 调研对象：[OpenMontage](https://github.com/calesthio/OpenMontage)（本地仓库 `/Users/eriklee/code/aigc/OpenMontage`）
> 调研方式：通读 `AGENT_GUIDE.md` / `PROJECT_CONTEXT.md` / `docs/ARCHITECTURE.md`，逐一核对 `pipeline_defs/`、`skills/`、`.agents/skills/`、`tools/`、`schemas/artifacts/` 与真实项目产物
> 当前分支：`main`，仓库 commit `49a1e56`，总提交 143 个

---

## 目录

1. [项目概要与起源](#1-项目概要与起源)
2. [核心设计哲学：Agent-First / Instruction-Driven](#2-核心设计哲学agent-first--instruction-driven)
3. [三层知识架构](#3-三层知识架构)
4. [工具系统与注册中心](#4-工具系统与注册中心)
5. [Pipeline 状态机与执行流程](#5-pipeline-状态机与执行流程)
6. [三种合成引擎（Remotion / HyperFrames / FFmpeg）](#6-三种合成引擎remotion--hyperframes--ffmpeg)
7. [治理机制：Checkpoint / Budget / Review / 审批门](#7-治理机制checkpoint--budget--review--审批门)
8. [分镜（Storyboard）能力诚实评估](#8-分镜storyboard能力诚实评估)
9. [与传统视频框架的对比](#9-与传统视频框架的对比)
10. [结论与建议](#10-结论与建议)

---

## 1. 项目概要与起源

### 1.1 基本信息

| 属性 | 值 |
|------|----|
| 定位 | 第一个开源的 **agentic video production system**（智能体驱动的视频生产系统） |
| 发起作者 | **calesthio** (`celesthioailabs@gmail.com`) |
| 首次公开 commit | **`a3e735c`，2026-03-29**，信息：*"Initial release — OpenMontage: the first open-source agentic video production system"* |
| 项目年龄 | 约 **3 个月**（截至 2026-06-29） |
| 总提交数 | 143 commits |
| Git Tag | **无**（没有打任何 v0.1 / v1.0 版本号，处于滚动开发） |
| 已合并 PR 编号 | 最高到 #197，有外部社区贡献者参与（vizionik25, 0xDevNinja, mlaniak, An-idd 等） |
| 语言构成 | Python（工具/持久化层）+ YAML/Markdown（指令层）+ TypeScript/React（Remotion 合成器）|
| 运行环境 | Python ≥ 3.10，FFmpeg（必需）；Node.js（Remotion）、Node ≥ 22（HyperFrames）、CUDA GPU（本地生成）为可选 |

### 1.2 提交活跃度（按月）

```mermaid
xychart-beta
    title "OpenMontage 月度 Commits（首版至今）"
    x-axis ["2026-03", "2026-04", "2026-05", "2026-06"]
    y-axis "Commits" 0 --> 80
    bar [29, 72, 2, 40]
```

| 月份 | 提交数 | 阶段解读 |
|------|--------|---------|
| 2026-03 | 29 | **发布日爆发**：首日集中提交初始版本、README、CODEOWNERS、Google Imagen/TTS、provider guide、Remotion 增强等 |
| 2026-04 | 72 | **主力扩张期**：HyperFrames、GSAP 技能、多种 pipeline、角色动画、视频 provider 扩张 |
| 2026-05 | 2 | **近乎停更**：疑似规划/重构期 |
| 2026-06 | 40 | **恢复活跃**：6/26 一批合并集中修复（Apple Silicon MPS #136、line-endings #188、runtime 默认值 #195/#196、孤儿 agent 清理 #197 等）|

### 1.3 现有 12 条 Pipeline

| Pipeline | 类别 | 稳定性 |
|----------|------|--------|
| animated-explainer | AI 生成（科普/解释类） | production |
| animation | 动态图形 / 动力学排版 | production |
| cinematic | 预告片 / 情绪片 / 电影感剪辑 | production |
| hybrid | 素材片 + AI 辅助画面 | production |
| avatar-spokesperson | 虚拟主播 / 数字人口播 | production |
| talking-head | 真人说话头镜头（素材主导） | beta |
| screen-demo | 屏幕录制 / 软件演示 | production |
| clip-factory | 长视频批量切短视频 | beta |
| podcast-repurpose | 播客拆条 | beta |
| character-animation | 本地 SVG 角色 rig 动画 | beta |
| localization-dub | 字幕/配音/翻译本地化 | beta |
| framework-smoke | 测试最小化 smoke 用例 | test |

---

## 2. 核心设计哲学：Agent-First / Instruction-Driven

OpenMontage 最大的反直觉之处是：**它不是一个"运行起来"的传统软件**。它没有 Python 写的主循环、没有服务器、不自己调用 LLM API。**运行它的"引擎"就是你 IDE 里的 AI 编码助手**（Claude Code / Cursor / Copilot）。

### 2.1 一句话原理

> **Python 只做"工具 + 持久化"，所有编排、创意决策、评审、阶段切换都由 LLM Agent 通过阅读 YAML 清单 + Markdown 技能指令来完成。**

作者称之为 **instruction-driven（指令驱动）** ——改系统行为是改 `.md` / `.yaml`，不是改 `.py`。

### 2.2 顶层控制流

```mermaid
flowchart TB
    User([用户给出主题/视频想法]) --> Onboard{是否首次/含糊?}
    Onboard -- 是 --> Onboarding[读 onboarding.md<br/>做能力发现]
    Onboard -- 否 --> Preflight
    Onboarding --> Preflight

    Preflight[Preflight 强制体检<br/>registry.provider_menu_summary] --> SelectPipeline[选定 pipeline<br/>读 pipeline_defs/&lt;name&gt;.yaml]
    SelectPipeline --> PresentRuntimes{双 runtime 都装了?}
    PresentRuntimes -- 是 --> ShowBoth[强制同时呈现<br/>Remotion vs HyperFrames<br/>等用户拍板]
    PresentRuntimes -- 否 --> UseOne[明确说明缺失项<br/>用可用的那一个]
    ShowBoth --> Approval1{用户批准方案?}
    UseOne --> Approval1
    Approval1 -- 改方案 --> SelectPipeline
    Approval1 -- 批准 --> StageLoop

    subgraph StageLoop[Pipeline 状态机循环]
        direction TB
        NextStage[checkpoint.get_next_stage] --> ReadDirector[读该阶段 &lt;stage&gt;-director.md]
        ReadDirector --> ReadL3[读该阶段要用到工具的 Layer-3 技能]
        ReadL3 --> CallTools[调用 Python 工具.execute]
        CallTools --> Validate{Artifact 通过<br/>JSON Schema 校验?}
        Validate -- 否 --> Fix[修正 artifact]
        Fix --> CallTools
        Validate -- 是 --> SelfReview[按 reviewer.md 自查<br/>最多 2 轮]
        SelfReview --> HumanGate{该阶段需要<br/>人工审批?}
        HumanGate -- 是 --> WaitHuman[等待用户批准/打回]
        WaitHuman -- 打回 --> ReadDirector
        WaitHuman -- 批准 --> WriteCP[写 checkpoint_&lt;stage&gt;.json]
        HumanGate -- 否 --> WriteCP
        WriteCP --> MoreStages{还有下一阶段?}
        MoreStages -- 是 --> NextStage
        MoreStages -- 否 --> Done
    end

    Done([产出 projects/&lt;name&gt;/renders/final.mp4])
```

### 2.3 谁在"跑"这个系统

```mermaid
sequenceDiagram
    actor U as 用户
    participant A as LLM Agent<br/>(Claude Code / Cursor / Copilot)
    participant FS as 文件系统<br/>(YAML/MD/JSON)
    participant PY as Python 工具<br/>(BaseTool.execute)
    participant API as 云端 AI 服务<br/>(TTS/Image/Video/Music)
    participant LOCAL as 本地二进制<br/>(ffmpeg/node/GPU)

    U->>A: "做一个 60 秒关于黑洞的科普视频"
    A->>FS: 读 AGENT_GUIDE.md + pipeline yaml
    A->>PY: registry.provider_menu_summary()
    PY-->>A: 能力清单（哪些 API key 配了、哪些 runtime 可用）
    A->>U: 呈现方案、成本、runtime 选项
    U->>A: 批准方案

    loop 每个 stage (research→...→compose)
        A->>FS: 读 <stage>-director.md + Layer 3 skills
        A->>PY: CostTracker.estimate() 先估价
        A->>U: 若单次 >$0.50 询问是否继续
        A->>PY: 各工具.execute(params)
        PY->>API: 调用 TTS/Image/Video/Music API
        PY->>LOCAL: 调 ffmpeg/node 做合成
        API-->>PY: 素材文件
        LOCAL-->>PY: 媒体结果
        PY-->>A: ToolResult(success, data, cost_usd, artifacts)
        A->>FS: 写 artifact JSON + checkpoint
        Note over A: 自查 reviewer.md
        alt human_approval_default: true
            A->>U: 呈现产物概要
            U->>A: 批准/打回
        end
    end

    A->>U: 交付 final.mp4 + 渲染报告
```

值得特别强调的一点（也是架构上最关键的决定）：

> **OpenMontage 自己不持有任何 LLM API Key。** 你 IDE 里的 agent 本身就是 LLM，所有"智能"都发生在 agent 读文件、思考、决策的过程中；只有图像/视频/TTS/音乐这种**领域生成**才通过 Python 工具去调专门的服务商 API。这让它天然地 model-agnostic，能在任意能读文件+执行 Python 的 AI 编码助手里跑。

---

## 3. 三层知识架构

OpenMontage 把"智能"拆成三层，每层只回答一个问题。这是它和其他"写死 prompt 的 agent 框架"最本质的区别。

```mermaid
flowchart TD
    subgraph L3["Layer 3 ·.agents/skills/ ·通用技术知识"]
        direction LR
        L3a[FFmpeg 参数大全]
        L3b[ElevenLabs / 豆包 TTS<br/>prompt 技巧]
        L3c[FLUX / Seedream<br/>图像提示词]
        L3d[Kling / Seedance / Runway<br/>视频生成运镜语法]
        L3e[Remotion / HyperFrames / GSAP<br/>动效实现]
        L3f[Three.js / Manim / D3<br/>可视化]
    end

    subgraph L2["Layer 2 · skills/ · OpenMontage 项目约定"]
        direction LR
        L2a[pipelines/&lt;name&gt;/&lt;stage&gt;-director.md<br/>每个阶段怎么做]
        L2b[core/hyperframes.md<br/>何时选 HF vs Remotion]
        L2c[creative/*.md<br/>电影感/B-roll/叙事]
        L2d[meta/reviewer.md<br/>自查清单]
        L2e[meta/checkpoint-protocol.md<br/>何时停下等审批]
    end

    subgraph L1["Layer 1 · tools/ + pipeline_defs/ ·可执行能力"]
        direction LR
        L1a[tools/base_tool.py<br/>ToolContract]
        L1b[tools/tool_registry.py<br/>自动发现]
        L1c[57+ 个具体工具<br/>TTS/Image/Video/Compose...]
        L1d[pipeline_defs/*.yaml<br/>12 条流水线]
        L1e[schemas/**/*.schema.json<br/>Artifact 校验]
    end

    L1 -- "stage skill references" --> L2
    L2 -- "agent_skills[] 字段桥接" --> L3

    Agent((LLM Agent)) -.读.-> L1
    Agent -.读.-> L2
    Agent -.读.-> L3
    Agent -.调用.-> L1
```

| 层 | 位置 | 回答的问题 | 修改频率 |
|----|------|-----------|---------|
| L1 可执行层 | `tools/` + `pipeline_defs/` + `schemas/` | **有什么？** 能力、价格、依赖、阶段顺序、输入输出契约 | 加工具/加 pipeline 时改 |
| L2 项目约定层 | `skills/` | **在 OpenMontage 里怎么用？** 质量标准、review 清单、artifact 映射、审批门 | 调优工作流时改 |
| L3 通用技术层 | `.agents/skills/` | **这项技术本身怎么用好？** prompt 工程、参数调优、坑点 | 跟随上游技术更新 |

**强制规则**：每个要调用生成类工具的 agent **必须**先读它 `agent_skills[]` 里列出的 Layer 3 skill。作者在 AGENT_GUIDE.md 里直接说："读了 skill 再写 prompt 和直接写 prompt 的差距，就是'能用'和'电影感'的差距。"

---

## 4. 工具系统与注册中心

### 4.1 BaseTool 契约

所有 57+ 工具都继承 [`tools/base_tool.py`](tools/base_tool.py) 的 `BaseTool`（抽象基类），统一声明：

```python
class BaseTool(ABC):
    name: str           # 工具名
    version: str
    tier: str           # CORE / VOICE / ENHANCE / GENERATE / SOURCE / ANALYZE / PUBLISH
    capability: str     # tts / image_generation / video_generation / video_post ...
    provider: str       # elevenlabs / ffmpeg / flux / selector ...
    runtime: str        # LOCAL / LOCAL_GPU / API / HYBRID
    stability: str      # EXPERIMENTAL / BETA / PRODUCTION
    dependencies: list  # cmd:ffmpeg / env:ELEVENLABS_API_KEY / python:torch
    input_schema: dict  # JSON Schema
    output_schema: dict
    fallback_tools: list
    agent_skills: list  # 指向 Layer 3
    resource_profile: dict  # CPU/RAM/VRAM/磁盘/网络

    @abstractmethod
    def execute(self, inputs: dict) -> ToolResult: ...
```

返回的 `ToolResult` 统一字段：`success`, `data`, `artifacts`（文件路径列表）, `error`, `cost_usd`, `duration_seconds`, `seed`, `model`。所有工具通过 `.execute(params_dict)` 调用——**不用 `.run()`**（这是 AGENT_GUIDE 里反复强调的易错点）。

### 4.2 自动发现的注册中心

[`tools/tool_registry.py`](tools/tool_registry.py) 是单例，通过 `pkgutil.walk_packages()` 递归扫包，自动发现所有 `BaseTool` 子类——**不用手动注册**，加一个新工具文件就能被识别。

常用查询：

```python
registry.get_by_capability("tts")            # 按能力
registry.get_by_provider("elevenlabs")       # 按厂商
registry.get_available()                     # 当前可用（依赖满足）
registry.find_fallback("elevenlabs_tts")     # 查 fallback 链
registry.support_envelope()                  # 全量能力报告
registry.provider_menu_summary()             # 人类友好的精简菜单
```

### 4.3 Selector 模式：优雅降级的核心

对多厂商能力，OpenMontage 不硬编码优先级，而是暴露一个 **selector 工具**，在运行时基于"用户偏好 > 可用性 > 多维打分"自动路由：

```mermaid
flowchart LR
    Req[Agent 调用: tts_selector<br/>"把这段旁白读出来"] --> Sel{tts_selector 路由}
    Sel -->|用户指定| UserPick[用户指定的 provider]
    Sel -->|未指定| Score[打分: 质量/成本/延迟/稳定性/连续性]
    Score --> P1[elevenlabs_tts<br/>API, 高质量]
    Score --> P2[openai_tts<br/>API]
    Score --> P3[google_tts<br/>API]
    Score --> P4[piper_tts<br/>本地, 免费]
    P1 -.API key 没配/fallback.-> P2
    P2 -.失败.-> P3
    P3 -.离线兜底.-> P4
```

现有三个 selector：

| Selector | 覆盖的能力 |
|----------|----------|
| `tts_selector` | ElevenLabs / OpenAI / Google Cloud / Piper（本地）/ 豆包 TTS（本地拓展） |
| `image_selector` | FLUX / Recraft / DALL-E 3 / Google Imagen / Grok / Seedream（本地拓展）/ Pexels / Pixabay / local_diffusion |
| `video_selector` | Kling / Runway / Veo / MiniMax / HeyGen / Grok / Higgsfield / Wan / Hunyuan / CogVideo / LTX（本地/Modal）/ Pexels / Pixabay |

### 4.4 工具清单（按能力大类）

| 能力大类 | 数量 | 代表工具 |
|---------|------|---------|
| analysis 分析 | 4 | transcriber(WhisperX), scene_detect, frame_sampler, video_understand(CLIP/BLIP-2) |
| audio 音频 | 8 | elevenlabs/google/openai/piper/doubao-tts, tts_selector, music_gen, audio_mixer, audio_enhance |
| avatar 数字人 | 2 | talking_head(SadTalker/MuseTalk), lip_sync(Wav2Lip) |
| enhancement 增强 | 5 | upscale(Real-ESRGAN), bg_remove(rembg), face_enhance/restore(CodeFormer/GFPGAN), color_grade |
| graphics 图像 | 13 | FLUX/DALL-E/Recraft/Imagen/Grok/Seedream/Pexels/Pixabay/local_diffusion, image_selector, code_snippet, diagram_gen, math_animate(ManimCE) |
| subtitle 字幕 | 1 | subtitle_gen |
| video 视频 | 18 | 13 个生成 provider + video_compose + video_stitch + video_trimmer + ... |

### 4.5 环境变量（真实使用的 API Key）

| 变量 | 解锁的工具 |
|------|----------|
| `ELEVENLABS_API_KEY` | ElevenLabs TTS / 音乐 / 音效 |
| `OPENAI_API_KEY` | OpenAI TTS / DALL-E 3 |
| `XAI_API_KEY` | Grok 图像 / Grok 视频 |
| `FAL_KEY` | FLUX / Veo / Kling / MiniMax / Recraft（fal.ai 全家桶）|
| `HEYGEN_API_KEY` | HeyGen 多厂商视频 |
| `RUNWAY_API_KEY` | Runway Gen-3/Gen-4 |
| `HIGGSFIELD_API_KEY`+`SECRET` | Higgsfield 多模型视频 |
| `GOOGLE_API_KEY` | Google Imagen / Google Cloud TTS |
| `PEXELS_API_KEY` / `PIXABAY_API_KEY` | 免版权图库/视频库 |
| `MODAL_LTX2_ENDPOINT_URL` | 自托管 LTX-2 |
| `VIDEO_GEN_LOCAL_ENABLED` + `VIDEO_GEN_LOCAL_MODEL` | 本地 GPU 视频生成（wan/hunyuan/ltx/cogvideo） |
| （本地拓展）| 豆包 TTS / Volc BigMusic / Seedream / Seedance / Volc ASR 等火山引擎栈 |

---

## 5. Pipeline 状态机与执行流程

### 5.1 标准 8 阶段流水线

绝大多数生产类 pipeline 走同一套状态机：

```mermaid
stateDiagram-v2
    [*] --> Research
    Research --> Proposal: 产出 research_brief
    Proposal --> Script: 用户批准概念+预算+runtime
    Script --> ScenePlan: 用户批准旁白脚本
    ScenePlan --> Assets: 用户批准分镜（文本）
    Assets --> Edit: 产出 asset_manifest
    Edit --> Compose: 产出 edit_decisions
    Compose --> Publish: 产出 render_report
    Publish --> [*]

    state Research {
        [*] -> r1[读 research-director.md]
        r1 -> r2[网络/资料调研]
        r2 -> r3[写 research_brief.json]
        r3 -> r4[reviewer 自查]
    }
    state Proposal {
        [*] -> p1[出 4-5 个创意方向]
        p1 -> p2[强制同时呈现 Remotion/HyperFrames]
        p2 -> p3[呈现音乐方案+成本估算]
        p3 -> p4[等用户批准 production_plan]
    }
    state Assets {
        [*] -> a1[读 Layer 3 技能]
        a1 -> a2[CostTracker.estimate + reserve]
        a2 -> a3[先出 1 张 sample 让用户审]
        a3 -> a4[批量生成 TTS/图像/视频/音乐]
        a4 -> a5[写 asset_manifest.json]
    }
    state Compose {
        [*] -> c1{render_runtime?}
        c1 --> Remotion
        c1 --> HyperFrames
        c1 --> FFmpeg
        Remotion --> c2[输出 final.mp4]
        HyperFrames --> c2
        FFmpeg --> c2
    }
```

### 5.2 每个阶段的契约

| 阶段 | Director Skill | 产物 (Artifact) | 人审默认 |
|------|---------------|-----------------|---------|
| research | `*-research-director.md` | `research_brief` | 否 |
| proposal | `*-proposal-director.md` | `proposal_packet` | **是**（关键创意门）|
| script | `*-script-director.md` | `script`（带时间戳的旁白）| **是** |
| scene_plan | `*-scene-director.md` | `scene_plan` | **是**（最后一次创意门）|
| assets | `*-asset-director.md` | `asset_manifest`（素材清单带路径）| 否 |
| edit | `*-edit-director.md` | `edit_decisions`（剪辑表）| 否 |
| compose | `*-compose-director.md` | `render_report` | 否 |
| publish | `*-publish-director.md` | `publish_log` | 否 |

所有产物都是 JSON，必须通过 `schemas/artifacts/*.schema.json` 的 JSON Schema 校验，否则 checkpoint 写入被拒——这是防"垃圾传下去"的硬闸。

### 5.3 项目工作目录结构

每次生产都会在 `projects/<kebab-case-name>/` 下创建隔离工作区：

```
projects/how-music-rewires-brain/
├── artifacts/               # 各阶段 JSON 产物
│   ├── research_brief.json
│   ├── proposal_packet.json
│   ├── script.json
│   ├── scene_plan.json
│   ├── asset_manifest.json
│   ├── edit_decisions.json
│   └── render_report.json
├── assets/
│   ├── images/              # 生成的 PNG/JPG
│   ├── video/               # 生成的 MP4 片段
│   ├── audio/               # TTS 分段 + 混音
│   ├── music/               # 背景音乐
│   └── subtitles.srt        # 词级对齐字幕
├── renders/
│   └── final.mp4            # 最终交付
└── pipelines/               # checkpoint JSON（断点续跑）
    ├── checkpoint_research.json
    ├── checkpoint_script.json
    └── ...
```

用户自带音乐可以丢在根目录的 `music_library/*.mp3`，asset 阶段会优先选。

---

## 6. 三种合成引擎（Remotion / HyperFrames / FFmpeg）

这是 OpenMontage 在"视频最终怎么画出来"上的多态设计。三个引擎挂在 `video_compose` 工具后面，由 `edit_decisions.render_runtime` 字段决定，**在 proposal 阶段就锁定，全程不允许偷偷换**。

```mermaid
flowchart TB
    VC[video_compose 工具] --> Field{读取<br/>edit_decisions.render_runtime}
    Field -->|remotion| R[走 _remotion_render]
    Field -->|hyperframes| H[走 _render_via_hyperframes]
    Field -->|ffmpeg| F[走 _render_via_ffmpeg]
    Field -->|指定了但不可用| BLOCK[返回结构化 blocker<br/>不允许静默 fallback]

    R --> R1[生成临时 props JSON]
    R1 --> R2[npx remotion render<br/>remotion-composer/ 子项目]
    R2 --> R3[React 18 + Remotion 4.0<br/>spring 物理动画]
    R3 --> OUT[final.mp4]

    H --> H1[materialize workspace<br/>到 projects/&lt;name&gt;/hyperframes/]
    H1 --> H2[hyperframes lint → validate → render]
    H2 --> H3[HTML/CSS + GSAP 时间线<br/>浏览器渲染 + ffmpeg 捕获]
    H3 --> OUT

    F --> F1[纯 ffmpeg concat/trim/overlay]
    F1 --> F2[字幕烧录/转码/拼接]
    F2 --> OUT
```

| 引擎 | 技术栈 | 擅长场景 | 要求 |
|------|--------|---------|------|
| **Remotion** | React 18 + Remotion 4.0 + TS 5.3（本地子项目 `remotion-composer/`）| 数据卡片、图表、spring 物理动画、talking head、解释类视频、终端合成录屏（TerminalScene）| Node.js + `npm install` |
| **HyperFrames** | HTML/CSS + GSAP，通过 `npx hyperframes` 调用（不要求本地 monorepo）| 动力学排版、产品广告、launch reel、网页转视频、SVG 角色 rig 动画、registry-block 驱动场景 | Node.js ≥ 22 + ffmpeg + npx |
| **FFmpeg** | 直接调 ffmpeg CLI | 纯拼接、裁剪、烧字幕、简单转码 | 系统有 ffmpeg 即可（**始终可用**）|

### 6.1 Remotion 现有组件（remotion-composer/src/components/）

Scene 类型（通过 `cut.type` 选择）：
`text_card`, `stat_card`, `callout`, `comparison`, `hero_title`, `terminal_scene`（**合成终端录制**，不是截屏）, `anime_scene`, `bar_chart`, `line_chart`, `pie_chart`, `kpi_grid`, `progress_bar`。

Overlay 类型：`section_title`, `stat_reveal`, `hero_title`, `provider_chip`。

> 关于 `terminal_scene` 的设计：CLI/终端/安装流程演示**必须**用合成的 TerminalScene，而不是录屏——更快、确定性、不泄露隐私；只有真实 app UI 或不可预测的动态行为才允许 Playwright 真录。这是 AGENT_GUIDE 的硬规则。

### 6.2 "双 Runtime 必须同时呈现"硬规则

如果机器上 Remotion 和 HyperFrames 都可用，agent **必须**在 proposal 阶段对每个 runtime 给出：

1. 一句话：它对这个 brief 最擅长什么；
2. 一句话：它的 tradeoff 是什么；
3. agent 的推荐 + 理由，要扣住 brief 的 `delivery_promise` 和视觉方向。

然后**等用户明确选**才能继续。两个都要记入 `decision_log` 里的 `render_runtime_selection.options_considered`——只记录了一个 runtime 的决策 log 会被 reviewer 判为 CRITICAL。

如果指定 runtime 在 compose 时不可用，**不允许静默切换**：必须按"上报阻塞"协议结构化告诉用户（试了什么、怎么失败了、是 auth/provider/tool bug/质量问题、有哪些选项、推荐哪个），等用户重新批准。

### 6.3 平台输出规格（Media Profiles）

[`lib/media_profiles.py`](lib/media_profiles.py) 定义了：

| Profile | 分辨率 | 比例 |
|---------|--------|-----|
| youtube_landscape | 1920×1080 | 16:9 |
| youtube_4k | 3840×2160 | 16:9 |
| youtube_shorts | 1080×1920 | 9:16 |
| instagram_reels | 1080×1920 | 9:16 |
| instagram_feed | 1080×1080 | 1:1 |
| tiktok | 1080×1920 | 9:16 |
| linkedin | 1920×1080 | 16:9 |
| cinematic | 2560×1080 | 21:9（电影宽幅）|

每个 profile 还带 codec、CRF、像素格式、最大文件大小、最大时长、字幕格式。

---

## 7. 治理机制：Checkpoint / Budget / Review / 审批门

### 7.1 Checkpoint 断点续跑

[`lib/checkpoint.py`](lib/checkpoint.py) 负责。每个 stage 结束写一个 JSON：

```json
{
  "version": "1.0",
  "project_id": "my-video",
  "stage": "script",
  "status": "completed",
  "timestamp": "2026-03-28T10:00:00Z",
  "checkpoint_policy": "guided",
  "human_approval_required": false,
  "human_approved": true,
  "artifacts": { "script": { ... } },
  "review": { ... },
  "cost_snapshot": { ... }
}
```

`status` 枚举：`pending | in_progress | awaiting_human | completed | failed`。

三种 checkpoint policy：

| policy | 行为 |
|--------|-----|
| `guided`（默认）| 关键创意阶段停下等审批，机械性阶段自动过 |
| `manual_all` | 每个阶段都要人批 |
| `auto_noncreative` | 创意阶段（assets/edit）才自动，其余批 |

**核心价值**：任何一步崩溃/中断/换机器，都可以从最近一个 checkpoint 继续，**不重跑已经完成的阶段**。

### 7.2 Budget 治理（CostTracker）

[`tools/cost_tracker.py`](tools/cost_tracker.py) 做三级管控：

```mermaid
flowchart LR
    E[estimate<br/>tool, op, $] -->|拿到 entry_id| R[reserve<br/>锁住预算]
    R -->|调用真实 API| C[reconcile<br/>记录实际花费]
    E -->|超单次阈值| Ask[暂停询问用户]
    R -->|总预算超| Block[拒绝执行<br/>cap 模式]
```

默认预算 **$10**，10% 留存保证金，单次操作超 **$0.50** 必须问用户，第一次用一个付费工具也必须问。三种预算模式：`observe`（只记账）、`warn`（超支警告但允许）、`cap`（直接拒绝）。所有花费写入 `cost_log.json`。

### 7.3 Reviewer 自查（最多 2 轮）

[`skills/meta/reviewer.md`](skills/meta/reviewer.md) 是自查元技能，不是程序，是 agent 自己读完照着做的检查清单。每个 stage 写完 artifact 必做：

- 按 pipeline manifest 里的 `review_focus` 逐点核对；
- 按 playbook 的 `quality_rules` 当约束检查（不是建议）；
- 发现分三类：**critical**（必须修）/ **suggestion**（应该修但可以放过）/ **nitpick**（锦上添花）；
- critical 修完再查，**最多两轮**，还不过就带着 warning 前进，不卡死。

### 7.4 决策沟通合约（防"默默替换"）

这是 OpenMontage 治理最严格的一块，几乎占了 AGENT_GUIDE.md 1/4 的篇幅：

- **任何付费/重大调用前必须 announce**：具体工具名、provider、模型型号、选它的理由、是 sample 还是 batch；
- **重大生产决策必须先问**：换 provider、换模型、视频从 motion-led 降格成 still-led、换合成引擎、砍旁白/音乐、从 sample 切 batch；
- **阻塞必须结构化上报**：试了什么、怎么失败、原因分类（auth/provider 访问/tool bug/prompt 质量）、有哪些替代、推荐哪个；
- **不允许单方面替换**：例如 Kling 配额用完了不能默默换 Runway，必须报给用户批准。

---

## 8. 分镜（Storyboard）能力诚实评估

> **结论先行：OpenMontage 有一个"摄影语法非常专业的文本分镜 JSON"，但没有影视工业意义上的"可视化分镜"（每个镜头一张草图/关键帧/animatic）。**

### 8.1 它真正有的：结构化镜头清单（scene_plan.json）

schema 见 [`schemas/artifacts/scene_plan.schema.json`](schemas/artifacts/scene_plan.schema.json)。每个 scene 字段：

| 字段 | 是否必填 | 内容 |
|------|---------|------|
| `id` | ✅ | 镜头 id |
| `type` | ✅ | 枚举：talking_head/broll/animation/character_scene/diagram/text_card/transition/generated/screen_recording |
| `description` | ✅ | 详细 prose 描述（中文项目里是画面描述） |
| `start_seconds` / `end_seconds` | ✅ | 时间轴 |
| `framing` / `movement` / `transition_in/out` / `overlay_notes` | 推荐 | 构图/运动/转场/字幕备注 |
| **`shot_language`** | 推荐 | **最专业的部分**，见下表 |
| `shot_intent` / `narrative_role` | 推荐 | 这个镜头为什么存在；叙事角色（建立/铺垫/交付/转折/CTA 等 10 种）|
| `hero_moment` | 可选 | 是否主镜头 |
| `character_actions[]` | 按类型 | 角色动画专用：情绪/动作序列/对白 |
| `texture_keywords[]` | 可选 | 质感关键词（胶片颗粒/光晕/故障...）|
| `required_assets[]` | 可选 | 每个要生成/找的素材 |

**`shot_language`（电影摄影语法）** 枚举值非常细致：

| 子字段 | 枚举值数 | 举例 |
|--------|---------|-----|
| `shot_size` | 11 档 | extreme_wide / wide / full / medium_wide / medium / medium_close / close / extreme_close / two_shot / over_shoulder / establishing |
| `camera_movement` | 19 种 | static / pan_left / pan_right / tilt_up / tilt_down / dolly_in / dolly_out / truck_left / truck_right / pedestal_up / pedestal_down / zoom_in / zoom_out / handheld / whip_pan / rack_focus / dolly_zoom / orbit / follow |
| `lens_mm` | 7 档 | 14 / 24 / 35 / 50 / 85 / 135 / 200 |
| `lighting_key` | 11 种 | high_key / low_key / golden_hour / blue_hour / overcast / neon / volumetric / silhouette / rim_lit / chiaroscuro / flat |
| `depth_of_field` | 3 档 | shallow / medium / deep |
| `color_temperature` | 3 档 | warm / neutral / cool |

这部分比市面上大多数 AI 视频项目都正经。仓库里真实项目 [projects/nio-q1-earnings/artifacts/scene_plan.json](projects/nio-q1-earnings/artifacts/scene_plan.json) 片段：

```json
{
  "id": "scene-1-digital-rain",
  "type": "animation",
  "description": "SHOWCASE SHOT 1 · 开场黑场0-3.2s：满屏蓝白色数字雨→3.0s弹簧聚合→3.2s瞬间定格为'83,465'烫金大号→impact白闪+字幕'首次登顶'",
  "start_seconds": 0.0, "end_seconds": 3.2,
  "framing": "full-screen digital rain → centered kinetic keyword",
  "movement": "rain-down → spring-converge → impact-flash → hold",
  "shot_language": {
    "shot_size": "extreme_wide",
    "camera_movement": "static",
    "lens_mm": 35,
    "lighting_key": "low_key",
    "depth_of_field": "deep",
    "color_temperature": "cool"
  },
  "hero_moment": true,
  "texture_keywords": ["film grain", "glitch", "particle", "anamorphic lens flare"]
}
```

另一个项目 [projects/tang-rise-fall-mvp/artifacts/scene_plan.json](projects/tang-rise-fall-mvp/artifacts/scene_plan.json) 甚至绕开标准 schema，直接用 `acts[].shots[]` 结构，每个 shot 就是一个 `shot_id + dur + prompt`——prompt 是直接喂给视频模型的文字：

```json
{"shot_id": "mvp_001", "dur": 5, "prompt": "Extreme slow-motion close-up of Chinese war drum..."}
```

这说明在实操里，scene_plan 经常被当成"带时序的 prompt 清单"，而不是影视行业那种可视化分镜。

### 8.2 它**没有**的（对比 Storyboarder / ShotPro / StudioBinder / FrameForge）

```mermaid
flowchart LR
    subgraph Traditional["传统影视分镜流程"]
        T1[Script 剧本] --> T2[Storyboard Artist 画师]
        T2 --> T3[每镜 sketch 画板]
        T3 --> T4[Contact Sheet 网格审阅]
        T4 --> T5[Animatic<br/>草图+临时音轨]
        T5 --> T6[客户/导演审]
        T6 --> T7[正式拍摄/生成]
    end

    subgraph OpenMontage["OpenMontage 当前流程"]
        O1[script.json] --> O2[scene_plan.json<br/>结构化文本+摄影语法]
        O2 --> O3{可选 1 张 sample<br/>最终质量预览}
        O3 --> O4[直接批量生成<br/>最终素材]
        O4 --> O5[edit_decisions 剪辑]
        O5 --> O6[compose 合成]
    end

    style Traditional fill:#ffe4e1,stroke:#c0392b
    style OpenMontage fill:#e8f4f8,stroke:#2980b9
    T2 -.缺失.-> X1([无])
    T3 -.缺失.-> X2([无])
    T4 -.缺失.-> X3([无])
    T5 -.缺失.-> X4([无])
```

| 专业分镜该有 | OpenMontage 现状 |
|------------|----------------|
| 每镜一张草图/关键帧 panel | ❌ schema 里连 `reference_frame` / `thumbnail_path` / `sketch_path` 字段都没有 |
| Contact sheet（几行几列缩略图审阅）| ❌ 全仓 grepped，没有 HTML/PDF/PIL 拼图工具 |
| 专门的 storyboard / previz 阶段 | ❌ pipeline 固定 8 阶段，scene_plan 后直接进 assets 生成最终素材 |
| Animatic（草图+临时音轨看节奏）| ❌ animation-director 里"animatic-minded plan"指的是文字 timing 意图，不生成 animatic 视频 |
| 机位图 / blocking（顶视机位图）| ❌ 没有 |
| Look-dev / 视觉圣经阶段 | ❌ cinematic pipeline 只有"1 张 sample"的成本控制门 |
| 镜头版本管理 | ❌ id 是字符串，没有 panel revision |
| 对白/动作分栏 | ❌ 旁白在 script.json，这里只关联 id |
| 镜头间人物/光线/配色一致性校验 | ❌ 没有 |
| PDF/HTML 分镜导出给利益相关方审 | ❌ 没有 |
| `shot_language.camera_angle`（高/低/荷兰角）离散字段 | ❌ 只有创意层词汇表里提了，不是 schema 枚举 |

### 8.3 沾边但不是分镜的东西

- **`frame_sampler`**（[tools/analysis/frame_sampler.py](tools/analysis/frame_sampler.py)）：从**已有**参考视频抽关键帧——是分析参考用的，不是画新镜头。
- **`video-reference-analyst.md`**：把参考视频按"5 方面法"（主体/主体运动/场景/空间构图/镜头）做结构化拆解，会抽 20 帧自己看，但输出是**文字分析报告**。
- **Seedream 的 `sequential: true` 模式**（[tools/graphics/seedream_image.py](tools/graphics/seedream_image.py) + `.agents/skills/seedream/SKILL.md`）：**能力上可以**一次调用生成 4-12 张风格/人物一致的"故事板帧"，SKILL 里还写了 recipe——但它：
  - 没在任何 `*-director.md` 里被指示用；
  - 没在任何 pipeline YAML 里被列为 scene_plan 阶段工具；
  - 实际生产里被用作 asset 阶段的"最终质量 sample 预览"，不是 previz。

  也就是工具能力存在，**流程没打通**。
- **`.agents/skills/website-to-hyperframes/STORYBOARD.md`**：是 Markdown 写的创意 brief（"镜头飞过黑暗画布..."），不是图像。
- **`skills/creative/video-gen-prompting.md`**：全仓最专业的电影摄影词汇表（景别/运镜/机位高度/角度/Dutch/POV/光位/焦段），但它是教 agent 写 prompt 的字典，不是可视化工具。

### 8.4 为什么没有？一个合理的架构取舍

这不是"没做完"的遗漏，更多是 AI 视频时代的成本经济学决定：

```mermaid
flowchart TB
    Q{为什么跳过可视化分镜?} --> A1[AI 视频便宜又快<br/>Kling/Seedance 5s 视频几美刀]
    Q --> A2[最终视频本身就是<br/>最好的样片]
    Q --> A3[多花一次草图生成<br/>= 多一轮成本+等待]
    A1 --> B[把审阅成本压缩到<br/>3 个门]
    A2 --> B
    A3 --> B
    B --> C1[script 审批]
    B --> C2[1 张 final-quality sample]
    B --> C3[edit 阶段剪辑表]
```

### 8.5 如果要补一个可视化分镜阶段

缺口非常清晰，所有零件都现成，只需要拼：

```mermaid
flowchart LR
    SP[scene_plan.json] --> SB[新增 storyboard 阶段]
    SB --> SB1[用便宜模型<br/>FLUX-schnell / Seedream 快速模式<br/>每镜 1 张 512px 草图]
    SB1 --> SB2[用 ffmpeg/PIL 拼<br/>contact sheet 网格<br/>+ 镜头号+构图文字]
    SB2 --> SB3[可选 animatic:<br/>草图 + scratch TTS + BGM<br/>ffmpeg concat 粗拼 timing 视频]
    SB3 --> SB4{用户审}
    SB4 -- 打回 --> SB
    SB4 -- 通过 --> ASSETS[assets 批量生成<br/>最终质量素材]
```

需要新增/改动：

1. `pipeline_defs/*.yaml` 里在 scene_plan 和 assets 之间插一个 `storyboard` stage；
2. 新建 `schemas/artifacts/storyboard.schema.json`（带 `panels[]`，每 panel 含 `sketch_path`）；
3. 新建 `skills/pipelines/<name>/storyboard-director.md`；
4. 复用 image_selector（选便宜模型）+ ffmpeg PIL 拼图 + audio_mixer scratch track；
5. Seedream 的 `sequential: true` 天然适合"同角色一致的多帧分镜"，可以直接接进去。

---

## 9. 与传统视频框架的对比

| 维度 | 传统脚本框架<br/>(MoviePy / LangChain 视频 agent) | OpenMontage |
|------|-----------------------------------------------|------------|
| 编排逻辑在哪 | Python 代码 | **Markdown + YAML 指令** |
| 谁做创意决策 | 硬编码 / 写死 prompt | Agent 读"导演 skill"决定 |
| 加新能力 | 改代码 | 加一个 BaseTool 子类 + 一个 .md skill |
| 换模型/供应商 | 改代码 | registry 自动发现，selector 自动路由 |
| 失败恢复 | 从头跑 | Checkpoint 断点续传 |
| LLM 调用 | 服务端调 OpenAI/Anthropic API | **Agent 本身就是 LLM**，项目不持有 LLM key |
| 视频合成 | 通常只绑一个引擎 | **Remotion + HyperFrames + FFmpeg 三引擎**，用户在 proposal 选 |
| 预算治理 | 一般没有 | estimate→reserve→reconcile 三段式，硬闸 |
| 审批门 | 通常没有 | 每阶段可配置，runtime 选择是硬门 |
| 可观测性 | 日志 | 每步都是人读得懂的 JSON artifact |
| 供应商支持 | 通常写死 1-2 家 | TTS 5 / 图像 8+ / 视频 13+，且本地优先兜底 |

---

## 10. 结论与建议

### 10.1 总体评价

OpenMontage 是一个**设计感极强、架构克制、对"AI agent 当导演"这件事想得很透**的开源项目。它最聪明的几个决定：

1. **不要 Python 编排器**——把智能外置到 LLM agent + 可读指令，让模型 agnostic、调优不写代码；
2. **三层知识 + BaseTool 契约**——让 57+ 工具和 40+ skill 不变成一锅粥；
3. **三合成引擎 + selector 自动路由**——适配从"纯剪辑"到"网页级动效"到"React 组件"的全场景；
4. **硬治理**（双 runtime 同时呈现、禁止静默替换、$0.50 单次审批、checkpoint 断点续跑）——这些是让它在真金白银花 API 钱时不翻车的关键；
5. **电影摄影语法写进 schema**——把"shot_size/camera_movement/lens_mm/lighting_key"枚举化，防止 agent 写散文式 prompt。

但它**只有 3 个月大**，143 个 commit，没打过 tag，5 月停更过一个月，所以：

- 12 条 pipeline 里一半是 beta；
- 没有真正意义上的可视化 storyboard（详见第 8 节）；
- 角色动画/本地化/播客拆条/podcast-repurpose 还在打磨；
- 没有自动化的集成测试看板，QA 靠 `tests/qa/` 和人眼；
- 文档与代码在某些地方存在漂移（比如 registry 实际装了什么和文档写的不完全一致——这也是为什么 AGENT_GUIDE 反复强调"永远先跑 registry 问真相，不要靠记忆"）。

### 10.2 适用场景推荐

| 场景 | 适合度 | 理由 |
|------|-------|-----|
| AI 生成的科普/解释类短视频 | ⭐⭐⭐⭐⭐ | animated-explainer 是 production，Remotion 组件最全 |
| 产品 Launch Reel / 动力学排版 | ⭐⭐⭐⭐⭐ | HyperFrames 天生擅长 |
| 电影感预告片/情绪片 | ⭐⭐⭐⭐ | cinematic 生产级，但需要配好 Kling/Seedance 等视频 API |
| 数字人/口播/Avatar | ⭐⭐⭐⭐ | avatar-spokesperson production |
| 屏幕/CLI/软件演示 | ⭐⭐⭐⭐⭐ | TerminalScene 合成录屏是独门能力 |
| 传统素材片剪辑（vlog/访谈）| ⭐⭐⭐ | FFmpeg 路径能用，但不是它的强项 |
| 需要严格可视化分镜+animatic 审片的商业广告 | ⭐⭐ | 缺 storyboard 阶段，需要自己补 |
| 长篇（>5 分钟）剧情/纪录片 | ⭐⭐ | pipeline 是为 30s-3min 设计的，长篇叙事结构没专门建模 |

### 10.3 本地环境已观察到的非官方拓展

从仓库未提交文件看，你本地已经在接入火山引擎全家桶（这部分不在主线代码里，属于你的拓展）：

- `.agents/skills/volcengine-tts/`、`volcengine-asr/`、`volcengine-bigmusic/`、`seedream/`、`chinese-subtitles/`（目录未跟踪）
- `tools/audio/doubao_tts.py`、`tools/audio/tts_to_captions.py`、`tools/analysis/volc_asr.py`、`tools/audio/volc_bigmusic.py`、`tools/graphics/seedream_image.py`、`tools/video/burn_subtitles.py`、`tools/video/seedance_ark.py`
- `remotion-composer/` 下新增一批 CJK 专用组件（CJKBarChart / ChineseSubtitle / NioAmbient / BrushWipe / DigitalRain / EndCalligraphy 等）
- 以及一个 `NioComposition.tsx`（蔚来 Q1 财报类项目专用合成）

说明你在往"中文商业数据视频 + 火山引擎栈"的方向拓展，这和主线目前偏英文/西方 provider 的状态是个合理分叉。若要合回主线，建议把 CJK 字体加载（已看到 `remotion-composer/src/cjk-font.ts`）和中文字幕烧录做成通用能力，而不是写死在 Nio 项目里。

---

## 附：关键文件地图

```mermaid
mindmap
  root((OpenMontage))
    入口与契约
      AGENT_GUIDE.md
      PROJECT_CONTEXT.md
      CLAUDE.md / CODEX.md / CURSOR.md / COPILOT.md
      docs/ARCHITECTURE.md
    Pipeline 状态机
      pipeline_defs/12 条 yaml
      lib/pipeline_loader.py
      lib/checkpoint.py
      lib/media_profiles.py
      lib/config_model.py
    工具层
      tools/base_tool.py
      tools/tool_registry.py
      tools/cost_tracker.py
      tools/analysis/
      tools/audio/
      tools/avatar/
      tools/enhancement/
      tools/graphics/
      tools/subtitle/
      tools/video/
        video_compose.py
        hyperframes_compose.py
        video_stitch.py
        video_trimmer.py
    指令层 Layer2
      skills/INDEX.md
      skills/meta/reviewer.md
      skills/meta/checkpoint-protocol.md
      skills/meta/onboarding.md
      skills/meta/video-reference-analyst.md
      skills/core/hyperframes.md
      skills/creative/
      skills/pipelines/<name>/<stage>-director.md
    外部知识 Layer3
      .agents/skills/
        remotion*, hyperframes*
        gsap-*, ffmpeg
        flux-best-practices, seedance-2-0, ai-video-gen
        volcengine-*, seedream, doubao-tts (本地拓展)
    合成器
      remotion-composer/
        src/components/ (TextCard, StatCard, Charts...)
        src/NioComposition.tsx (本地拓展)
      (HyperFrames 通过 npx 消费)
    Schema
      schemas/artifacts/*.json
      schemas/pipelines/pipeline_manifest.schema.json
      schemas/styles/playbook.schema.json
      schemas/tools/*.json
    Style
      styles/clean-professional.yaml
      styles/flat-motion-graphics.yaml
      styles/minimalist-diagram.yaml
      styles/playbook_loader.py
    配置
      config.yaml
      .env (API keys, 不入仓)
      music_library/*.mp3 (用户自带)
```

---

*报告结束。所有结论均基于对仓库代码、schema、skill 文档和真实项目产物的核查，不来自 README 宣传语。*
