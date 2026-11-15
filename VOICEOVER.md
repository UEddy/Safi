# Safi: Payment Verification, voiceover

How Eddy makes the narration audio for [VIDEO.md](VIDEO.md) with ElevenLabs text-to-speech, and how the video project uses it. Nothing here has been generated or recorded yet.

## 1. Generate the clips in ElevenLabs

1. Open ElevenLabs > **Text to Speech**. Pick one voice and keep the same voice, model and settings for every clip (write them down below, so a re-take matches).
2. For each block in [NARRATION.md](NARRATION.md), paste **only the Spoken line** of that block (the text after `>`), one block at a time. Never paste the Caption line: the spoken line has the forms text-to-speech reads correctly ("Sah-fee", "A I", "E R P", "U S").
3. Generate, listen, and check the length against the target in the table. If a clip runs more than a second long, regenerate it, or lower the voice's speaking-rate setting slightly; never cut words.
4. Download it as MP3 and save it with the exact file name in the table, in `video/public/vo/` of the video project.

| Block | File name | Starts at | Start frame (30 fps) | Target length | Frames |
|---|---|---|---|---|---|
| 1 | `vo-01.mp3` | 0:00 | 0 | 6 s | 180 |
| 2 | `vo-02.mp3` | 0:06 | 180 | 13 s | 390 |
| 3 | `vo-03.mp3` | 0:19 | 570 | 10 s | 300 |
| 4 | `vo-04.mp3` | 0:29 | 870 | 13 s | 390 |
| 5 | `vo-05.mp3` | 0:42 | 1260 | 20 s | 600 |
| 6 | `vo-06.mp3` | 1:02 | 1860 | 10 s | 300 |
| 7 | `vo-07.mp3` | 1:12 | 2160 | 14 s | 420 |
| 8 | `vo-08.mp3` | 1:26 | 2580 | 9 s | 270 |
| 9 | `vo-09.mp3` | 1:35 | 2850 | 22 s | 660 |
| 10 | `vo-10.mp3` | 1:57 | 3510 | 13 s | 390 |
| 11 | `vo-11.mp3` | 2:10 | 3900 | 16 s | 480 |
| 12 | `vo-12.mp3` | 2:26 | 4380 | 11 s | 330 |
| 13 | `vo-13.mp3` | 2:37 | 4710 | 6 s | 180 |
| 9b (optional) | `vo-09b.mp3` | after shot 9 | shift every later block by 300 frames | 10 s | 300 |

Settings used: voice ____ , model ____ , stability ____ , similarity ____ , speed ____ (fill in when generating).

## 2. How Remotion uses them

The video project (not in this repository yet; adding Remotion is a new dependency, so Eddy decides first, CLAUDE.md) renders at 30 frames a second, 1920 x 1080, 163 seconds = 4,890 frames. Each shot is a `<Sequence from={start frame} durationInFrames={frames}>` with the screen recording or card inside, and the clip as `<Audio src={staticFile('vo/vo-NN.mp3')} />` in the same sequence, so a clip starts with its shot and can't drift. The burned-in caption for the shot is the block's **Caption** line from NARRATION.md, shown for the length of the sequence. If a clip is shorter than its shot, the rest of the shot plays without voice; if it is longer, regenerate it (step 3) rather than stretch the shot.

## 3. Attribution on the free plan

If the clips are made on ElevenLabs' free plan, **"Voice: elevenlabs.io"** must appear (Eddy, 2026-11-15):

- on the end card (shot 13), under "Built for Codegeist 2026", in the same small type;
- in the YouTube description, on its own line: `Voice: elevenlabs.io`

On a paid plan, neither line is needed. UNVERIFIED: ElevenLabs' current attribution wording for the free plan; check their terms on the day the clips are made.
