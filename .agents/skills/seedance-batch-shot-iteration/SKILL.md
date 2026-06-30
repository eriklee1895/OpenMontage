---
name: seedance-batch-shot-iteration
description: |
  Use this skill for Seedance production when generating multiple video shots, validating a concept, running expensive/premium batches, recovering from partial failures, or turning AI-video ideas into an editable rough cut. Trigger whenever the user wants a Seedance short, asks for精品路线/premium route, says cost is not a concern, wants many shots, or needs a practical iteration workflow. This skill focuses on production management: atomic shot design, batch-submit manifests, task IDs, error triage, frame review, rough cuts, and prompt iteration.
---

# Seedance Batch Shot Iteration

When using Seedance for a serious short, do not bet everything on one giant prompt. Generate a batch of atomic shots, review them, then edit the winners.

This skill is about production mechanics: task design, batch submission, review, failure triage, and rough-cut validation.

## Use When

Use this skill when:

- The user wants a Seedance-generated short or cinematic sequence.
- The user says cost is not a concern and wants premium output.
- You need several clips for one story.
- You need to validate a visual style or concept.
- A batch partially failed and you need to recover.
- You have generated clips and need a quick rough cut.

Also read:

- `.agents/skills/seedance-2-0/SKILL.md`
- `.agents/skills/erik-seedance-video-gen/SKILL.md` if using the local Volcengine CLI

## Principle

When cost is not the constraint, complexity still is.

Premium route does **not** mean cramming more characters, actions, and plot into each prompt. It means:

- standard model,
- higher resolution,
- more independent takes,
- better review,
- cleaner edit selection,
- intentional iteration.

## Atomic Shot Design

Each generated shot should validate one main thing:

- one joke,
- one action,
- one transition,
- one environment,
- one emotional beat,
- one visual mechanism.

Avoid:

- 8-10 characters in one prompt,
- multiple location changes in one shot,
- exact text/logo generation,
- dialogue-heavy ensemble scenes,
- trying to complete the whole short in one generation.

Preferred clip length:

- 8-12 seconds for most atomic shots,
- 12-15 seconds for hero shots with buildup,
- 4-6 seconds for inserts or simple transitions.

## Batch Plan

For a first premium validation batch:

- 4-6 shots,
- standard model,
- 1080p,
- 16:9 unless platform requires otherwise,
- native audio on for ambience/SFX,
- no generated spoken dialogue unless the dialogue is the feature being tested.

Create a `shots.json` with one object per shot:

```json
[
  {
    "duration": 12,
    "ratio": "16:9",
    "resolution": "1080p",
    "prompt": "..."
  }
]
```

## Submit With Traceability

Use batch submission so each shot gets its own task id.

```bash
uv run .agents/skills/erik-seedance-video-gen/scripts/generate_seedance_video.py batch-submit \
  --shots-file projects/<project>/artifacts/seedance_shots.json \
  --output-dir projects/<project>/assets/video/seedance_batch \
  --model doubao-seedance-2-0-260128 \
  --duration 12 \
  --ratio 16:9 \
  --resolution 1080p \
  --generate-audio \
  --wait \
  --poll-interval 20 \
  --max-wait 1500
```

Keep:

- `shots.json`,
- `batch_manifest.json`,
- task IDs,
- output files,
- failed task errors.

These are production evidence, not clutter.

## Monitor And Recover

If `--wait` is still running, check task status from another shell:

```bash
uv run .agents/skills/erik-seedance-video-gen/scripts/generate_seedance_video.py list-tasks \
  --task-ids <task_id_1> <task_id_2>
```

For a completed task:

```bash
uv run .agents/skills/erik-seedance-video-gen/scripts/generate_seedance_video.py poll \
  --task-id <task_id> --max-wait 10 --poll-interval 5
```

Do not blindly retry failed prompts unchanged. Diagnose:

- content policy,
- prompt too complex,
- unsupported resolution/model,
- too many characters,
- too much text/logo,
- conflicting camera/lighting,
- queue or timeout.

## Review Frames

Probe every clip:

```bash
ffprobe -v error \
  -show_entries format=duration,size \
  -show_entries stream=codec_type,codec_name,width,height,avg_frame_rate \
  -of json shot.mp4
```

Make review sheets:

```bash
ffmpeg -y -i shot.mp4 \
  -vf "fps=1,scale=320:-2,tile=4x3" \
  -frames:v 1 review_sheet.jpg
```

Assess:

- whether the scene reads without explanation,
- whether motion is coherent,
- whether faces/objects drift,
- whether generated text/logos are unusable,
- whether the shot has a clean edit-in/edit-out,
- whether native audio helps or should be replaced.

## Rough Cut Early

Once you have 3-5 usable clips, make a rough cut before generating more:

```bash
python - <<'PY'
from pathlib import Path
clips = sorted(Path("projects/<project>/assets/video/seedance_batch/<run>").glob("shot-*.mp4"))
Path("projects/<project>/artifacts/concat_list.txt").write_text(
    "".join(f"file '{p.resolve()}'\n" for p in clips),
    encoding="utf-8",
)
PY

ffmpeg -y -f concat -safe 0 \
  -i projects/<project>/artifacts/concat_list.txt \
  -c:v libx264 -crf 18 -preset medium \
  -c:a aac -b:a 192k -movflags +faststart \
  projects/<project>/renders/roughcut.mp4
```

The rough cut tells you whether the concept works as a video, not just as individual pretty clips.

## Iteration Rules

When improving a batch:

1. Keep successful clips.
2. Categorize failed clips.
3. Rewrite only the failed or weak concepts.
4. Change one or two variables at a time.
5. Reduce complexity before increasing prompt detail.
6. Prefer more atomic shots over one denser shot.

Useful rewrite moves:

- split one scene into two clips,
- reduce character count,
- remove generated text/logos,
- turn abstract ideas into physical mechanisms,
- make camera simpler,
- use silhouettes/partial close-ups for large ensembles,
- move explanation to post-production.

## Report Template

After a batch, report:

```markdown
**Batch Result**
- Submitted:
- Succeeded:
- Failed:
- Model/resolution/duration:
- Output directory:

**Best Shots**
- Shot N: why it works

**Failed / Weak Shots**
- Shot N: error or visual issue
- Likely cause:
- Rewrite plan:

**Rough Cut**
[path if created]

**Next Iteration**
[specific prompts or changes]
```

## Quality Checklist

- [ ] Every shot has one primary purpose.
- [ ] Batch output and manifest are saved under the project.
- [ ] Task IDs are available for recovery.
- [ ] Review sheets were generated.
- [ ] Failed prompts were diagnosed before retrying.
- [ ] A rough cut was made before expanding the shot list.
- [ ] The next iteration is based on evidence, not taste alone.

## Worked Example

A 2026 World Cup comedy validation first submitted 5 Seedance shots at standard 1080p. Three succeeded and two failed with public-figure/IP policy errors. The second iteration reduced each shot to 3-4 public figures, made each prompt a single field-based visual joke, and produced 4/4 successful 12-second clips. A 48-second rough cut was then assembled with FFmpeg, revealing which scenes were strongest before more generation.
