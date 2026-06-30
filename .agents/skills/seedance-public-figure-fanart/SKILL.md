---
name: seedance-public-figure-fanart
description: |
  Use this skill when creating Seedance videos that feature real public figures, celebrities, athletes, politicians, founders, musicians, actors, or historically recognizable people in fictional, parody, fan-art, comedy, trailer, or hot-topic scenes. Trigger whenever the user wants public figures to appear in AI video, asks for celebrity/star/athlete likeness, wants a topical short with famous people, or references using web-searched public images as Seedance references. This skill focuses on practical production: avoiding real-face reference upload pitfalls, lowering copyright/sensitive-output failures, designing recognizable-but-fictional fan-art scenes, and structuring Seedance prompts for higher success.
---

# Seedance Public-Figure Fan-Art

Create fictional Seedance scenes involving recognizable public figures while keeping the production stable, clearly fictional, and editable.

This skill does **not** authorize impersonation, misinformation, commercial endorsement, or voice cloning. It teaches a safer production pattern for non-deceptive fan-art, parody, comedy, and cinematic fictional scenes.

## Use When

Use this skill when the user asks for:

- Famous athletes, footballers, actors, musicians, founders, politicians, streamers, or historic figures in an AI video.
- A topical short where viewers should recognize current public figures.
- "Use web search images as Seedance reference images" for real people.
- A parody, fan-art, fictional short, sports comedy, celebrity ensemble, pop-culture mashup, or hot-topic reaction scene.
- A Seedance generation failed with copyright/sensitive-content policy errors around public figures.

Also read the base Seedance skill first:

- `.agents/skills/seedance-2-0/SKILL.md`
- If using the Volcengine CLI workflow: `.agents/skills/erik-seedance-video-gen/SKILL.md`

## Core Principle

Do not make the face do all the work.

For public figures, the stable route is:

**name semantics + general appearance + role in the scene + iconic context + post-production labels**

Instead of:

**uploaded real face reference + many public figures + exact logos/text + fake broadcast/news framing**

The first route gives usable fan-art scenes. The second route frequently fails generation, triggers policy errors, or produces brittle footage that cannot be edited cleanly.

## Safety And Framing Rules

Frame the output as fictional fan-art, parody, or dramatic imagination.

Avoid:

- Fake interviews, press conferences, news reports, real endorsements, or documentary claims.
- Public figures saying real-world claims they did not say.
- Voice cloning or "make them say X" unless the user has authorization and the pipeline explicitly supports it.
- Directly uploading real face photos as Seedance references unless the user supplied authorized material and explicitly approved that path.
- Readable real logos, sponsor marks, jersey text, club crests, or broadcast graphics inside generated video.

Prefer:

- `fictional fan-art scene`
- `not a real event`
- `no fake news broadcast`
- `no interviews`
- `no readable logos`
- `no on-screen text overlays inside the generated clip`
- Add any real explanatory text later in Remotion/HyperFrames/title cards.

## Research Workflow

For topical public-figure shorts, do a light research pass before prompting.

1. Search current hot topics around the event or figure.
2. Extract **visualizable tensions**, not just facts.
3. Convert each hot topic into a physical scene mechanism.

Examples:

| Hot Topic | Visual Mechanism |
|---|---|
| Expanded tournament / new format | glowing arrows, shifting brackets, a confusing path on the pitch |
| Multi-country host event | flags, lighting moods, stadium architecture changes, travel-like transitions |
| Young prodigy hype | younger character casually solving what veterans overthink |
| Veteran final run | soft, knowing reaction beats; legacy figures in partial silhouette |
| Injury comeback | turf/ball gently testing the player, then applauding them |
| Knockout pressure | doorway, tunnel, moving goal, vanishing line, "next round" portal |

Do not rely on generated text to explain the hot topic. Seedance text is unreliable and increases failure risk. Use post-production captions if needed.

## Likeness Strategy

### Prefer Text-Conditioned Fan-Art

Use the public figure's name in the prompt, then describe high-level visible traits:

