/**
 * Live eval: sends every sample recording to Sully Transcription, runs the plain-code role
 * detection and risk screen, writes the note with Sully Note Generation (one rewrite at most,
 * as in the app), and grades each step against the answer key in test-data/sessions/<slug>/meta.json.
 *
 * With your Sully keys in .env.local:
 *   npm run eval                     all 8 samples
 *   npm run eval -- --only 01,05     some of them (prefixes)
 *   npm run eval -- --saved          reuse the saved transcript.json (Note Generation only)
 *   npm run eval -- --record-demo    save transcript.json and demo-note.json for demo mode
 *
 * Cost: Transcription $0.30 per audio hour, Note Generation $0.17 per note. 8 samples cost about $2.
 * The same team wrote the scripts and the answer keys, and the voices are synthetic,
 * so this is a smoke test, not validation.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";

const APP = path.resolve(__dirname, "..");
process.chdir(APP);
for (const line of existsSync(".env.local") ? readFileSync(".env.local", "utf8").split("\n") : []) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
}

const DIR = path.join(APP, "test-data/sessions");
const arg = (name: string, def = "") => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? (process.argv[i + 1] ?? "") : def;
};
const ONLY = arg("only").split(",").filter(Boolean);
const SAVED = process.argv.includes("--saved");
const RECORD = process.argv.includes("--record-demo");

type Row = { slug: string; format: string; seconds: number; roles: string; risks: string; note: string; checks: string; noteCalls: number; cost: number; ms: number; notes: string[] };

async function main() {
  const { PRICES } = await import("../lib/config");
  const { blockingIssues } = await import("../lib/checks");
  const { writeNote } = await import("../lib/note");
  const { analyze, wordsFromSully } = await import("../lib/session-build");
  const { transcribeUpload, SullyError } = await import("../lib/sully");
  const { gradeNote, gradeRisks, gradeRoles } = await import("./grade");
  type SampleMeta = import("../lib/samples").SampleMeta;
  type TherapySession = import("../lib/types").TherapySession;

  if (!process.env.SULLY_API_KEY) throw new Error("Add your Sully keys to .env.local first (the eval makes real, billable calls).");
  const slugs = readdirSync(DIR).filter((s) => !ONLY.length || ONLY.some((o) => s.startsWith(o))).sort();
  const rows: Row[] = [];

  for (const slug of slugs) {
    const meta = JSON.parse(readFileSync(path.join(DIR, slug, "meta.json"), "utf8")) as SampleMeta;
    const t0 = Date.now();
    const notes: string[] = [];
    let cost = 0;
    process.stdout.write(`${slug} ... `);
    try {
      // 1. Transcription
      let words;
      let seconds;
      const savedFile = path.join(DIR, slug, "transcript.json");
      if (SAVED && existsSync(savedFile)) {
        ({ words, seconds } = JSON.parse(readFileSync(savedFile, "utf8")));
      } else {
        const audio = readFileSync(path.join(DIR, slug, "audio.mp3"));
        const { result } = await transcribeUpload(audio, `${slug}.mp3`, "audio/mpeg", 300_000);
        words = wordsFromSully(result.result?.channels?.[0]?.words ?? []);
        seconds = words.length ? Math.max(...words.map((w) => w.end ?? 0)) : 0;
        cost += (seconds / 3600) * PRICES.transcriptionPerHour;
        if (RECORD) writeFileSync(savedFile, JSON.stringify({ seconds, words }, null, 1));
      }

      // 2. Plain code: who is who, risk screen
      const { turns, roles, risks } = analyze(words);
      const speakers = new Set(turns.map((t) => t.speaker)).size;
      if (speakers !== 2) notes.push(`Sully found ${speakers} speakers`);
      const rolesOk = gradeRoles(meta, turns, roles);
      const riskFails = gradeRisks(meta, risks);
      notes.push(...riskFails);
      const extra = risks.filter((r) => !meta.expect.risks.some((e) => e.category === r.category && e.status === r.status));
      if (extra.length) notes.push(`also flagged: ${extra.map((r) => `${r.category} ${r.status}`).join(", ")}`);

      // 3. Note Generation + checks (as the app does it, with the answer key's roles if detection failed)
      const now = new Date().toISOString();
      const session = {
        id: slug, createdAt: now, updatedAt: now, demo: false,
        provider: { id: "eval", name: "Eval", credentials: "PsyD", specialty: "Psychotherapy" },
        client: meta.client, format: meta.format, consent: { by: "Eval", at: now }, source: "sample", sourceName: slug, sample: slug,
        seconds, words, turns, roles, risks, previousNote: meta.previousNote, draft: { status: "idle" }, calls: [],
      } as TherapySession;
      const { draft, calls } = await writeNote(session);
      cost += calls.reduce((n, c) => n + (c.cost ?? 0), 0);
      const noteFails = gradeNote(meta, draft.sections);
      notes.push(...noteFails);
      if (draft.firstIssues?.length) notes.push(...draft.firstIssues.map((t) => `first draft${draft.keptFirst ? " (kept)" : " (rewritten)"}: ${t}`));
      const open = blockingIssues(draft.issues);
      if (open.length) notes.push(...open.map((i) => `check: ${i.text}`));
      if (RECORD) writeFileSync(path.join(DIR, slug, "demo-note.json"), JSON.stringify({ note: draft.sections.map((s) => `###### ${s.title}\n\n${s.text}`).join("\n\n") }, null, 2));

      rows.push({
        slug, format: meta.format.toUpperCase(), seconds,
        roles: rolesOk ? (roles.sure ? "pass" : "pass (unsure)") : "FAIL",
        risks: riskFails.length ? "FAIL" : `pass (${risks.length})`,
        note: noteFails.length ? "FAIL" : "pass",
        checks: open.length ? `${open.length} open` : draft.attempts === 1 ? "pass" : "pass after rewrite",
        noteCalls: calls.length, cost, ms: Date.now() - t0, notes,
      });
      console.log(rolesOk && !riskFails.length && !noteFails.length ? "PASS" : "FAIL", notes.length ? `\n   ${notes.join("\n   ")}` : "");
    } catch (err) {
      const msg = err instanceof SullyError ? `${err.appError.title}: ${err.appError.message}` : String(err);
      rows.push({ slug, format: meta.format.toUpperCase(), seconds: 0, roles: "-", risks: "-", note: "ERROR", checks: "-", noteCalls: 0, cost, ms: Date.now() - t0, notes: [msg] });
      console.log("ERROR", msg);
    }
  }

  const when = new Date().toISOString().replace("T", " ").slice(0, 16);
  const pass = rows.filter((r) => r.roles.startsWith("pass") && r.risks.startsWith("pass") && r.note === "pass").length;
  const lines = [
    `# Eval results (${when} UTC)`,
    "",
    `${pass} of ${rows.length} samples passed every step. Total Sully cost $${rows.reduce((n, r) => n + r.cost, 0).toFixed(3)}.`,
    "",
    "| Sample | Format | Audio | Who is who | Risk screen | Note vs answer key | App checks | Note calls | Cost | Time |",
    "|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${r.slug} | ${r.format} | ${Math.round(r.seconds)} s | ${r.roles} | ${r.risks} | ${r.note} | ${r.checks} | ${r.noteCalls} | $${r.cost.toFixed(3)} | ${Math.round(r.ms / 1000)} s |`),
    "",
    "## Notes",
    "",
    ...rows.flatMap((r) => (r.notes.length ? [`**${r.slug}**`, "", ...r.notes.map((n) => `- ${n}`), ""] : [])),
  ];
  mkdirSync(path.join(APP, "eval"), { recursive: true });
  if (!ONLY.length) writeFileSync(path.join(APP, "eval/RESULTS.md"), lines.join("\n"));
  console.log(`\n${pass}/${rows.length} passed. ${ONLY.length ? "" : "Wrote eval/RESULTS.md"}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
