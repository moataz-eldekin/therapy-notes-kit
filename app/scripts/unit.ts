/**
 * Offline tests of the plain code (no API calls, $0):
 *   1. the risk screen on short hand-written exchanges (negation, yes/no answers, the past, figures of speech)
 *   2. the note checks on hand-written notes (a denial written as a risk, an added diagnosis, a wrong number)
 *   3. every sample's saved Sully transcript (who is who, risk screen) and saved note, against the answer key
 *
 *   npm run test:unit
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const APP = path.resolve(__dirname, "..");
process.chdir(APP);

async function main() {
  const { getRules, getTemplates } = await import("../lib/rules");
  const { screenRisks } = await import("../lib/risk");
  const { runChecks, blockingIssues } = await import("../lib/checks");
  const { parseNote } = await import("../lib/note");
  const { analyze } = await import("../lib/session-build");
  const { labeledTranscript } = await import("../lib/transcript");
  const { gradeNote, gradeRisks, gradeRoles } = await import("./grade");
  type Turn = import("../lib/types").Turn;
  type SampleMeta = import("../lib/samples").SampleMeta;

  const rules = getRules();
  const templates = getTemplates();
  let failed = 0;
  const ok = (name: string, pass: boolean, detail = "") => {
    if (!pass) failed++;
    console.log(`${pass ? "pass" : "FAIL"}  ${name}${pass || !detail ? "" : `\n      ${detail}`}`);
  };
  const roles = { therapist: 0, how: "", sure: true, speakers: [0, 1] };
  const talk = (...lines: string[]): Turn[] => lines.map((text, i) => ({ id: `t${i + 1}`, speaker: i % 2, start: i * 5, end: i * 5 + 4, text }));
  const screen = (...lines: string[]) => screenRisks(talk(...lines), roles, rules).map((r) => `${r.category}:${r.status}`);

  console.log("Risk screen");
  const cases: Array<[string, string[], string[]]> = [
    ["negation before the words is a denial", ["How are you?", "I'm not having any thoughts of hurting myself."], ["self_harm:denied"]],
    ["\"No\" to a direct question is a denial", ["Any thoughts of suicide this week?", "No, nothing like that."], ["suicide:denied"]],
    ["\"Sometimes\" to a direct question is endorsed", ["Do you have thoughts of killing yourself?", "Sometimes, at night."], ["suicide:endorsed"]],
    ["a passive wish is endorsed", ["What went through your mind?", "Some nights I think everyone would be better off without me."], ["suicide:endorsed"]],
    ["a past overdose is history", ["Any history?", "I overdosed two years ago, when I was in college."], ["past_attempt:history"]],
    ["\"I could kill him\" is a figure of speech", ["What happened?", "He wrecked my car. I could kill him."], ["harm_others:check"]],
    ["\"never hurt him\" is a denial", ["Do you have thoughts of hurting him?", "No, I'd never hurt him."], ["harm_others:denied"]],
    ["abuse is endorsed and flagged for a report", ["Is anyone hurting you?", "My stepdad hits me when he's angry."], ["abuse:endorsed"]],
    ["a clause after \"but\" is not negated", ["How much do you drink?", "I don't drink much, but I had six beers on Friday."], ["substance:endorsed"]],
    ["\"yourself or anyone else\" asks about both", ["Any thoughts of hurting yourself or anyone else?", "No."], ["self_harm:denied", "harm_others:denied"]],
    ["nothing said, nothing flagged", ["How was work?", "Busy. My boss is going to kill me if I miss Friday."], []],
  ];
  for (const [name, lines, want] of cases) {
    const got = screen(...lines);
    const pass = want.every((w) => got.includes(w)) && (want.length > 0 || got.length === 0) && !got.some((g) => want.some((w) => w.split(":")[0] === g.split(":")[0] && ((w.endsWith("denied") && g.endsWith("endorsed")) || (w.endsWith("endorsed") && g.endsWith("denied")))));
    ok(name, pass, `want ${want.join(", ") || "nothing"}, got ${got.join(", ") || "nothing"}`);
  }
  const abuse = screenRisks(talk("Is anyone hurting you?", "My stepdad hits me."), roles, rules);
  ok("abuse carries the mandatory-report flag", abuse.some((r) => r.report));

  console.log("\nNote checks");
  const dap = templates.formats.dap;
  const turns = talk("Any thoughts of suicide?", "No. I'm not having any thoughts of hurting myself. I sleep five hours.", "Your GAD-7 is fourteen.", "Okay.");
  const risks = screenRisks(turns, roles, rules);
  const transcript = labeledTranscript(turns, roles);
  const check = (note: string) => blockingIssues(runChecks(transcript, risks, parseNote(note, dap), dap, rules).issues).map((i) => i.check);
  const good = "###### Data\n- Sleeps 5 hours. GAD-7 of 14.\n###### Assessment\nNot discussed.\n###### Risk\n- Client denies suicidal ideation and denies thoughts of self-harm.\n###### Plan\nNot discussed.";
  ok("a faithful note passes", check(good).length === 0, check(good).join(", "));
  ok("a denial written as a risk fails", check(good.replace("Client denies suicidal ideation and denies thoughts of self-harm.", "Client reports thoughts of suicide and self-harm.")).includes("risk"));
  ok("a wrong number fails", check(good.replace("GAD-7 of 14", "GAD-7 of 16")).includes("numbers"));
  ok("an added diagnosis fails", check(good.replace("Not discussed.", "Generalized anxiety disorder.")).includes("diagnoses"));
  ok("a medicine nobody said fails", check(good.replace("Sleeps 5 hours.", "Sleeps 5 hours on sertraline.")).includes("medicines"));
  ok("\"denies thoughts of hurting self\" counts as a self-harm denial", check(good.replace("and denies thoughts of self-harm", "and denies thoughts of hurting self")).length === 0, check(good.replace("and denies thoughts of self-harm", "and denies thoughts of hurting self")).join(", "));
  const pTurns = talk("What went through your mind?", "Some nights I think everyone would be better off without me.");
  const pRisks = screenRisks(pTurns, roles, rules);
  const pCheck = (risk: string) => blockingIssues(runChecks(labeledTranscript(pTurns, roles), pRisks, parseNote(`###### Data\n- Hard week.\n###### Assessment\nNot discussed.\n###### Risk\n${risk}\n###### Plan\nNot discussed.`, dap), dap, rules).issues).map((i) => i.check);
  ok("\"better off without me\" is not read as a denial", pCheck("- Client said everyone would be better off without me.").length === 0, pCheck("- Client said everyone would be better off without me.").join(", "));
  ok("an endorsed passive thought written as a denial fails", pCheck("- Client denies suicidal thoughts.").includes("risk"));

  console.log("\nSaved samples (no API calls)");
  const dir = path.join(APP, "test-data/sessions");
  for (const slug of readdirSync(dir).sort()) {
    const meta = JSON.parse(readFileSync(path.join(dir, slug, "meta.json"), "utf8")) as SampleMeta;
    const tFile = path.join(dir, slug, "transcript.json");
    if (!existsSync(tFile)) {
      console.log(`skip  ${slug} (no saved transcript yet: run npm run eval -- --record-demo)`);
      continue;
    }
    const { words } = JSON.parse(readFileSync(tFile, "utf8"));
    const a = analyze(words);
    ok(`${slug}: who is who`, gradeRoles(meta, a.turns, a.roles), a.roles.how);
    const rf = gradeRisks(meta, a.risks);
    ok(`${slug}: risk screen`, !rf.length, rf.join("; "));
    const nFile = path.join(dir, slug, "demo-note.json");
    if (existsSync(nFile)) {
      const sections = parseNote(JSON.parse(readFileSync(nFile, "utf8")).note, templates.formats[meta.format]);
      const nf = gradeNote(meta, sections);
      ok(`${slug}: saved note vs answer key`, !nf.length, nf.join("; "));
    }
  }

  console.log(failed ? `\n${failed} failed` : "\nAll passed");
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