```text
Kylian Mbappe, recognizable by general hairstyle, athletic build, calm explosive footballer presence
```

Add the fictional framing:

```text
in a fictional comedic fan-art scene, recognizable by general appearance and presence, not a real event
```

This often produces "viewer can infer who it is" likeness without needing a face reference.

### Use Role And Behavior

Recognition improves when each figure has a function:

- Organizer/captain energy
- Veteran icon, calm and amused
- Young prodigy, relaxed and cheeky
- Physical force, too serious for a silly problem
- Tactical genius who quietly sees the answer

This helps the viewer read the character even if the face is imperfect.

### Keep Each Shot Small

For public-figure ensembles:

- Best: 1-3 public figures per shot
- Usually OK: 4 public figures per shot
- Risky: 5-6, especially if all are globally famous
- High failure risk: 8-10 public figures, legacy icons, exact team/logos, or fake broadcast context

If the user wants a large ensemble, use silhouettes, boots, shoulders, partial close-ups, or split the ensemble across multiple shots.

## Seedance Prompt Pattern

Use this pattern for most public-figure scenes:

```text
Premium cinematic [genre], photorealistic 35mm, [setting], [mood],
no fake news broadcast, no interviews, no readable text, no sponsor logos,
no subtitles, no watermark.

Scene: [physical location and event context].
[Public figure A], [B], [C] appear in a fictional [comedy/fan-art/trailer] scene,
recognizable by general hairstyle, build, and presence, not a real event.

First beat: [clear action].
Second beat: [reaction or escalation].
Third beat: [payoff / visual joke / reveal].

Camera: [one or two camera behaviors].
Audio: [ambient/SFX only, unless dialogue is truly needed].
```

Prefer 3-beat structure over dense paragraph plotting. Seedance handles "setup -> escalation -> payoff" better than many simultaneous actions.

## Comedy Pattern

Public-figure comedy works best when the world is silly and the figures stay partly serious.

Good mechanisms:

- The ball behaves like a mischievous character.
- The pitch becomes a confusing user interface.
- The stadium overreacts to a tiny touch.
- A serious superstar solves a big problem with a tiny, gentle move.
- Young prodigy casually solves what legends overthink.

Avoid making the public figure do humiliating, defamatory, or dangerous actions. Keep the joke on the situation.

## Failure Modes And Fixes

| Symptom | Likely Cause | Fix |
|---|---|---|
| `OutputVideoSensitiveContentDetected.PolicyViolation` | Too much public-figure/IP density, legacy icons, fake broadcast/news, logos, exact team marks, or sensitive context | Reduce public figures per shot, remove fake-broadcast framing, remove logos/text, make the scene more abstract/fictional |
| Characters merge or duplicate | Too many famous people in one shot | Split into 2-3 shots; use silhouettes and close-ups |
| Likeness is weak | Prompt relies only on name | Add role, hairstyle, build, posture, iconic sport/action context |
| Scene is pretty but not topical | Hot topic stayed as text or concept | Turn the topic into a physical field mechanism |
| Generated text/logos are garbled | Seedance tried to render text | Move all explanations to post-production titles |
| Comedy does not read | Prompt asks for "funny" but no physical joke | Add a clear visual gag with setup, escalation, payoff |

## Batch Strategy

When cost is not the constraint, do not maximize complexity. Maximize usable takes.

Recommended first batch:

- 4-6 independent shots
- 10-15 seconds each
- standard model
- 1080p
- native ambience/SFX on
- no generated spoken dialogue for the first pass

For Volcengine Seedance CLI:

```bash
uv run .agents/skills/erik-seedance-video-gen/scripts/generate_seedance_video.py batch-submit \
  --shots-file projects/<project>/artifacts/seedance_public_figure_shots.json \
  --output-dir projects/<project>/assets/video/seedance_public_figure \
  --model doubao-seedance-2-0-260128 \
  --duration 12 \
  --ratio 16:9 \
  --resolution 1080p \
  --generate-audio \
  --wait \
  --poll-interval 20 \
  --max-wait 1500
```

If a batch partially fails, treat failures as data:

