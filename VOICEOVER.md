# Safi: Payment Verification, voiceover

How Eddy makes the narration audio for [VIDEO.md](VIDEO.md) with ElevenLabs text-to-speech, and how the video project uses it. Nothing here has been generated or recorded yet.

## 1. Generate the clips in ElevenLabs

1. Open ElevenLabs > **Text to Speech**. Pick one voice and keep the same voice, model and settings for every clip (write them down below, so a re-take matches).
2. For each block in [NARRATION.md](NARRATION.md), paste **only the Spoken line** of that block (the text after `>`), one block at a time. Never paste the Caption line: the spoken line has the forms text-to-speech reads correctly ("Sah-fee", "A I", "E R P", "U S").
3. Generate, listen, and check the length against the target in the table. If a clip runs more than a second long, regenerate it, or lower the voice's speaking-rate setting slightly; never cut words.
4. Download it as MP3 and save it with the exact file name in the table, in `public/vo/` of the video project (`~/safi-video/public/vo/` in the cloud session).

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

## One sitting (final script, Eddy, 2026-11-21)

All 13 clips were generated on 2026-11-21 (one take, cut into clips; source kept as `public/vo/source/full-2026-11-21-archer.mp3`). Shot 5's line changed afterwards: **regenerate `vo-05.mp3` only**, same voice and settings. Paste exactly the line below (the NARRATION.md Spoken line, final script of 2026-11-21).

| File | Must be at most | Words | Paste this |
|---|---|---|---|
| `vo-01.mp3` | 6 s | 12 | A payment control that releases money only on what has been verified. |
| `vo-02.mp3` | 14 s | 29 | Your supplier emails new bank details. Emails like that cost U S victims over three billion dollars last year. Spotting the fake fails when the real mailbox was hacked. |
| `vo-03.mp3` | 10 s | 21 | Sah-fee is for accounts payable and payroll teams in Jira Service Management, and the finance lead who answers for each payment. |
| `vo-04.mp3` | 13 s | 26 | Here is that request, arriving through the service desk portal. Within a minute, Sah-fee puts the payee on hold. Nothing in the request can lift it. |
| `vo-05.mp3` | 20 s | 39 | The attacker changed the phone number less than two weeks ago, too. Sah-fee only offers a number that has been on file for two weeks. The planted one can't be called. And every number it shows is logged first. |
| `vo-06.mp3` | 10 s | 15 | I record the call. The person who calls can't approve, so two other people must. |
| `vo-07.mp3` | 14 s, ideally done by 12 s (the record cut starts at 12 s); draft 8 clip 10.9 s | 34 | Can my A I teammate approve it for me? Sah-fee says no: an agent counts as the person it acts for, and never takes a deciding role. And that refusal is on the record. |
| `vo-08.mp3` | 9 s | 13 | Two other people approve. Four different people, so Sah-fee writes the verified account. |
| `vo-09.mp3` | 18 s | 36 | Then the insider. They change the account in the E R P, export the payment file, and change it back. Sah-fee checks every line against verified accounts. This one pays an account Sah-fee never verified. Blocked. |
| `vo-10.mp3` | 14 s ("Logged as acting for me" lands on the record cut at 12 s) | 30 | Other A I agents can ask Sah-fee first. This payment agent from Rovo Studio calls Sah-fee's M C P tool. Do not pay: account mismatch. Logged as acting for me. |
| `vo-11.mp3` | 18 s | 34 | Now a drill. Someone edits one ledger entry. Sah-fee's check catches it, and freezes every release by itself. Unfreezing takes two admins. Here a demo admin gives the first, and I give the second. |
| `vo-12.mp3` | 11 s | 22 | What we don't stop: a deepfake on the number on file, four people working together, or money sent outside a checked run. |
| `vo-13.mp3` | 6 s | 11 | Sah-fee. Every change verified, every person and agent on the record. |

- **Letters:** the lines spell out "A I", "U S", "E R P" and "M C P" so the voice says them as letters.
- `vo-11` is the drill line, which shot 11 uses (`src/shots.js`); the fallback line in NARRATION.md was not reworded. `vo-09b` (optional shot 9b): "Even Jira’s own status button can’t approve a payment run. Only Sah-fee’s screen can."

Settings used: voice ____ , model ____ , stability ____ , similarity ____ , speed ____ (fill in when generating).

## 2. How Remotion uses them

The video project (not in this repository yet; adding Remotion is a new dependency, so Eddy decides first, CLAUDE.md) renders at 30 frames a second, 1920 x 1080, 163 seconds = 4,890 frames. Each shot is a `<Sequence from={start frame} durationInFrames={frames}>` with the screen recording or card inside, and the clip as `<Audio src={staticFile('vo/vo-NN.mp3')} />` in the same sequence, so a clip starts with its shot and can't drift. The burned-in caption for the shot is the block's **Caption** line from NARRATION.md, shown for the length of the sequence. If a clip is shorter than its shot, the rest of the shot plays without voice; if it is longer, regenerate it (step 3) rather than stretch the shot.

## 3. Attribution on the free plan

If the clips are made on ElevenLabs' free plan, **"Voice: elevenlabs.io"** must appear (Eddy, 2026-11-15):

- on the end card (shot 13), under "Built for Codegeist 2026", in the same small type;
- in the YouTube description, on its own line: `Voice: elevenlabs.io`

On a paid plan, neither line is needed. **Decision (Eddy, 2026-11-22): the clips are on a paid plan, so the end card and the YouTube description carry no ElevenLabs credit.** UNVERIFIED: ElevenLabs' current attribution wording for the free plan; check their terms on the day the clips are made.
