import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { isDemoMode, MAX_UPLOAD_BYTES, PRICES, TRANSCRIBE_WAIT_MS } from "@/lib/config";
import { errorResponse } from "@/lib/http";
import { getSample, sampleAudio, sampleTranscript } from "@/lib/samples";
import { analyze, wordsFromSully } from "@/lib/session-build";
import { getProvider, saveSession } from "@/lib/store";
import { SullyError, transcribeUpload } from "@/lib/sully";
import { isFormatKey } from "@/lib/templates-core";
import type { ApiCall, FormatKey, TherapySession, Word } from "@/lib/types";

export const maxDuration = 300;

const day = (v: unknown) => {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined;
};

/**
 * POST /api/sessions: a new session (therapists only). Consent is required.
 *   multipart: audio + clientName, dob?, format, previousNote?, consent=yes, source=upload|record
 *        the recording goes to Sully Transcription, then the job is deleted from Sully
 *   JSON {source: "sample", sample, consent, ...}  a sample recording sent to Sully Transcription
 *   JSON {source: "saved", sample, consent}        a sample's saved Transcription result ($0, works in demo mode)
 */
export async function POST(request: Request) {
  const user = await requireApiUser("provider");
  if (user instanceof NextResponse) return user;
  const provider = await getProvider(user.id);
  if (!provider) return errorResponse({ title: "Not allowed", message: "Only therapists can record sessions." }, 403);

  const demo = isDemoMode();
  let fields: Record<string, unknown> = {};
  let words: Word[] = [];
  let seconds = 0;
  let source: TherapySession["source"] = "upload";
  let sourceName = "";
  let sample: string | undefined;
  const calls: ApiCall[] = [];

  const transcribe = async (audio: Buffer, name: string, mime: string) => {
    const { result, calls: made } = await transcribeUpload(audio, name, mime, TRANSCRIBE_WAIT_MS);
    words = wordsFromSully(result.result?.channels?.[0]?.words ?? []);
    seconds = words.length ? Math.max(...words.map((w) => w.end ?? 0)) : 0;
    // The paid call is the create; the cost is by audio length.
    made[0].cost = (seconds / 3600) * PRICES.transcriptionPerHour;
    made[0].audioSeconds = seconds;
    calls.push(...made);
  };

  try {
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) {
      const form = await request.formData();
      fields = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
      if (fields.consent !== "yes") return errorResponse({ title: "Consent needed", message: "Confirm the client agreed to the recording before you send it." });
      const file = form.get("audio");
      if (!file || typeof file === "string" || !file.size) return errorResponse({ title: "No recording", message: "Choose or record the session first." });
      if (file.size > MAX_UPLOAD_BYTES) return errorResponse({ title: "File too large", message: `Recordings can be at most ${MAX_UPLOAD_BYTES / 1024 / 1024} MB.` });
      if (demo) return errorResponse({ title: "Demo mode", message: "Recordings go to Sully Transcription, which needs your keys in .env.local." }, 400);
      source = fields.source === "record" ? "record" : "upload";
      await transcribe(Buffer.from(await file.arrayBuffer()), file.name || "session.webm", file.type);
      sourceName = source === "record" ? "Recorded in the browser" : `Uploaded file: ${file.name.slice(0, 120)}`;
    } else {
      fields = ((await request.json().catch(() => null)) as Record<string, unknown>) ?? {};
      if (fields.consent !== true && fields.consent !== "yes") return errorResponse({ title: "Consent needed", message: "Confirm the client agreed to the recording before you send it." });
      const meta = await getSample(String(fields.sample ?? ""));
      if (!meta) return errorResponse({ title: "Not found", message: "That sample does not exist." }, 404);
      sample = meta.slug;
      fields = { previousNote: meta.previousNote, clientName: meta.client.name, dob: meta.client.dob, format: meta.format, ...fields };
      if (fields.source === "saved") {
        const saved = await sampleTranscript(meta.slug);
        if (!saved) return errorResponse({ title: "Not found", message: "That sample has no saved result yet." }, 404);
        words = saved.words;
        seconds = saved.seconds;
        source = "saved";
        sourceName = `Sample: ${meta.title} (saved Transcription result)`;
      } else {
        if (demo) return errorResponse({ title: "Demo mode", message: "Transcribing needs your Sully keys. Use the saved result instead." }, 400);
        const audio = await sampleAudio(meta.slug);
        if (!audio) return errorResponse({ title: "No recording", message: "This sample has no recording." }, 404);
        await transcribe(audio, `${meta.slug}.mp3`, "audio/mpeg");
        source = "sample";
        sourceName = `Sample: ${meta.title}`;
      }
    }
  } catch (err) {
    if (err instanceof SullyError) return NextResponse.json({ error: err.appError, call: err.call }, { status: 502 });
    return errorResponse({ title: "Could not read the recording", message: err instanceof Error ? err.message : String(err) });
  }

  if (!words.length) return errorResponse({ title: "Nothing heard", message: "Sully did not hear any words in this recording." });
  const name = String(fields.clientName ?? "").trim().slice(0, 120);
  if (!name) return errorResponse({ title: "Check the form", message: "Add the client's name." });
  const format: FormatKey = isFormatKey(fields.format) ? fields.format : "soap";
  const previousNote = String(fields.previousNote ?? "").trim().slice(0, 8_000) || undefined;
  const now = new Date().toISOString();
  const session: TherapySession = {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    demo,
    provider: { id: provider.id, name: provider.name, credentials: provider.credentials, specialty: provider.specialty },
    client: { name, dob: day(fields.dob) },
    format,
    consent: { by: provider.name, at: now },
    source,
    sourceName,
    sample,
    seconds,
    words,
    ...analyze(words),
    previousNote,
    draft: { status: "idle" },
    calls,
  };
  await saveSession(session);
  return NextResponse.json({ id: session.id }, { status: 201 });
}
