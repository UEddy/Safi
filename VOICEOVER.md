# Safi: Payment Verification, voiceover

How Eddy makes the narration audio for [VIDEO.md](VIDEO.md) with ElevenLabs text-to-speech, and how the video project uses it. Nothing here has been generated or recorded yet.

## 1. Generate the clips in ElevenLabs

1. Open ElevenLabs > **Text to Speech**. Pick one voice and keep the same voice, model and settings for every clip (write them down below, so a re-take matches).
2. For each block in [NARRATION.md](NARRATION.md), paste **only the Spoken line** of that block (the text after `>`), one block at a time. Never paste the Caption line: the spoken line has the forms text-to-speech reads correctly ("Sah-fee", "A I", "E R P", "U S").
3. Generate, listen, and check the length against the target in the table. If a clip runs more than a second long, regenerate it, or lower the voice's speaking-rate setting slightly; never cut words.
4. Download it as MP3 and save it with the exact file name in the table, in `video/public/vo/` of the video project.

| Block | File name | Starts at | Start frame (30 fps) | Target length | Frames |
|---|---|---|---|---|---|
| 1 | `vo-01.mp3` | 0:00 | 0 | 6 s (new text) | 180 |
| 2 | `vo-02.mp3` | 0:06 | 180 | 14 s (new text, was 13) | 420 |
| 3 | `vo-03.mp3` | 0:20 | 600 | 10 s | 300 |
| 4 | `vo-04.mp3` | 0:30 | 900 | 13 s | 390 |
| 5 | `vo-05.mp3` | 0:43 | 1290 | 20 s | 600 |
| 6 | `vo-06.mp3` | 1:03 | 1890 | 10 s | 300 |
| 7 | `vo-07.mp3` | 1:13 | 2190 | 14 s | 420 |
| 8 | `vo-08.mp3` | 1:27 | 2610 | 9 s | 270 |
| 9 | `vo-09.mp3` | 1:36 | 2880 | 18 s (was 22, then 19) | 540 |
| 10 | `vo-10.mp3` (new text) | 1:54 | 3420 | 14 s (was 13) | 420 |
| 11 | `vo-11.mp3` (new text: drill, or the fallback) | 2:08 | 3840 | 18 s (was 16) | 540 |
| 12 | `vo-12.mp3` | 2:26 | 4380 | 11 s | 330 |
| 13 | `vo-13.mp3` | 2:37 | 4710 | 6 s | 180 |
| 9b (optional) | `vo-09b.mp3` | after shot 9 | shift every later block by 300 frames | 10 s | 300 |

**Clip changes (2026-11-17, the idea-first opening):** `vo-01` and `vo-02` have new text: regenerate both. `vo-09` keeps its words; regenerate it only if it runs over 18 s. Blocks 3 to 9 start 30 frames later; blocks 10 to 13 keep their start frames; the total stays 4,890 frames.

**Clip changes (2026-11-16, the three new-idea beats):** `vo-09` keeps its words; regenerate it only if it runs over 19 s. `vo-10` and `vo-11` have new text: regenerate both, `vo-11` from the drill block or the fallback block, whichever shot 11 uses. Blocks 12 and 13 keep their start frames (4380 and 4710); the total stays 4,890 frames.

Settings used: voice ____ , model ____ , stability ____ , similarity ____ , speed ____ (fill in when generating).

## 2. How Remotion uses them

The video project (not in this repository yet; adding Remotion is a new dependency, so Eddy decides first, CLAUDE.md) renders at 30 frames a second, 1920 x 1080, 163 seconds = 4,890 frames. Each shot is a `<Sequence from={start frame} durationInFrames={frames}>` with the screen recording or card inside, and the clip as `<Audio src={staticFile('vo/vo-NN.mp3')} />` in the same sequence, so a clip starts with its shot and can't drift. The burned-in caption for the shot is the block's **Caption** line from NARRATION.md, shown for the length of the sequence. If a clip is shorter than its shot, the rest of the shot plays without voice; if it is longer, regenerate it (step 3) rather than stretch the shot.

## 3. Attribution on the free plan

If the clips are made on ElevenLabs' free plan, **"Voice: elevenlabs.io"** must appear (Eddy, 2026-11-15):

- on the end card (shot 13), under "Built for Codegeist 2026", in the same small type;
- in the YouTube description, on its own line: `Voice: elevenlabs.io`

On a paid plan, neither line is needed. UNVERIFIED: ElevenLabs' current attribution wording for the free plan; check their terms on the day the clips are made.
