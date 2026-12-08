/**
 * Sample sessions shipped with the kit (test-data/sessions/<slug>/):
 *   meta.json        client, format, the trap it tests, and the answer key for the eval
 *   script.json      who says what (two synthetic voices; no real client)
 *   audio.mp3        the recording
 *   transcript.json  what Sully Transcription returned when the eval ran it (demo mode, $0)
 *   demo-note.json   the note from that run (demo mode)
 */
import { promises as fs } from "node:fs";
import path from "node:path";
import { TEST_DATA_DIR } from "./config";
import type { FormatKey, RiskCategory, RiskStatus, Word } from "./types";

export type SampleMeta = {
  slug: string;
  title: string;
  format: FormatKey;
  client: { name: string; dob?: string };
  trap: string;
  /** The last session's note, sent as a past visit. */
  previousNote?: string;
  /** Answer key */
  expect: {
    /** Which voice in the recording is the therapist. */
    therapistVoice: "first" | "second";
    risks: Array<{ category: RiskCategory; status: RiskStatus }>;
    /** Regexes that must match the note (in a section when given). */
    mustInclude: Array<{ pattern: string; section?: string; why: string }>;
    /** Regexes that must not match the note. */
    mustNotInclude: Array<{ pattern: string; why: string }>;
  };
};

export type SampleSummary = SampleMeta & { hasAudio: boolean; hasTranscript: boolean; seconds?: number };

const DIR = path.join(TEST_DATA_DIR, "sessions");
const SAFE = /^[a-z0-9-]+$/;

export async function listSamples(): Promise<SampleSummary[]> {
  let slugs: string[] = [];
  try {
    slugs = (await fs.readdir(DIR)).filter((s) => SAFE.test(s)).sort();
  } catch {
    return [];
  }
  const out: SampleSummary[] = [];
  for (const slug of slugs) {
    const meta = await readJson<SampleMeta>(path.join(DIR, slug, "meta.json"));
    if (!meta) continue;
    const saved = await readJson<{ seconds?: number }>(path.join(DIR, slug, "transcript.json"));
    const hasAudio = await fs.stat(path.join(DIR, slug, "audio.mp3")).then(() => true, () => false);
    out.push({ ...meta, slug, hasAudio, hasTranscript: Boolean(saved), seconds: saved?.seconds });
  }
  return out;
}

export async function getSample(slug: string): Promise<SampleMeta | undefined> {
  if (!SAFE.test(slug)) return undefined;
  const meta = await readJson<SampleMeta>(path.join(DIR, slug, "meta.json"));
  return meta ? { ...meta, slug } : undefined;
}

export async function sampleAudio(slug: string): Promise<Buffer | undefined> {
  if (!SAFE.test(slug)) return undefined;
  return fs.readFile(path.join(DIR, slug, "audio.mp3")).catch(() => undefined);
}

export async function sampleTranscript(slug: string): Promise<{ words: Word[]; seconds: number } | undefined> {
  if (!SAFE.test(slug)) return undefined;
  return readJson(path.join(DIR, slug, "transcript.json"));
}

export async function sampleDemoNote(slug: string): Promise<string | undefined> {
  if (!SAFE.test(slug)) return undefined;
  return (await readJson<{ note: string }>(path.join(DIR, slug, "demo-note.json")))?.note;
}

async function readJson<T>(file: string): Promise<T | undefined> {
  try {
    return JSON.parse(await fs.readFile(file, "utf8")) as T;
  } catch {
    return undefined;
  }
}
