# Therapy notes app

The Next.js app for the [Therapy Notes Kit](../README.md).

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Without a Sully key the app runs in **demo mode**: the 8 sample sessions open a saved run (the words Sully Transcription returned, with speakers and timings, and the note Sully wrote), and no Sully request is sent. Recording and uploads need a key.

| Variable | What it does |
|---|---|
| `SULLY_ACCOUNT_ID`, `SULLY_API_KEY` | Your Sully API credentials from [dashboard.api.sully.ai](https://dashboard.api.sully.ai). Leave the key empty for demo mode. |
| `SULLY_API_BASE_URL` | `https://api.sully.ai` |
| `SESSION_SECRET` | Signs the session cookie. Use `openssl rand -hex 32`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The admin account created on first run. |

The note formats (SOAP, DAP, BIRP) and what goes in each section are in [`config/templates.json`](config/templates.json). The risk screen (the words for each risk, the negation words, the yes and no answers, the time-in-the-past words, the figures of speech) and the diagnoses the checks look for are in [`config/risk-rules.json`](config/risk-rules.json). The medicine names are in [`config/medicines.txt`](config/medicines.txt), and the practice name printed on the note is in [`config/clinic.json`](config/clinic.json). All are written for this kit; have a licensed clinician review them.

## Logins

| Role | Default login | Can do |
|---|---|---|
| Admin | `admin@example.com` / `change-me` | Manage therapist accounts, view every session read only (never the private process notes) |
| Therapist | `dr.okafor@example.com` / `change-me` | Record or upload sessions, write and edit notes, review risk items, sign, print |

Change both passwords before anyone else can reach the app.

## Where things are

| Path | What it is |
|---|---|
| `components/session/NewSession.tsx` | Step 1: client, format, last session's note, consent, then a sample, an upload or a recording made in the browser (Safari recordings become WAV first) |
| `app/api/sessions/route.ts` | Sends the recording to Sully Transcription, deletes the job, builds the session |
| `lib/transcript.ts` | Step 2: words to speaker turns, who is the therapist, the "Therapist:" / "Client:" transcript |
| `lib/risk.ts` | Step 3: the plain-code risk screen (endorsed, denied, in the past, check the wording), with the exact words and the time |
| `lib/note.ts` | Step 4: one Sully Note Generation call with the format, the risk items as context and last session's note as a past visit; one rewrite if a check fails |
| `lib/checks.ts` | Step 5: risk items with the same meaning, numbers, medicines, no added diagnoses, sections, homework and next session |
| `components/session/SessionView.tsx` | Steps 2 to 6: the transcript, the risk items to tick, the note, the checks, edits, private process notes, sign, copy, the API calls panel |
| `lib/sully.ts` | The Sully requests (Transcription v2, Note Generation v3) and their cost |
| `app/(print)/print/[id]` | The printable note |
| `test-data/sessions/` | 8 synthetic sessions: the script, the audio (two AI voices), the answer key, and a saved run for demo mode |
| `scripts/make-samples.py` | Makes the sample audio with ElevenLabs voices |
| `scripts/unit.ts` | Offline tests of the risk screen and the checks, and grading of the saved runs (`npm run test:unit`, no keys, $0) |
| `scripts/eval.ts` | The live eval: each sample through Sully Transcription and Note Generation, graded against its answer key |
| `docs-sully/` | The Sully docs pages this app was built from |

## Eval

```bash
npm run eval                     # all 8, about $2; --only 01,05 for some; --saved to reuse saved transcripts
npm run eval -- --record-demo    # also save transcript.json and demo-note.json for demo mode
```

It needs your keys in `.env.local`. Results go to `eval/RESULTS.md`.
