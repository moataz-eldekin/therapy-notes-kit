/**
 * Writing the note: one Sully Note Generation call with the chosen format (SOAP, DAP or BIRP).
 *   transcript       "Therapist: ..." / "Client: ..." lines
 *   template         the format's sections and rules (config/templates.json)
 *   clinicalContext  contextItems: the plain-code risk findings, quoted verbatim
 *                    pastVisits:   the last session's note, when the therapist pasted it
 * Plain-code checks compare the note with the session. If one fails: one rewrite with the
 * problems listed. Never more (each note is billable). Private process notes are never sent.
 */
import { blockingIssues, runChecks } from "./checks";
import { getRules, getTemplates } from "./rules";
import { risksForNote } from "./risk";
import { demoCall, generateNote, NOTES_PATH, type ClinicalContext, type NoteTemplate } from "./sully";
import type { Format, Rules } from "./templates-core";
import { labeledTranscript } from "./transcript";
import type { ApiCall, NoteDraft, NoteSection, TherapySession } from "./types";

export function noteTemplate(format: Format, rules: string[], problems: string[] = []): NoteTemplate {
  const fix = problems.length ? `\n\nA check of your last draft against the session found these problems. Fix every one:\n${problems.map((p) => `- ${p}`).join("\n")}` : "";
  return { instructions: rules.join(" ") + fix, sections: format.sections.map((s) => ({ title: s.title, instructions: s.instructions })) };
}

export function clinicalContext(s: TherapySession, rules: Rules): ClinicalContext {
  const ctx: ClinicalContext = { contextItems: [{ label: "Risk statements found by plain code (verbatim)", content: risksForNote(s.risks, rules) }] };
  if (s.previousNote?.trim()) ctx.pastVisits = [{ date: "Previous session", content: s.previousNote.trim().slice(0, 8_000) }];
  return ctx;
}

/** Splits the "###### Title" markdown Note Generation returns back into the format's sections. */
export function parseNote(note: string, format: Format): NoteSection[] {
  const parts = note.split(/^#{1,6}\s*(.+?)\s*#*\s*$/m);
  const out: NoteSection[] = [];
  for (let i = 1; i < parts.length; i += 2) {
    const title = parts[i].replace(/\*+/g, "").replace(/:$/, "").trim();
    const body = cleanBody(parts[i + 1] ?? "");
    const match = format.sections.find((k) => k.title.toLowerCase() === title.toLowerCase());
    out.push({ key: match?.key ?? title.toLowerCase().replace(/[^a-z0-9]+/g, "_"), title: match?.title ?? title, text: body });
  }
  const lead = cleanBody(parts[0]);
  if (lead && !out.length) out.push({ key: format.sections[0].key, title: format.sections[0].title, text: lead });
  // Keep the format's order; any extra section Sully added goes last.
  return [...format.sections.map((f) => out.find((s) => s.key === f.key)).filter((s): s is NoteSection => Boolean(s)), ...out.filter((s) => !format.sections.some((f) => f.key === s.key))];
}

function cleanBody(body: string): string {
  return body
    .split("\n")
    .map((l) => l.replace(/^\s*[*•]\s+/, "- ").replace(/\*\*(.+?)\*\*/g, "$1").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export type NoteOutcome = { draft: NoteDraft; calls: ApiCall[] };

/** Writes the note. Throws SullyError on an API failure (the caller saves the recorded call). */
export async function writeNote(s: TherapySession, demoNote?: string): Promise<NoteOutcome> {
  const templates = getTemplates();
  const rules = getRules();
  const format = templates.formats[s.format];
  const transcript = labeledTranscript(s.turns, s.roles);
  const ctx = clinicalContext(s, rules);
  const check = (sections: NoteSection[]) => runChecks(transcript, s.risks, sections, format, rules);

  if (s.demo) {
    // Demo mode: the note saved when the eval ran this sample with real keys.
    const note = demoNote ?? format.sections.map((f) => `###### ${f.title}\n\nNot discussed.`).join("\n\n");
    const sections = parseNote(note, format);
    const call = demoCall("Note Generation (demo)", { transcript, template: noteTemplate(format, templates.rules), clinicalContext: ctx }, { note }, NOTES_PATH);
    return { draft: { sections, ...check(sections), attempts: 1 }, calls: [call] };
  }

  const calls: ApiCall[] = [];
  const first = await generateNote(transcript, noteTemplate(format, templates.rules), ctx, `Note Generation: ${format.label} note`);
  calls.push(first.call);
  const s1 = parseNote(first.note, format);
  const r1 = check(s1);
  const b1 = blockingIssues(r1.issues);
  if (!b1.length) return { draft: { sections: s1, ...r1, attempts: 1 }, calls };

  // One rewrite, with the problems listed. Never more: each note is billable.
  const second = await generateNote(transcript, noteTemplate(format, templates.rules, b1.map((i) => i.text)), ctx, "Note Generation: rewrite after failed checks");
  calls.push(second.call);
  const s2 = parseNote(second.note, format);
  const r2 = check(s2);
  if (blockingIssues(r2.issues).length > b1.length) return { draft: { sections: s1, ...r1, attempts: 2, keptFirst: true, firstIssues: b1.map((i) => i.text) }, calls };
  return { draft: { sections: s2, ...r2, attempts: 2, firstIssues: b1.map((i) => i.text) }, calls };
}
