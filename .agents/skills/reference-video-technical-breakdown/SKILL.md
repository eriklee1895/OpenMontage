---
name: reference-video-technical-breakdown
description: |
  Use this skill whenever the user provides a reference video URL or local video and asks how it was made, whether it can be replicated, what AI/video tools were likely used, or wants a technical teardown of an AI/video short. This is a project-level OpenMontage skill for turning reference videos into grounded production insight: download/probe, scene-detect, sample frames, identify AI-generation artifacts, classify motion type, infer production pipeline, and produce a reusable replication plan.
---

# Reference Video Technical Breakdown

Analyze a reference video as production evidence, not as vibes.

This skill is for technical teardown: what the video is doing, how it was likely produced, which parts are model generation versus editing, and what a practical replication path would look like.

## Use When

Use this skill when the user asks:

- "Can you watch this video and tell me how it was made?"
- "Break down this AI video."
- "How do I replicate this style?"
- "Is this text-to-video, image-to-video, face swap, or editing?"
- "What tools/pipeline likely produced this?"
- "This viral short is impressive; analyze the technique."

If the user asks to **make a new video inspired by it**, also follow `skills/meta/video-reference-analyst.md` and the matching OpenMontage pipeline rules.

## Required Inputs

Accept either:

- A local video path.
- A URL that can be downloaded or inspected with `yt-dlp`.
- A webpage/social link that redirects to a video.

If the link cannot be downloaded, clearly separate:

- verified observations,
- metadata-only observations,
- inference from common production patterns.

## Workflow

### 1. Acquire Or Verify The Video

Prefer local tools:

```bash
yt-dlp --no-playlist --print '%(title)s\n%(duration)s\n%(webpage_url)s\n%(extractor)s' '<url>'
yt-dlp --no-playlist -f 'best[height<=720]/best' --merge-output-format mp4 -o 'projects/_analysis/<slug>/raw/%(id)s.%(ext)s' '<url>'
```

If OpenMontage's `video_analyzer` is available, use it on the local file after download:

```python
from tools.analysis.video_analyzer import VideoAnalyzer
VideoAnalyzer().execute({
    "source": "projects/_analysis/<slug>/raw/video.mp4",
    "analysis_depth": "standard",
    "max_keyframes": 24,
    "output_dir": "projects/_analysis/<slug>/analysis",
})
```

If URL download fails because Python dependencies are missing, try the `yt-dlp` CLI before giving up.

### 2. Probe Technical Metadata

Collect:

- duration,
- resolution,
- FPS,
- audio presence,
- file size/bitrate,
- platform title and extractor,
- scene count if available.

```bash
ffprobe -v error \
  -show_entries format=duration,size,bit_rate \
  -show_entries stream=index,codec_type,codec_name,width,height,avg_frame_rate \
  -of json input.mp4
```

### 3. Extract Review Frames

Create contact sheets so the user can see what you are discussing.

```bash
ffmpeg -y -framerate 1 -i keyframes/frame_%04d.jpg \
  -vf "scale=320:-2,tile=4x6" -frames:v 1 contact_sheet.jpg
```

For motion checks, sample a few representative 10-20 second spans:

```bash
ffmpeg -y -ss 120 -t 18 -i input.mp4 \
  -vf scale=640:-2 -c:v libx264 -crf 24 -preset veryfast -an clip_mid.mp4

ffmpeg -y -i clip_mid.mp4 \
  -vf "fps=1,scale=240:-2,tile=6x3" -frames:v 1 clip_mid_sheet.jpg
```

### 4. Classify Production Technique

Look for evidence:

| Evidence | Likely Meaning |
|---|---|
| 2-5 second scenes stitched together | AI video clips assembled in edit |
| Same character face shifts across cuts | text/image-to-video with weak identity lock |
| Hands, jersey numbers, badges, signs drift | generated video rather than filmed source |
| Moving camera and moving subjects in most shots | true video generation, not still Ken Burns |
| Mostly static images with push/zoom | still-image animation / edit-only treatment |
| Real faces locked but body/action mismatches | face swap or face reference conditioning |
| Lip movement mismatched to audio | TTS/post-sync or weak lip-sync |
| Repeating watermarks/environment text | source repost or generated text artifacts |

Do not guess "image vs video generation" from a single frame. Use scene count, motion spans, and visual artifacts together.

### 5. Use The Five-Aspect Breakdown

For each shot group, report:

- **Subject:** who/what appears, count, identity consistency, transitions.
- **Subject Motion:** actions in temporal order.
- **Scene:** setting, overlays, props, time of day, dynamics.
- **Spatial Framing:** shot size, subject position, depth, height/angle.
- **Camera:** movement, steadiness, focus, speed, lens feel.

Mark unknowns as `N/A` rather than silently skipping.

### 6. Infer The Production Pipeline

Produce a likely pipeline, with confidence:

```text
Script / beat map
-> character or style references
-> text-to-video or image-to-video clips
-> voice/TTS/music/SFX
-> edit with fast cuts, captions, color grade
-> platform export
```

Distinguish:

- confirmed by frame/video evidence,
- inferred from artifacts,
- speculative.

### 7. Replication Guidance

End with a practical replication plan:

- what to keep from the reference,
- what to change to avoid copying,
- recommended shot duration,
- whether to use video generation, image generation, or source footage,
- what prompts/assets are needed,
- likely failure modes,
- first sample to generate.

## Report Template

Use this structure:

```markdown
**Can I Access It?**
[Yes/no, what was downloaded or inspected.]

**Technical Facts**
- Duration:
- Resolution/FPS:
- Scene count:
- Audio:
- Source title/platform:

**What It Is**
[2-4 sentence summary.]

**How It Was Likely Made**
[Pipeline with confidence labels.]

**Five-Aspect Breakdown**
- Subject:
- Subject Motion:
- Scene:
- Spatial Framing:
- Camera:

**AI/Editing Artifacts**
[Evidence: drift, hands, text, cuts, lip-sync, etc.]

**Replication Plan**
[Concrete production path.]

**Risks / Limits**
[Copyright, likeness, provider limits, missing access.]
```

## Common Pitfalls

- Do not analyze a social video from memory if it can be downloaded.
- Do not assume AI video from a cinematic look alone.
- Do not call a video "face swap" unless there is evidence.
- Do not ignore failed downloads; report the blocker and fall back to metadata/page evidence.
- Do not propose a still-image workflow if the reference clearly uses generated motion clips.

## Example From Prior Run

A XiaoHongShu reference video was downloaded via `yt-dlp` after `video_analyzer` failed because Python `yt_dlp` was missing. The video was about 514.6 seconds, 1280x720, 25fps, with 166 detected scenes. Contact sheets showed football-star likenesses in a Squid-Game-like world, with face/number/hand drift and many 2-5 second clips. The grounded conclusion was: generated video clips plus rapid editing, not traditional filmed footage or a single long generation.
