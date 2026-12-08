# Kit 13 API probe notes (Dec 8 2026, our account)

Probe audio: a 5-turn therapy exchange made with two ElevenLabs voices (Matilda as the therapist, Chris as the client), joined with ffmpeg.

## Transcription v2 (upload)
- Speakers come back on every word with no extra parameter: `words[].speaker` (0, 1) and `speaker_confidence`. On the two-voice probe every word had the right speaker, therapist 0 and client 1. The first voice heard is speaker 0.
- File formats: WAV (16 kHz and 44.1 kHz) and MP3 from ffmpeg completed. An ffmpeg AAC `.m4a` and an AAC `.mp4` both came back `failed`. WebM/Opus (what Chrome's MediaRecorder makes) completed. Safari records MP4/AAC, so the app turns a Safari recording into WAV in the browser first.
- 101 s of audio took about 8 s. Numbers stay as Sully hears them: "fourteen" came back "14", "PHQ-9" came back "PHQ-nine".

## Note Generation v3
- `{transcript, template, clinicalContext: {contextItems: [{label, content}], pastVisits: [{date, content}]}}` is accepted. 3.1 s, 21,265 input / 306 output tokens for the probe.
- With "Therapist:" / "Client:" lines and the risk findings as a contextItem, the denial stayed a denial ("Client denies thoughts of hurting himself"), the numbers were kept, and an empty Plan was written "Not discussed".
- Headings come back as `###### Title`.
