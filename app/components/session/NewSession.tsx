"use client";

import { FileAudio, LoaderCircle, Mic, Play, Square, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { api, asAppError, postJson } from "@/lib/client";
import { formatSeconds } from "@/lib/format";
import type { Format } from "@/lib/templates-core";
import type { AppError, FormatKey } from "@/lib/types";

export type SampleOption = { slug: string; title: string; format: FormatKey; client: { name: string; dob?: string }; trap: string; previousNote?: string; hasAudio: boolean; hasTranscript: boolean; seconds?: number };

type Source = "sample" | "upload" | "record";

const TRANSCRIPTION_PER_HOUR = 0.3;

/** Decodes a recording and writes it as 16 kHz mono 16-bit WAV. */
async function toWav(blob: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  const decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  void ctx.close();
  const rate = 16000;
  const offline = new OfflineAudioContext(1, Math.ceil(decoded.duration * rate), rate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);
  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i])) * 0x7fff, true);
  return new Blob([buf], { type: "audio/wav" });
}
const NOTE_PRICE = 0.17;

/** The new-session screen: client, format, consent, then a sample, an upload, or a recording made here. */
export function NewSession({ formats, samples, demo }: { formats: Record<FormatKey, Format>; samples: SampleOption[]; demo: boolean }) {
  const router = useRouter();
  const first = samples[0];
  const [source, setSource] = useState<Source>("sample");
  const [sample, setSample] = useState(first?.slug ?? "");
  const [clientName, setClientName] = useState(first?.client.name ?? "");
  const [dob, setDob] = useState(first?.client.dob ?? "");
  const [format, setFormat] = useState<FormatKey>(first?.format ?? "soap");
  const [previousNote, setPreviousNote] = useState(first?.previousNote ?? "");
  const [consent, setConsent] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  // Browser recording
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [level, setLevel] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const stopMeter = useRef<() => void>(() => {});

  const chosen = samples.find((s) => s.slug === sample);

  function pickSample(slug: string) {
    const s = samples.find((x) => x.slug === slug);
    setSample(slug);
    if (!s) return;
    setClientName(s.client.name);
    setDob(s.client.dob ?? "");
    setFormat(s.format);
    setPreviousNote(s.previousNote ?? "");
  }

  useEffect(() => {
    if (!recording) return;
    const started = Date.now();
    const t = setInterval(() => setElapsed((Date.now() - started) / 1000), 250);
    return () => clearInterval(t);
  }, [recording]);

  useEffect(() => () => stopMeter.current(), []);

  function check(): boolean {
    setError(null);
    if (!clientName.trim()) {
      setError({ title: "Add the client", message: "Enter the client's name first." });
      return false;
    }
    if (!consent) {
      setError({ title: "Consent needed", message: "Tick the consent box. Record only when the client has agreed." });
      return false;
    }
    return true;
  }

  async function go(name: string, fn: () => Promise<{ id: string }>) {
    setBusy(name);
    try {
      const { id } = await fn();
      router.push(`/sessions/${id}`);
    } catch (err) {
      setError(asAppError(err));
      setBusy(null);
    }
  }

  const sendSample = (saved: boolean) => {
    if (!check()) return;
    void go(saved ? "saved" : "sample", () => postJson<{ id: string }>("/api/sessions", { source: saved ? "saved" : "sample", sample, clientName, dob: dob || undefined, format, previousNote, consent: true }));
  };

  const sendFile = (blob: Blob, name: string, kind: "upload" | "record") => {
    const form = new FormData();
    form.append("audio", blob, name);
    form.append("source", kind);
    form.append("clientName", clientName);
    if (dob) form.append("dob", dob);
    form.append("format", format);
    form.append("previousNote", previousNote);
    form.append("consent", "yes");
    void go(kind, () => api<{ id: string }>("/api/sessions", { method: "POST", body: form }));
  };

  async function startRecording() {
    if (!check()) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true } });
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      ctx.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const meter = setInterval(() => {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128) / 128);
        setLevel(peak);
      }, 100);
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "";
      const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      chunks.current = [];
      rec.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      rec.onstop = async () => {
        const type = rec.mimeType || "audio/webm";
        const blob = new Blob(chunks.current, { type });
        // Chrome and Firefox record WebM, which Sully Transcription takes. Safari records MP4/AAC,
        // which failed in our tests, so it is turned into a 16 kHz WAV here first.
        if (!type.includes("mp4")) return sendFile(blob, "session.webm", "record");
        try {
          sendFile(await toWav(blob), "session.wav", "record");
        } catch (err) {
          setError(asAppError(err));
        }
      };
      stopMeter.current = () => {
        clearInterval(meter);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
        setLevel(0);
      };
      recorder.current = rec;
      rec.start(1000);
      setElapsed(0);
      setRecording(true);
    } catch (err) {
      const e = asAppError(err);
      setError(/Permission|NotAllowed/i.test(e.message) ? { title: "Microphone blocked", message: "Allow the microphone for this site in the browser, then try again." } : e);
    }
  }

  function stopRecording() {
    stopMeter.current();
    stopMeter.current = () => {};
    setRecording(false);
    recorder.current?.stop();
  }

  const disabled = Boolean(busy) || recording;
  const audioMinutes = chosen?.seconds ? chosen.seconds / 60 : 0;

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[420px_1fr]">
      <div className="flex flex-col gap-5 rounded-[16px] border border-fog bg-paper p-6">
        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-medium">Session audio</span>
          <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Session audio">
            {(
              [
                ["sample", "Sample", Play],
                ["upload", "Upload", Upload],
                ["record", "Record", Mic],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={source === key}
                disabled={disabled}
                onClick={() => {
                  setSource(key);
                  if (key === "sample") pickSample(sample);
                }}
                className={`flex flex-col items-center gap-1 rounded-[16px] border px-2 py-3 text-[14px] ${source === key ? "border-ink bg-cream font-medium" : "border-fog hover:border-silver"}`}
              >
                <Icon aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                {label}
              </button>
            ))}
          </div>
        </div>

        {source === "sample" ? (
          <Field label="Sample session" htmlFor="sample" hint={chosen ? `Tests: ${chosen.trap}` : undefined}>
            <Select id="sample" value={sample} disabled={disabled} onChange={(e) => pickSample(e.target.value)}>
              {samples.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.title}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}
        {source === "sample" && chosen?.hasAudio ? (
          <audio controls preload="none" src={`/api/samples/${chosen.slug}/audio`} className="w-full" aria-label="Play the sample recording" />
        ) : null}

        <Field label="Client name" htmlFor="client">
          <Input id="client" value={clientName} disabled={disabled} onChange={(e) => setClientName(e.target.value)} placeholder="e.g. Jordan Lee" autoComplete="off" />
        </Field>
        <Field label="Date of birth (optional)" htmlFor="dob">
          <Input id="dob" type="date" value={dob} disabled={disabled} onChange={(e) => setDob(e.target.value)} />
        </Field>
        <Field label="Note format" htmlFor="format">
          <Select id="format" value={format} disabled={disabled} onChange={(e) => setFormat(e.target.value as FormatKey)}>
            {(Object.keys(formats) as FormatKey[]).map((k) => (
              <option key={k} value={k}>
                {formats[k].label}: {formats[k].sections.map((s) => s.title).join(", ")}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Last session's note (optional)" htmlFor="previous" hint="Sent to Note Generation as a past visit, so the new note can say what changed.">
          <Textarea id="previous" rows={3} value={previousNote} disabled={disabled} onChange={(e) => setPreviousNote(e.target.value)} />
        </Field>
        {source === "upload" ? (
          <Field label="Recording" htmlFor="file" hint="WAV, MP3, WebM or FLAC, up to 50 MB (convert M4A to MP3 first). Sent to Sully Transcription ($0.30 per audio hour), then deleted from Sully.">
            <Input id="file" type="file" accept="audio/*" disabled={disabled} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
        ) : null}

        <label className="flex items-start gap-3 rounded-[16px] bg-cream p-4 text-[14px]">
          <input type="checkbox" className="mt-1 h-4 w-4" checked={consent} disabled={disabled} onChange={(e) => setConsent(e.target.checked)} />
          <span>The client agreed to this session being recorded and sent to Sully to draft the note. {source === "sample" ? "(Sample: synthetic voices, no real client.)" : ""}</span>
        </label>

        <div className="flex flex-col gap-2">
          {source === "sample" ? (
            <>
              <Button onClick={() => sendSample(false)} disabled={disabled || demo || !chosen?.hasAudio}>
                {busy === "sample" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : <FileAudio aria-hidden className="h-4 w-4" strokeWidth={1.5} />}
                {busy === "sample" ? "Transcribing" : `Transcribe the sample${audioMinutes ? ` ($${((audioMinutes / 60) * TRANSCRIPTION_PER_HOUR).toFixed(3)})` : ""}`}
              </Button>
              {chosen?.hasTranscript ? (
                <Button variant="secondary" onClick={() => sendSample(true)} disabled={disabled}>
                  {busy === "saved" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : null}
                  Open the saved result ($0)
                </Button>
              ) : null}
            </>
          ) : source === "upload" ? (
            <Button onClick={() => (check() && file ? sendFile(file, file.name, "upload") : !file && setError({ title: "No recording", message: "Choose an audio file first." }))} disabled={disabled || demo}>
              {busy === "upload" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : <Upload aria-hidden className="h-4 w-4" strokeWidth={1.5} />}
              {busy === "upload" ? "Transcribing" : "Transcribe and screen"}
            </Button>
          ) : recording ? (
            <Button onClick={stopRecording}>
              <Square aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              Stop and transcribe
            </Button>
          ) : (
            <Button onClick={startRecording} disabled={disabled || demo}>
              {busy === "record" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : <Mic aria-hidden className="h-4 w-4" strokeWidth={1.5} />}
              {busy === "record" ? "Transcribing" : "Start recording"}
            </Button>
          )}
          {source === "record" && (recording || elapsed > 0) ? (
            <div className="flex items-center gap-3 text-[14px] text-graphite">
              <span>{formatSeconds(elapsed)}</span>
              <span className="h-2 flex-1 overflow-hidden rounded-full bg-fog" aria-hidden>
                <span className="block h-full bg-ink transition-[width] duration-100" style={{ width: `${Math.min(100, level * 160)}%` }} />
              </span>
            </div>
          ) : null}
          {demo ? <p className="text-[12px] text-graphite">Demo mode: transcribing needs your Sully keys. The saved sample results work without them.</p> : null}
        </div>
        {error ? <ErrorNotice error={error} /> : null}
      </div>

      <div className="flex flex-col gap-5 rounded-[16px] bg-cream p-6 md:p-8">
        <h2 className="text-[18px] font-medium">What happens next</h2>
        <ol className="flex flex-col gap-4 text-[15px]">
          {[
            ["Sully Transcription", `The recording becomes words with a speaker label on each one. $${TRANSCRIPTION_PER_HOUR.toFixed(2)} per audio hour, so a 50-minute session is about $0.25. The job is deleted from Sully once the words are saved here.`],
            ["Who is who (plain code)", "The speaker who asks the questions and says \"last session\" or \"homework\" is shown as the therapist. You can swap them."],
            ["Risk screen (plain code)", "Every statement about suicide, self-harm, harm to others, abuse, substance use or past attempts is listed with the client's exact words and the time. \"I'm not having any thoughts of hurting myself\" is a denial, not a risk."],
            ["Sully Note Generation", `One call writes the ${formats[format].label} note ($${NOTE_PRICE.toFixed(2)}). The risk items go in with it, quoted.`],
            ["Checks (plain code), then you", "The note is checked against the session: risk items, numbers, medicines, no added diagnoses. You tick each risk item, then sign."],
          ].map(([t, d], i) => (
            <li key={t} className="grid grid-cols-[28px_1fr] gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-paper text-[13px] font-medium">{i + 1}</span>
              <span>
                <span className="font-medium">{t}.</span> <span className="text-graphite">{d}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="text-[13px] text-graphite">The audio is not stored by this app. Private process notes you add later stay out of the note and are never sent to Sully.</p>
      </div>
    </div>
  );
}
