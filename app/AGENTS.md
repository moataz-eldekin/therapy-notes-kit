# Notes for coding agents

- Read `../README.md` and `README.md` first. The Sully docs this app follows are in `docs-sully/`.
- Every Sully request is billable. Never retry one automatically. A note is one Note Generation call, plus at most one rewrite when a check fails.
- The Sully key never reaches the browser. Recordings go from the browser to this server, then to Sully Transcription, and the job is deleted from Sully when the words come back. The audio is never stored.
- Who is who (`lib/transcript.ts`) and the risk screen (`lib/risk.ts`) are plain code. Never let a model decide whether the client endorsed or denied a risk. A negation before the words is a denial; a figure of speech is "check the wording", never ideation.
- The checks (`lib/checks.ts`) compare the note with the session: risk items with the same meaning, numbers, medicines, no added diagnoses, the sections, homework and the next session. They run in the browser on every edit and on the server.
- Every risk item must be ticked before signing (the sign route enforces it). Abuse or neglect shows a possible mandatory report banner; the app never files or decides a report.
- Private process notes are never part of the note, the copy, the print, or any Sully request. The admin never sees them.
- Sully Transcription failed on AAC (.m4a, .mp4) in our tests. Send WAV, MP3, WebM or FLAC.
- `.env.local` and `data/` hold keys, accounts and sessions. Never commit them.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
