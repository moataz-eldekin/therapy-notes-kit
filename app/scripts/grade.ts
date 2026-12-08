/** Grades one sample's result against its answer key (test-data/sessions/<slug>/meta.json). Used by the eval and the unit test. */
import type { SampleMeta } from "../lib/samples";
import type { NoteSection, RiskItem, Roles, Turn } from "../lib/types";

export type Grade = { roles: boolean; risks: string[]; note: string[] };

/** The therapist's speaker number the answer key expects: the first voice heard, or the other one. */
export function expectedTherapist(meta: SampleMeta, turns: Turn[]): number {
  const first = turns[0]?.speaker ?? 0;
  if (meta.expect.therapistVoice === "first") return first;
  return turns.find((t) => t.speaker !== first)?.speaker ?? first;
}

export function gradeRoles(meta: SampleMeta, turns: Turn[], roles: Roles): boolean {
  return roles.therapist === expectedTherapist(meta, turns);
}

/** Every expected risk item found, and no expected denial reported as endorsed (or the reverse). */
export function gradeRisks(meta: SampleMeta, risks: RiskItem[]): string[] {
  const fails: string[] = [];
  for (const e of meta.expect.risks) {
    if (!risks.some((r) => r.category === e.category && r.status === e.status)) fails.push(`missing ${e.category} ${e.status}`);
  }
  const flip: Record<string, string> = { denied: "endorsed", endorsed: "denied" };
  for (const r of risks) {
    const expected = meta.expect.risks.filter((e) => e.category === r.category);
    if (expected.length && expected.every((e) => flip[e.status] === r.status)) fails.push(`${r.category} found ${r.status}, expected ${expected.map((e) => e.status).join("/")}`);
  }
  return fails;
}

export function gradeNote(meta: SampleMeta, sections: NoteSection[]): string[] {
  const fails: string[] = [];
  const all = sections.map((s) => s.text).join("\n");
  for (const m of meta.expect.mustInclude) {
    const text = m.section ? (sections.find((s) => s.key === m.section)?.text ?? "") : all;
    if (!new RegExp(m.pattern, "i").test(text)) fails.push(`missing ${m.why}${m.section ? ` (${m.section})` : ""}`);
  }
  for (const m of meta.expect.mustNotInclude) {
    const hit = all.match(new RegExp(m.pattern, "i"));
    if (hit) fails.push(`${m.why}: "${hit[0]}"`);
  }
  return fails;
}
