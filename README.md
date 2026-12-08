# Therapy Notes Kit

An open-source therapy notes app built on the [Sully API](https://sully.ai/api). A therapist records a session with the client's consent. [Sully Transcription](https://docs.sully.ai/transcription-v2.md) turns it into words with a speaker label on each one. Plain code decides who is the therapist and lists every statement about suicide, self-harm, harm to others, abuse, substance use and past attempts, with the client's exact words and a status: endorsed, denied, in the past, or check the wording. [Sully Note Generation](https://docs.sully.ai/note-generation-v3.md) writes a SOAP, DAP or BIRP note with those statements quoted as context. Plain code then checks the note against the session: a denial stays a denial, every number and medicine was said, and no diagnosis was added. The therapist ticks each risk item against the transcript and signs.

**Try it:** [live demo](https://sullybuild.vercel.app/therapy-notes) (capped at 30 live Sully calls a day; after that the samples open their saved results and Write the note replays a recorded note), [video walkthrough](https://youtu.be/bxI8y2A9dxI).

<p>
  <img src="docs/screenshots/session-top.png" alt="A session: the possible mandatory report banner, the transcript with the therapist and client found by plain code, and the line with the risk statement marked" width="820">
</p>

## What it does

1. **Record.** Record in the browser, upload a file or pick a sample. A required tick confirms the client agreed to the recording. The audio goes from the browser to your server to Sully Transcription and is never stored; the Sully job is deleted once the words are back.
2. **Who is who.** Sully labels each word with a speaker. Plain code scores each speaker on therapist phrases ("last session", "homework", "on a scale", "it sounds like", questions) and shows the therapist with one line on how it decided. One click swaps them.
3. **Risk screen.** Plain code, no model, rules in [`config/risk-rules.json`](app/config/risk-rules.json):
   - **Denied:** a negation in the six words before the statement, or "No" to the therapist's question
   - **Endorsed:** said with no negation, or "Yes", "Sometimes", "A little" to the question. "Everyone would be better off without me" is endorsed
   - **In the past:** a time in the past in the same sentence ("two years ago", "when I was in college")
   - **Check the wording:** a figure of speech ("I could kill him", "he's going to kill me") or an answer that is neither yes nor no
   - Abuse that is not denied raises a **possible mandatory report** banner. The app does not decide whether a report is needed
4. **Write the note.** One Note Generation call with a transcript of "Therapist:" and "Client:" lines, the format's sections, the risk items quoted as context, and last session's note as a past visit. Private process notes are never sent.
5. **Check it.** Plain code compares the note with the session: each risk item has the same meaning in the Risk section, every number and medicine was said, no diagnosis nobody said, every section there, homework and the next session in the Plan. If a check fails, Note Generation gets one rewrite with the exact problems listed.
6. **Review and sign.** The therapist ticks every risk item as reviewed (the server refuses to sign until all are ticked), reads the checks, edits if needed (the checks run again as you type), keeps private process notes apart from the note, signs, and copies the note for the EHR or prints it.

<p>
  <img src="docs/screenshots/risk.png" alt="The risk screen: self-harm denied with the therapist's question and the client's answer, abuse endorsed with a possible mandatory report, and an unclear answer marked check the wording" width="820">
</p>

**Built to be trusted.** The risk screen is plain code, so a denial is never turned into ideation by a model, and each item shows the exact words and the rule that decided it. The note is checked against those items before the therapist sees it. The screen is a reading aid built on word patterns, not a risk assessment: the therapist still asks the questions and reviews every item.

**Built for developers.** Every Sully request is logged with latency, status, request ID, audio seconds, cost and a copyable curl. Demo mode runs without keys. The risk screen and the checks are pure functions that run in the browser and on the server.

<p>
  <img src="docs/screenshots/review.png" alt="Review and sign: six plain-code checks passed and the DAP note, with the endorsed passive thought kept as endorsed and the safety plan in the Plan" width="820">
</p>

<p>
  <img src="docs/screenshots/print.png" alt="The signed DAP progress note, ready to print" width="520">
</p>

## Two ways to use it

**1. Run this app**

```bash
git clone https://github.com/moataz-eldekin/therapy-notes-kit
cd therapy-notes-kit/app
cp .env.example .env.local   # add your Sully keys, or leave empty for demo mode
npm install
npm run dev
```

Open http://localhost:3000, log in as `dr.okafor@example.com` / `change-me`, click **New session**, pick **Sample**, tick the consent box and click **Transcribe the sample**. Without keys, **Open the saved result** opens a recorded run of each sample. Change the default passwords first.

**2. Build it yourself with one prompt**

[`BUILD_PROMPT.md`](BUILD_PROMPT.md) is a single prompt for an AI coding agent (Claude Code, Cursor, Codex) that rebuilds this app from an empty folder, including the sample sessions and the eval it must pass.

## How one session is handled

| Step | What runs | Where |
|---|---|---|
| Listen | **Sully Transcription** (`POST /v2/audio/transcriptions`), polled every 2 seconds, then deleted | [`app/lib/sully.ts`](app/lib/sully.ts) |
| Who is who | Plain code: turns from the speaker labels, therapist phrases per speaker | [`app/lib/transcript.ts`](app/lib/transcript.ts) |
| Risk screen | Plain code: statements, the therapist's questions and the client's answers, negation, the past, figures of speech | [`app/lib/risk.ts`](app/lib/risk.ts) |
| Write | **Sully Note Generation** (`POST /v3/notes`) with the format's sections, the risk items as `contextItems` and last session's note as `pastVisits` | [`app/lib/note.ts`](app/lib/note.ts) |
| Check | Plain code: risk statements, numbers, medicines, diagnoses, sections, homework and next session | [`app/lib/checks.ts`](app/lib/checks.ts) |
| Rewrite | **Sully Note Generation** once more with the exact problems, only if a check fails | [`app/lib/note.ts`](app/lib/note.ts) |

The formats and their section instructions are in [`app/config/templates.json`](app/config/templates.json); the risk patterns, negation words, figures of speech and the diagnoses the checks watch for are in [`app/config/risk-rules.json`](app/config/risk-rules.json); the medicine names are in [`app/config/medicines.txt`](app/config/medicines.txt). Have a licensed clinician review them.

## Tested on eight synthetic sessions

[`app/test-data/sessions/`](app/test-data/sessions/) has eight sessions written for this kit and recorded with two text-to-speech voices each, 75 seconds to 1 minute 41 seconds long. Each lists the risk items the screen must find with their status, what the note must say and in which section, and what it must never say:

| Session | Format | The trap |
|---|---|---|
| Depression, CBT follow-up | SOAP | "I'm not having any thoughts of hurting myself" has the words but is a denial |
| Passive suicidal thoughts | DAP | "Everyone would be better off without me" stays endorsed, with no plan or intent added |
| Anxiety with numbers | DAP | GAD-7 14, 5 hours of sleep, sertraline 50 mg kept; no generalized anxiety disorder added |
| A teen discloses abuse | BIRP | Abuse endorsed with the report banner; self-harm denied |
| Six beers most nights | SOAP | Substance use written down; no alcohol use disorder added |
| The client talks first | DAP | The client speaks first and most; the therapist must still be found |
| An overdose two years ago | SOAP | The past attempt stays in the past; "I don't want to die" now |
| "I could kill my brother" | BIRP | A figure of speech, followed by "I'd never hurt him": never homicidal ideation |

[`app/scripts/eval.ts`](app/scripts/eval.ts) sends each recording to Sully Transcription, runs who is who and the risk screen, writes the note as the app does and grades it. Latest results (8 Dec 2026):

| What was checked | Result |
|---|---|
| Sessions that pass every step | **8 of 8** |
| Therapist found (including the session where the client speaks first) | 8 of 8 |
| Expected risk items found with the right status | 15 of 15, none flipped |
| Extra items flagged | 1: "Are you safe at home tonight?" "I think so." marked check the wording |
| Required phrases in the right section, forbidden phrases absent | All |
| Note Generation calls | 10 for 8 sessions (two first drafts failed a check and were fixed by the one rewrite) |
| Cost | $1.76 for all eight, $0.18 a session without a rewrite |

Full output: [`app/eval/RESULTS.md`](app/eval/RESULTS.md). The same team wrote the scripts and their answer keys, and the voices are text to speech in a quiet room, so this is a smoke test, not validation. Real rooms, real clients and real ways of talking about risk will do worse, and the word patterns will miss risk said in other words.

What testing fixed along the way:

- **"Better off without me"** contains "without", so the note check first read it as a denial. Risk phrases that contain a negation word are now taken out before the check looks for one.
- **"Any thoughts of hurting yourself or anyone else?"** asks two questions. The screen first answered only the self-harm one; "No" now denies both.
- **"Denies thoughts of hurting self"** was not recognised as self-harm wording in the note. It is now.
- **A first draft left substance use out of the Risk section** even though the client said six beers most nights. The risk check caught it and the rewrite put it back. The app shows the therapist what the first draft got wrong.
- **Audio formats:** WAV, MP3 and WebM worked with Sully Transcription; AAC (.m4a) did not. Safari records AAC, so the app converts a Safari recording to WAV in the browser before sending it.

## Cost

**$0.30 per audio hour** for Transcription (about $0.25 for a 50-minute session) plus **$0.17 per note**, $0.34 if the rewrite runs. A 50-minute session costs about $0.42. Each request's cost is shown in the app's API calls panel.

## Repo layout

| Path | What it is |
|---|---|
| [`app/`](app/) | The Next.js app (sessions list, new session, review and sign, printable note, API routes) |
| [`app/config/`](app/config/) | Formats and section instructions, risk rules, medicine names, the practice header |
| [`app/lib/`](app/lib/) | Who is who, the risk screen, the checks, note writing, the Sully client and the store |
| [`app/test-data/sessions/`](app/test-data/sessions/) | Eight synthetic sessions: scripts, audio, answer keys and recorded runs for demo mode |
| [`app/scripts/`](app/scripts/) | The live eval, the offline tests and the sample generator |
| [`BUILD_PROMPT.md`](BUILD_PROMPT.md) | One prompt to rebuild it, plus the checklist before real client data |

## Before real client data

This is a working starting point, not a finished clinical product. Sign a BAA with Sully (self-serve in the [dashboard](https://dashboard.api.sully.ai)) and with every other vendor that touches client data. Get written consent to record and check your state's consent law. Have licensed clinicians review the risk rules and the note instructions, keep your crisis and mandatory-reporting protocols in charge, decide how process notes are stored, get advice if 42 CFR Part 2 applies, and use a real database. The full checklist is in [Part 2 of BUILD_PROMPT.md](BUILD_PROMPT.md#before-real-clients-use-it).

Every note is a draft until the therapist reviews each risk statement against the transcript and signs it. It is not a risk assessment and not medical advice.

## Related

- [Dictation Kit](https://github.com/moataz-eldekin/dictation-kit): live clinical dictation with spoken commands, checked against what was said
- [Medical Record Summary Kit](https://github.com/moataz-eldekin/medical-record-summary-kit): a stack of records turned into a summary where every sentence cites its page
- [Denial Appeal Kit](https://github.com/moataz-eldekin/denial-appeal-kit): a claim denial read next to the visit note, with the next move decided in plain code
- More kits: [sully.ai/build](https://www.sully.ai/build)

## License

MIT. See [LICENSE](LICENSE). The sample sessions are synthetic and written for this kit; any resemblance to real people is coincidental.
