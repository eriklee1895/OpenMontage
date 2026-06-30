# OpenMontage 深度研究报告

> **研究日期**: 2026-06-27  
> **项目地址**: [github.com/calesthio/OpenMontage](https://github.com/calesthio/OpenMontage)  
> **许可证**: AGPLv3  
> **作者**: Calesthio AI Labs

---

## 目录

1. [项目概览](#1-项目概览)
2. [社区反响与生态](#2-社区反响与生态)
3. [架构深度解析](#3-架构深度解析)
4. [长视频制作原理](#4-长视频制作原理)
5. [如何运行项目](#5-如何运行项目)
6. [Agent 驱动问题：需要 Claude Code 吗？](#6-agent-驱动问题需要-claude-code-吗)
7. [集成火山引擎服务](#7-集成火山引擎服务)
8. [总结与建议](#8-总结与建议)

---

## 1. 项目概览

**OpenMontage 是全球首个开源、Agent 驱动的视频制作系统。** 它将你的 AI 编程助手（Claude Code、Cursor、Copilot、Windsurf、Codex）变成一个完整的视频制作工作室。你只需要用自然语言描述你想要什么，Agent 就会处理从调研、脚本、资产生成、编辑到最终合成的整个流程。

### 核心数据

| 指标 | 数值 |
|------|------|
| GitHub Stars | ~13,700–22,500+（峰值日增 3,400+） |
| 生产管线（Pipelines） | 12 条 |
| 工具（Tools） | 52 个 |
| Agent 技能（Skills） | 500+ |
| 支持的视频生成提供商 | 14 个 |
| 支持的图像生成提供商 | 10 个 |
| 支持的 TTS 提供商 | 5 个 |
| 支持的 AI 编程助手 | Claude Code, Cursor, Copilot, Windsurf, Codex |

### 核心理念

OpenMontage 不是传统的视频生成器（如 Runway、Sora 那种输入 prompt 输出 5 秒视频），而是一个**视频制作操作系统**。它模拟真实视频制作团队的完整流程：

```
调研(research) → 提案(proposal) → 脚本(script) → 场景规划(scene_plan) → 资产生成(assets) → 编辑(edit) → 合成(compose)
```

每个阶段都由 AI Agent 驱动，有专门的导演技能（director skill）指导，有质量关卡（quality gate），有人工审批节点（human approval checkpoint）。

### 真实案例与成本

| 视频 | 风格 | 成本 | 说明 |
|------|------|------|------|
| "Afternoon in Candyland" | 吉卜力风格动画 | **$0.15** | 12 张 FLUX 图像 + 粒子特效 |
| "Mori no Seishin" | 森林精灵动画 | **$0.15** | 视差效果 + 火光粒子 |
| "Into the Abyss" | 深海探索动画 | **$0.15** | 光线特效 + 海洋音景 |
| "VOID — Neural Interface" | 产品广告 | **$0.69** | 仅用 OpenAI API |
| "THE LAST BANANA" | 皮克斯风格短片 | **$1.33** | 6 个 Kling 动态片段 |
| "SIGNAL FROM TOMORROW" | 科幻预告片 | ~$5–15 | Veo 动态片段 + Remotion 合成 |

---

## 2. 社区反响与生态

### GitHub 热度

OpenMontage 一经发布即登上 **GitHub Trending #1**（Repository of the Day）。在以"Agentic AI"取代"Generative AI"的行业趋势中，该项目被视为标志性案例——AI 不再只是生成单个输出，而是**编排复杂的多步骤生产流程**。

### 媒体评价

- CSDN 博客称其为"太强了！12 条管线、52 个工具、500+ Agent 技能，把 AI 编码助手变成视频工作室"
- dev.to 的详细评测认为它是"最可信的开源 AI 原生视频制作方案"
- 奇绩创坛（MiraclePlus）将其列为关注项目，认为它代表了"开源创意工具链的爆发拐点"
- 有评论将其比作"视频制作的 Linux"——一个开放、模块化、可组合的自动化视频工作流基础层

### 社区渠道

- **YouTube**: [@OpenMontage](https://www.youtube.com/@OpenMontage) — 每个视频都附带完整 prompt、管线、工具链和成本
- **X/Twitter**: [@calesthioailabs](https://x.com/calesthioailabs)
- **GitHub Discussions**: [Show and Tell](https://github.com/calesthio/OpenMontage/discussions/categories/show-and-tell)、[Ideas](https://github.com/calesthio/OpenMontage/discussions/categories/ideas)、[Q&A](https://github.com/calesthio/OpenMontage/discussions/categories/q-a)

---

## 3. 架构深度解析

### 3.1 Agent-First 架构（最核心的设计原则）

OpenMontage 最根本的架构决策是：**AI Agent 就是编排器本身**。没有任何 Python 代码来编排管线或做创意决策。

```
用户: "做一个关于黑洞如何形成的讲解视频"
  │
  ▼
Agent 读取 pipeline_defs/*.yaml 管线清单 → 知道阶段、工具、质量关卡
  │
  ▼
Agent 读取 skills/pipelines/<pipeline>/<stage>-director.md → 知道每个阶段如何执行
  │
  ▼
Agent 调用 Python 工具（BaseTool 子类） → 实际执行生成、合成、分析
  │
  ▼
Agent 自我审查（reviewer meta skill） → Schema 校验、质量检查
  │
  ▼
Agent 写入检查点（JSON） → 可恢复，包含决策日志和成本快照
  │
  ▼
Agent 提交人类审批 → 在创意决策点暂停
  │
  ▼
Pre-compose 验证关卡 → 交付承诺、幻灯片风险、渲染器治理
  │
  ▼
渲染（Remotion 或 HyperFrames） → 合成引擎
  │
  ▼
Post-render 自我审查 → ffprobe、帧采样、音频分析
  │
  ▼
最终视频输出
```

**关键分界**：
- **Python = 工具 + 持久化**。没有编排逻辑、没有创意决策、没有审查逻辑。
- **Agent = 所有智能**。读取指令、选择工具、自我审查、写检查点、请求审批。

### 3.2 三层知识架构

OpenMontage 有三个指令层：

```
Layer 1: tools/ + pipeline_defs/     "存在什么" — 可执行能力 + 编排
Layer 2: skills/                     "如何使用" — OpenMontage 约定和质量标准
Layer 3: .agents/skills/             "技术原理" — 外部技术知识包
```

**读取顺序**：
1. 先读 registry / tool contract → 发现可用的工具
2. 再读相关管线或创意技能（Layer 2）→ 知道在这个上下文中如何使用
3. 最后读底层供应商技能（Layer 3）→ **调用任何生成工具前必须读**

### 3.3 管线系统（Pipeline System）

OpenMontage 有 **12 条生产管线**，每条都是一个完整的 YAML 清单文件：

| 管线 | 文件 | 适用场景 | 成熟度 |
|------|------|----------|--------|
| `animated-explainer` | animated-explainer.yaml | 从主题到完整讲解视频 | production |
| `animation` | animation.yaml | 动态图形和动画 | production |
| `cinematic` | cinematic.yaml | 预告片、情绪导向的编辑 | production |
| `documentary-montage` | documentary-montage.yaml | 真实素材纪录片 | production |
| `screen-demo` | screen-demo.yaml | 屏幕录制和演示 | production |
| `hybrid` | hybrid.yaml | 源素材 + AI 辅助视觉 | production |
| `avatar-spokesperson` | avatar-spokesperson.yaml | 虚拟人讲解 | production |
| `character-animation` | character-animation.yaml | SVG 角色动画 | production |
| `talking-head` | talking-head.yaml | 真人出镜视频 | beta |
| `clip-factory` | clip-factory.yaml | 长内容批量拆条 | beta |
| `podcast-repurpose` | podcast-repurpose.yaml | 播客转视频 | beta |
| `localization-dub` | localization-dub.yaml | 字幕、配音、翻译 | beta |
| `framework-smoke` | framework-smoke.yaml | 测试用最小管线 | test |

每个管线清单声明：
- **stages**：阶段列表（idea/script/scene_plan/assets/edit/compose/publish）
- **required_tools / tools_available**：每个阶段可用的工具
- **review_focus**：审查关注点
- **success_criteria**：可衡量的成功标准
- **human_approval_default**：是否需要人类审批
- **compatible_playbooks**：兼容的视觉风格

**完整的 animated-explainer 管线包含 8 个阶段**：
1. `research` → 网络调研（15-25+ 次搜索），生成 `research_brief`
2. `proposal` → 3+ 概念方案，工具/提供商规划，成本估算。**含审批关卡**
3. `script` → 带时间提示的旁白脚本
4. `scene_plan` → 场景规划，每个场景的视觉描述和转场
5. `assets` → 生成所有媒体资产（TTS、图像、视频片段、音乐）
6. `edit` → 时间线组装、字幕、音频混合
7. `compose` → 渲染最终视频，含强制自我审查
8. `publish` → 打包输出、章节、缩略图

### 3.4 工具系统与注册表

#### BaseTool 基类

所有工具继承自 `BaseTool`（抽象基类）。每个工具声明：

```python
class MyTool(BaseTool):
    name = "my_tool"
    capability = "tts"  # 能力分类
    provider = "my_provider"  # 提供商
    tier = ToolTier.VOICE  # CORE/VOICE/ENHANCE/GENERATE/SOURCE/ANALYZE/PUBLISH
    stability = ToolStability.BETA  # experimental/beta/production
    runtime = ToolRuntime.API  # local/local_gpu/api/hybrid
    
    dependencies = []  # cmd:/env:/python: 前缀
    install_instructions = "Set MY_API_KEY in .env"
    agent_skills = ["my-skill", "another-skill"]  # Layer 3 技能指针
    
    best_for = ["natural narration", "explainers"]
    not_good_for = ["offline use"]
    fallback_tools = ["other_tool"]
    
    quality_score = 0.88
    latency_p50_seconds = 8.0
    
    def get_status(self) -> ToolStatus: ...
    def execute(self, inputs: dict) -> ToolResult: ...
    def estimate_cost(self, inputs: dict) -> float: ...
```

#### ToolRegistry 自动发现

**添加新工具不需要修改注册表代码。** 只需在正确的 `tools/` 子目录下创建 Python 文件，继承 `BaseTool`，注册表会在启动时自动发现：

```python
# tools/tool_registry.py
def discover(package="tools"):
    # 使用 pkgutil.walk_packages 遍历 tools/ 包树
    # 自动导入每个模块
    # 查找所有 BaseTool 的具体子类
    # 实例化并注册
```

关键查询方法：
- `registry.get_by_capability("tts")` → 所有 TTS 工具
- `registry.get_by_provider("doubao")` → 所有 Doubao 工具
- `registry.provider_menu_summary()` → 人类友好的能力菜单
- `registry.support_envelope()` → 完整注册表报告

#### 选择器模式（Selector Pattern）

对于有多提供商的常见能力（TTS、图像生成、视频生成），OpenMontage 使用**选择器/提供商**模式：

| 选择器 | 能力 | 自动发现的提供商数量 |
|--------|------|---------------------|
| `tts_selector` | TTS | 5 个 (doubao, elevenlabs, google_tts, openai, piper) |
| `image_selector` | 图像生成 | 8 个 (flux, grok, openai, google_imagen, recraft, local_diffusion, pexels, pixabay) |
| `video_selector` | 视频生成 | 14+ 个 (seedance, veo, kling, runway, wan, hunyuan, ...) |

选择器的工作原理：
1. `_providers()` → 从注册表运行时查询所有匹配能力的工具
2. `_select_best_tool()` → 使用 7 维度评分引擎排序
3. `execute()` → 调用选中的工具，并在结果中添加选择元数据

#### 7 维度提供商评分

| 维度 | 权重 | 说明 |
|------|------|------|
| Task Fit（任务匹配度） | 30% | 关键词/同义词与工具 best_for 的重叠 |
| Output Quality（输出质量） | 20% | 基于稳定性或实测质量分数 |
| Control（控制力） | 15% | ControlNet、参考图、img2img 等高级功能 |
| Reliability（可靠性） | 15% | 可用状态 + 稳定性 |
| Cost Efficiency（成本效率） | 10% | 免费=1.0，超出预算=0.0 |
| Latency（延迟） | 5% | 运行时类别或测量的 P50 |
| Continuity（连续性） | 5% | 与之前锁定的提供商相同 |

---

## 4. 长视频制作原理

### 4.1 长视频的核心挑战

OpenMontage 处理长视频（10 分钟以上）的核心策略是**分章结构 + 多片段组装 + 连续音乐床**。

### 4.2 分章结构（Chapter-Based Structure）

长视频通过 `skills/creative/long-form.md` 中定义的分章结构来组织：

- **每章 2-4 分钟**，最多 5-6 章
- **0:30 前完成 Hook**（吸引观众）
- **每 45-90 秒一个模式转换**（防止审美疲劳）
- **2:00-3:00 重新 Hook**（对抗留存率低谷）

### 4.3 场景规划与批量资产生成

1. **场景规划阶段**：
   - 将完整脚本拆分为独立场景（通常每个 10-30 秒）
   - 长视频意味着 30-60+ 个场景
   - 每个场景有自己的资产需求、镜头语言和叙事角色

2. **资产生成阶段**：
   - 多个 TTS 调用（150-160 WPM 叙事节奏）
   - 35-50% B-roll 覆盖率
   - 连续音乐床（低于语音 18-20 dB）
   - 所有场景的图像/视频片段/图表/音乐

### 4.4 多片段组装（Multi-Clip Assembly）

通过 `video_stitch` 工具实现：

- **顺序拼接**（默认）
- **交叉淡入淡出、黑场过渡**
- **空间布局**：并排、垂直堆叠、画中画
- **自动标准化**：分辨率/帧率不一致时重新编码
- **预览模式**：支持迭代开发

### 4.5 三大合成引擎

#### Remotion（React 程序化视频）

位于 `remotion-composer/`，是一个完整的 Node.js/React 项目：

核心组合（Compositions）：
- **Explainer** — 动画讲解视频主组合。4 层架构：
  - Layer 0: 动画渐变背景
  - Layer 1: 场景序列（文字卡片、统计图表、柱状图/折线图/饼图、比较卡片、终端场景、动漫场景、图片/视频场景含 Ken Burns 运镜）
  - Layer 2: 叠加层（段落标题、统计揭示、Hero 标题）
  - Layer 3: 词级字幕
  - Layer 4: 音频（旁白 + 音乐含淡入淡出）
- **CinematicRenderer** — 电影级渲染器（暗色背景、信号纹理、文字错落揭示、滤镜链）
- **TalkingHead** — 9:16 竖版虚拟人视频（含叠加图表和字幕）

场景类型（`cut.type`）：
`text_card`, `stat_card`, `callout`, `comparison`, `hero_title`, `terminal_scene`, `anime_scene`, `bar_chart`, `line_chart`, `pie_chart`, `kpi_grid`, `progress_bar`

#### HyperFrames（HTML/CSS/GSAP 程序化视频）

通过 `npx hyperframes` 消费，优势是：
- 动态排版（kinetic typography）
- 产品促销视频
- 发布宣传片（launch reel）
- 网页转视频
- SVG 角色动画

#### FFmpeg

纯视频剪辑（拼接、裁剪、编码），用于简单场景或当其他引擎不可用时的回退方案。

### 4.6 质量治理

OpenMontage 的质量保障是工业级的：

1. **Pre-compose 验证关卡**：
   - 交付承诺校验（如"motion-led"视频中不能有 80%+ 静态图像）
   - 幻灯片风险评分（6 维度：重复性、装饰性视觉、弱动态、镜头意图、过度依赖排版、不符实电影级声明）
   - 阻止在浪费 GPU 时间之前就有问题的计划

2. **Post-render 自我审查**：
   - ffprobe 技术探测（时长、分辨率、帧率、音频、编解码器）
   - 4 位置帧采样检查黑帧和破损叠加
   - 音频级别分析（静音和削波检测）
   - 交付承诺验证
   - 字幕存在性检查
   - 转录文本对比（检测 TTS 标点泄漏如"dot dot dot"）

3. **决策审计追踪**：
   - 每个提供商选择都记录：备选方案、7 维度评分、推理
   - 累积决策日志贯穿所有阶段

4. **预算治理**：
   - 执行前估算
   - 预留 + 对账
   - 可配置模式：observe/warn/cap
   - 默认单动作审批阈值 $0.50，总预算上限 $10

---

## 5. 如何运行项目

### 5.1 前置要求

- **Python 3.10+**
- **FFmpeg** — `brew install ffmpeg` (Mac) / `sudo apt install ffmpeg` (Linux)
- **Node.js 18+**（Remotion 合成引擎需要）
- **一个 AI 编程助手** — Claude Code（推荐）、Cursor、Copilot、Windsurf、Codex

### 5.2 安装

```bash
git clone https://github.com/calesthio/OpenMontage.git
cd OpenMontage
make setup
```

如果 `make` 不可用，手动执行：
```bash
pip install -r requirements.txt
cd remotion-composer && npm install && cd ..
pip install piper-tts
cp .env.example .env
```

### 5.3 配置 API 密钥（可选，越多密钥 = 越多工具）

```bash
# .env 文件 — 每个密钥都是可选的

# 图像 + 视频网关：
FAL_KEY=your-key               # FLUX 图像 + Google Veo/Kling/MiniMax 视频 + Recraft

# 免费素材：
PEXELS_API_KEY=your-key        # 免费素材视频和图像
PIXABAY_API_KEY=your-key       # 免费素材视频和图像
UNSPLASH_ACCESS_KEY=your-key   # 免费素材图像

# 音乐：
SUNO_API_KEY=your-key          # 完整歌曲生成

# 语音和图像：
ELEVENLABS_API_KEY=your-key    # 高端 TTS、AI 音乐、音效
OPENAI_API_KEY=your-key        # OpenAI TTS、DALL-E 3、GPT 图像
GOOGLE_API_KEY=your-key        # Google Imagen 图像、Google TTS (700+ 声音)

# 火山引擎：
DOUBAO_SPEECH_API_KEY=your-key # 豆包语音 TTS（中文旁白）
ARK_API_KEY=your-key           # 方舟 API（Seedance/Seedream）
VOLC_ACCESSKEY=...             # BigMusic BGM 签名 V4
VOLC_SECRETKEY=...
```

### 5.4 零 API 密钥也能跑

即使用户没有任何付费 API 密钥，以下功能也是开箱即用的：

| 能力 | 免费工具 | 说明 |
|------|----------|------|
| 旁白 | Piper TTS | 离线文本转语音 |
| 素材视频 | Archive.org + NASA + Wikimedia Commons | 免费/开放档案素材 |
| 素材图像 | Pexels + Unsplash + Pixabay | 免费素材（开发者密钥免费获取） |
| React 合成 | Remotion | Spring 动画、图表、字幕 |
| HTML/GSAP 合成 | HyperFrames | 动态排版、角色动画 |
| 后期 | FFmpeg | 编码、字幕烧录、音频混音 |
| 字幕 | 内置 | 词级时序字幕 |
| 本地视频生成 | Wan 2.1, Hunyuan, CogVideo, LTX | GPU 本地运行（需 `make install-gpu`） |

### 5.5 运行第一个视频

在 AI 编程助手中打开项目，直接说：

```
"Make a 60-second animated explainer about how neural networks learn"
```

或真实素材路径：

```
"Make a 75-second documentary montage about city life in the rain. Use real footage only, no narration."
```

### 5.6 使用参考视频

```
"Here's a YouTube Short I love. Make me something like this, but about quantum computing."
```

Agent 会分析参考视频的节奏、结构、风格，然后给出 2-3 个差异化方案。

---

## 6. Agent 驱动问题：需要 Claude Code 吗？

### 6.1 简短回答

**OpenMontage 需要一个通用 AI Agent 来驱动，但不仅限于 Claude Code。** 它支持多种 AI 编程助手。

### 6.2 支持的 Agent 列表

| 平台 | 配置文件 |
|------|----------|
| **Claude Code**（主要推荐） | `CLAUDE.md` |
| **Cursor** | `CURSOR.md` + `.cursor/rules/` |
| **GitHub Copilot** | `COPILOT.md` + `.github/copilot-instructions.md` |
| **Codex** | `CODEX.md` |
| **Windsurf** | `.windsurfrules` |
| **OpenClaw** | README 中有专节说明 |

> 即将支持：**Ollama** 和 **LM Studio** 本地 LLM（无需云 LLM 运行完整管线）

### 6.3 Agent 如何驱动管线

关键理解：**OpenMontage 没有 Python 编排器。** Agent 本身就是编排器。流程是：

1. Agent 读取 `AGENT_GUIDE.md` → 了解整体契约
2. Agent 读取 `pipeline_defs/<pipeline>.yaml` → 了解阶段和工具
3. Agent 运行 `registry.discover()` → 了解实际可用工具
4. Agent 读取 `skills/pipelines/<pipeline>/<stage>-director.md` → 了解每个阶段**如何**执行
5. Agent 调用 Python 工具（`Tool.execute(params)`）→ 执行实际操作
6. Agent 自我审查 → 读 `skills/meta/reviewer.md`
7. Agent 写检查点 → 调用 `lib/checkpoint.py`
8. Agent 提交人类审批 → 在创意节点暂停

### 6.4 Agent 的 Token 成本

除了资产生成的 API 费用外，Agent 的推理本身也有成本：

- 一个 60 秒视频的 Agent 推理成本约 **$1–$7**（Claude Opus 级别）
- 取决于视频复杂度、管线选择、自我审查轮数
- 使用较小模型会降低成本但可能影响输出质量

### 6.5 为什么 Agent 是必需的

OpenMontage 的设计假设是：
- 管线清单是**声明式的 YAML**（不是可执行代码）
- 阶段导演技能是**Markdown 指令**（Agent 需要阅读理解）
- 工具调用只是**能力暴露**（Agent 需要判断何时调用哪个）
- 审查是**元技能**（Agent 需要自我检查）

这意味着**如果一个系统不能阅读 Markdown 文件并做出推理决策，它就无法运行 OpenMontage**。传统的 CI/CD 系统、Python 脚本编排器都无法替代 Agent 的角色。

---

## 7. 集成火山引擎服务

### 7.1 现状：已有集成

OpenMontage 已经在代码库中集成了以下火山引擎/字节跳动服务：

#### ✅ 已集成的工具

| 工具 | 文件 | 能力 | 提供商 |
|------|------|------|--------|
| **Doubao TTS** | `tools/audio/doubao_tts.py` | TTS（中文旁白） | 火山引擎豆包语音 2.0 |
| **Seedance Video (fal.ai)** | `tools/video/seedance_video.py` | 视频生成 | Seedance 2.0 via fal.ai |
| **Seedance Video (Replicate)** | `tools/video/seedance_replicate.py` | 视频生成 | Seedance 2.0 via Replicate |

#### ✅ 已集成的 Layer 3 技能

| 技能 | 文件 |
|------|------|
| Doubao TTS 实现指南 | `.agents/skills/doubao-tts/SKILL.md` |
| Seedance 2.0 提示工程 | `.agents/skills/seedance-2-0/SKILL.md` |
| AI 视频生成通用技能 | `.agents/skills/ai-video-gen/SKILL.md` |

#### ⚠️ 关键发现：Seedance 工具的 API 路径问题

目前项目中的 `seedance_video.py` 和 `seedance_replicate.py` 都是**通过第三方平台**（fal.ai / Replicate）调用 Seedance，**不是直接调用火山方舟 API**。这意味着：
- 需要 `FAL_KEY` 或 `REPLICATE_API_TOKEN`，而不是 `ARK_API_KEY`
- 存在中间商加价
- 你的 `erik-seedance-video-gen` 技能是直接调用方舟 API 的，这更直接

### 7.2 尚缺的火山引擎集成

| 能力 | 现状 |
|------|------|
| **Seedream 图像生成** | ❌ 项目中无此工具 |
| **BigMusic BGM 生成** | ❌ 项目中无此工具 |
| **火山引擎直接 Seedance** | ❌ 仅通过 fal.ai/Replicate |
| **火山引擎 Web 搜索** | ❌ 不在管线中（但你可通过 agent skill 使用） |

### 7.3 你的现有技能与 OpenMontage 的关系

你本机的技能：

| 你的技能 | 类型 | 与 OpenMontage 的关系 |
|----------|------|----------------------|
| `erik-volcengine-tts` | PEP 723 独立脚本 | **可替代**：项目中已有 `doubao_tts` 工具，功能类似但接口不同 |
| `erik-seedance-video-gen` | PEP 723 独立脚本 | **互补**：你的脚本直接调方舟 API（`ARK_API_KEY`），比项目的 fal.ai 路径更直接 |
| `erik-seedream-image-gen` | PEP 723 独立脚本 | **全新能力**：项目中完全没有 Seedream 图像生成工具 |
| `erik-volcengine-bigmusic-bgm` | PEP 723 独立脚本 | **全新能力**：项目中完全没有火山引擎音乐生成工具 |

### 7.4 如何将火山引擎服务集成到 OpenMontage

#### 方案 A：创建 OpenMontage BaseTool（推荐）

按照项目规范，在 `tools/` 下创建继承 `BaseTool` 的工具类。以 Seedream 图像生成为例：

**1. 创建工具文件** `tools/graphics/seedream_image.py`：

```python
from tools.base_tool import BaseTool, ToolResult, ToolRuntime, ToolStability, ToolTier, ToolStatus

class SeedreamImage(BaseTool):
    name = "seedream_image"
    capability = "image_generation"
    provider = "seedream"
    tier = ToolTier.GENERATE
    stability = ToolStability.BETA
    runtime = ToolRuntime.API
    
    dependencies = []
    install_instructions = (
        "Set ARK_API_KEY to your Volcengine Ark API key.\n"
        "Get one at https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey"
    )
    agent_skills = ["seedream-image-gen"]
    
    best_for = [
        "high-quality Chinese-style image generation",
        "storyboard and comic strip generation via sequential grouping",
        "text effects and typography rendering",
        "4K resolution image generation",
    ]
    
    # ... 实现 get_status(), execute(), estimate_cost() ...
```

**2. 创建 Layer 3 技能** `.agents/skills/seedream-image-gen/SKILL.md`：

包含提示工程指南、参数优化、样式参考等。你可以直接复用 `erik-seedream-image-gen` 中的知识。

**3. 自动集成**：无需修改注册表、选择器代码。`image_selector` 会自动发现新的 `seedream_image` 工具。

#### 方案 B：创建 BigMusic BGM 工具

类似地，创建 `tools/audio/volcengine_bgm.py`：

```python
class VolcengineBGM(BaseTool):
    name = "volcengine_bgm"
    capability = "music_generation"
    provider = "volcengine"
    tier = ToolTier.VOICE
    # ...
```

#### 方案 C：创建直接的 Seedance 工具（绕过 fal.ai）

创建 `tools/video/seedance_ark.py`：

```python
class SeedanceArk(BaseTool):
    name = "seedance_ark"
    capability = "video_generation"
    provider = "seedance"
    # 直接调用火山方舟 API
    # ARK_API_KEY 认证
```

### 7.5 集成你的 PEP 723 独立脚本的两种方式

你的 `erik-*` 技能是 PEP 723 脚本（通过 `uv run` 执行），与 OpenMontage 的 BaseTool 模式不同。有两种集成方式：

**方式 1：包装为 BaseTool（推荐，深度集成）**

在 BaseTool 的 `execute()` 方法中使用 `subprocess` 调用你的 PEP 723 脚本：

```python
def execute(self, inputs):
    import subprocess, json
    result = subprocess.run(
        ["uv", "run", "~/.agents/skills/erik-seedream-image-gen/scripts/seedream_image_gen.py",
         "--prompt", inputs["prompt"], ...],
        capture_output=True, text=True
    )
    # 解析输出并返回 ToolResult
```

**方式 2：作为 Agent Skill 直接使用（轻量集成）**

在你的 Agent 对话中，直接通过 Bash 调用你的技能脚本，绕过 OpenMontage 的管线系统。这种方式简单但不能享受自动提供商选择和质量关卡。

### 7.6 环境变量整合

你的技能使用的密钥与 OpenMontage 现有工具不同：

| 你的技能 | 需要的环境变量 | OpenMontage 已有工具 |
|----------|--------------|-------------------|
| `erik-volcengine-tts` | `VOLC_SPEECH_API_KEY` | `DOUBAO_SPEECH_API_KEY` |
| `erik-seedance-video-gen` | `ARK_API_KEY` | `FAL_KEY` (via fal.ai) |
| `erik-seedream-image-gen` | `ARK_API_KEY` | 无 |
| `erik-volcengine-bigmusic-bgm` | `VOLC_ACCESSKEY` + `VOLC_SECRETKEY` | 无 |

建议：在你的 `.env` 中统一配置这些变量的同时，如果是新创建的 BaseTool，可以复用 OpenMontage 的命名惯例（如 `DOUBAO_SPEECH_API_KEY`），或者在工具的 `install_instructions` 中明确说明。

---

## 8. 总结与建议

### 8.1 OpenMontage 的核心创新

1. **Agent-First 架构** — AI Agent 是真正的"导演"，不是辅助工具
2. **完整管线** — 从调研到发布，不只是"prompt to 5s clip"
3. **质量治理** — 工业级的 pre/post 审查、交付承诺校验、幻灯片风险评分
4. **开放生态** — 自动发现工具、评分选择器、零代码添加新提供商
5. **零成本起步** — 无 API 密钥也能制作真实视频（Piper TTS + 免费素材 + Remotion/HyperFrames）

### 8.2 局限性

- **无 GUI** — 只有 CLI + Agent 界面，无时间线编辑器
- **Agent 推理成本** — 每个视频的 Agent Token 费用 $1-$7+
- **延迟** — 60 秒视频端到端需要 10-30 分钟
- **质量天花板** — 输出质量取决于驱动 Agent 的模型能力
- **长视频限制** — 10 分钟以上的叙事尚未最佳优化
- **AGPLv3 许可证** — 强 Copyleft，SaaS 包装需开源修改
- **无帧精确电影级控制** — 仍需要 DaVinci Resolve/Premiere

### 8.3 关于火山引擎集成的行动建议

**优先级排序**：

1. **🔥 高优先：创建 `seedream_image` BaseTool**
   - 这是项目中完全缺失的能力
   - `image_selector` 会自动发现它
   - 你的 `erik-seedream-image-gen` 技能可以直接作为知识来源
   - 预计工作量：1-2 小时

2. **🔥 高优先：创建 `seedance_ark` BaseTool（直接方舟 API）**
   - 绕过 fal.ai/Replicate 的中间商加价
   - 你的 `erik-seedance-video-gen` 技能已有完整实现
   - 预计工作量：1-2 小时

3. **🔶 中优先：创建 `volcengine_bgm` BaseTool**
   - 完善音乐生成能力矩阵
   - 你的 `erik-volcengine-bigmusic-bgm` 已有完整实现
   - 预计工作量：1-2 小时

4. **✅ 已完成：Doubao TTS**
   - 项目已有 `doubao_tts` 工具
   - 与你的 `erik-volcengine-tts` 功能重叠但接口不同
   - 可以直接使用现有的

### 8.4 最终答案

> **OpenMontage 是怎么制作长视频的？**

通过 Agent 驱动的 7 阶段管线：调研（15-25+ 次网络搜索）→ 提案（3+ 方案 + 成本估算）→ 脚本（带时序）→ 场景规划（30-60+ 场景）→ 资产生成（并行 TTS/图像/视频/音乐）→ 编辑（时间线 + 字幕）→ 合成（Remotion/HyperFrames）→ 发布。

长视频的核心技巧是**分章结构**（每章 2-4 分钟）+ **模式转换**（每 45-90 秒）+ **连续音乐床**（低于语音 18-20 dB）+ **批量资产生成** + **7 维度提供商评分自动选择最佳工具**。

> **需要 Claude Code 来驱动吗？**

需要一个能阅读 Markdown 指令并做推理决策的通用 AI Agent，但不限于 Claude Code。支持 Cursor、Copilot、Windsurf、Codex、OpenClaw。即将支持本地 LLM（Ollama/LM Studio）。

> **能集成火山引擎 TTS/视频生成/生图模型吗？**

完全可以。TTS（Doubao）已集成。视频生成（Seedance）已通过 fal.ai 集成，你可以创建直接调方舟 API 的工具。图像生成（Seedream）和音乐（BigMusic）是全新领域，你的现有 PEP 723 技能可以直接作为创建 BaseTool 的知识来源。集成成本低（每个工具 1-2 小时），且注册表会自动发现新工具。

---

## 参考来源

1. [OpenMontage GitHub Repository](https://github.com/calesthio/OpenMontage) — 项目主仓库
2. [OpenMontage AGENT_GUIDE.md](https://github.com/calesthio/OpenMontage/blob/main/AGENT_GUIDE.md) — Agent 操作契约
3. [OpenMontage README.md](https://github.com/calesthio/OpenMontage/blob/main/README.md) — 项目文档
4. [OpenMontage Review on dev.to](https://dev.to/andrew-ooo/openmontage-review-open-source-agentic-video-production-296l) — 社区评测
5. [CSDN: OpenMontage 深度解析](https://blog.csdn.net/weixin_42557537/article/details/160870450) — 架构分析
6. [CSDN: OpenMontage 日增 3400+ Star](https://blog.csdn.net/interpromotion/article/details/162345060) — 社区热度分析
7. [CSDN: OpenMontage 完整教程](https://blog.csdn.net/aidoudoulong/article/details/162296422) — 从安装到出片
8. [AI Toolly: OpenMontage 发布新闻](https://aitoolly.com/ai-news/article/2026-06-27-openmontage-the-worlds-first-open-source-agentic-video-production-system-for-ai-coding-assistants) — 行业报道
9. [SkillsMP: doubao-tts Agent Skill](https://skillsmp.com/ko/skills/calesthio-openmontage-agents-skills-doubao-tts-skill-md) — 豆包 TTS 技能详情
10. 本地代码库探索 — 基于 `/Users/eriklee/code/aigc/OpenMontage` 的完整源码分析