1. Save the task id, prompt, and error code.
2. Identify whether the prompt had too many public figures, too many exact IP markers, or fake-news framing.
3. Rewrite by reducing character count and turning the hot topic into a more abstract field/stage mechanism.
4. Re-run only the failed concept, not the whole batch.

## Post-Production Strategy

Let Seedance generate motion and atmosphere. Let the composition runtime explain.

Use Remotion/HyperFrames for:

- Title cards that clarify the real hot topic.
- Lower thirds if names need clarity.
- Captions or disclaimers.
- Timing jokes via cuts and sound.
- Removing or covering any garbled generated text.

For video-led public-figure shorts, Remotion is usually the practical first choice because it handles clip assembly, captions, title cards, audio timing, and color overlays cleanly. HyperFrames is a good choice when kinetic typography is the main grammar.

## Worked Example: 2026 World Cup Comedy

During the 2026 World Cup technical validation, the first batch used too much public-figure/IP density:

- 5 submitted
- 3 succeeded
- 2 failed
- Failures involved a VAR scene and a 10-person all-star finale with Messi/Cristiano Ronaldo
- Error: `OutputVideoSensitiveContentDetected.PolicyViolation`

The successful rewrite:

- 4 shots
- 4 succeeded
- 0 failed
- Each shot used 3-4 public figures
- Hot topics became field mechanisms:
  - Round of 32 -> glowing arrows on grass
  - three host countries -> corner flags and lighting changes
  - young-star hype -> prodigy casually solves veteran pressure
  - knockout pressure -> sliding stadium-light doorway

This was more usable than the bigger ensemble because it gave the editor clear, funny, green-field-first scenes.

## Prompt Examples

### Sports Hot-Topic Comedy

```text
Premium cinematic football comedy short, photorealistic 35mm sports film, vibrant green World Cup pitch at night, stadium floodlights, playful tournament energy, no fake news broadcast, no readable text, no sponsor logos, no subtitles, no watermark.

Scene: the tournament format is visualized as tiny glowing arrows painted in the grass around the center circle, like a confusing navigation app. [Public Figure A], [B], [C], and [D] stand on the pitch in a fictional fan-art scene, recognizable by general hairstyle, build, and presence.

First beat: overhead crane shot, the arrows spin around the center circle and point in every direction at once. Second beat: one player tries to organize the route, another cheekily walks the opposite way, the quiet tactical player notices the real path. Final beat: everyone realizes the quiet player was right and jogs after them.

Camera: overhead crane into grass-level tracking, quick comic reaction close-ups. Audio: crowd murmur, soft navigation chimes, boot steps, no dialogue.
```

### Pop-Culture Ensemble Without Overloading

```text
Premium cinematic parody scene, photorealistic 35mm, red-carpet hallway transformed into a surreal stage, clearly fictional fan-art, no fake interview, no readable brand logos, no news graphics.

Three famous actors appear as fictional versions of themselves, recognizable by general appearance, wardrobe style, and presence. The hallway lights behave like a mischievous director, moving the spotlight away whenever someone poses too seriously.

First beat: wide shot, all three stop under separate spotlights. Second beat: the spotlights slide away, forcing them to shuffle awkwardly. Final beat: the least serious actor shrugs, steps into the wrong light, and the hallway applauds.
```

## Quality Checklist

Before generation:

- [ ] The scene is explicitly fictional/fan-art/parody.
- [ ] No fake news, interview, endorsement, or real claim.
- [ ] Public figures per shot are limited.
- [ ] The hot topic is visualized physically.
- [ ] Text/logos are moved to post-production.
- [ ] Prompt has setup, escalation, payoff.
- [ ] Audio is ambience/SFX-first unless dialogue is essential.

After generation:

- [ ] At least one shot has strong topical readability without text.
- [ ] Likeness is sufficient for fan-art recognition, not exact impersonation.
- [ ] No garbled text/logos dominate the frame.
- [ ] Failure prompts are categorized and rewritten instead of retried unchanged.
- [ ] Use the best shots for a rough cut before generating more.
