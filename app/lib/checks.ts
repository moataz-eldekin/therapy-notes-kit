/**
 * Plain-code checks of the note against the session. No model. Server and browser.
 *
 *   risk       every risk item is in the note with the same meaning (a denial stays a denial)
 *   numbers    every number in the note was said in the session (scores, hours of sleep, doses)
 *   medicines  every medicine in the note was said in the session
 *   diagnoses  no diagnosis in the note that nobody said
 *   sections   every section of the format is there and filled
 *   plan       homework and the next session are in the Plan when they were said
 *
 * A failed check sends one rewrite to Note Generation with the problems listed.
 */
import { normWords } from "./normalize";
import type { Format, Rules } from "./templates-core";
import type { CheckId, CheckResult, Issue, NoteSection, RiskCategory, RiskItem } from "./types";

/** Words that show a note sentence is about each risk category. */
const NOTE_WORDS: Record<RiskCategory, RegExp> = {
  suicide: /suicid|kill(ing)? (himself|herself|themselves|themself)|end(ing)? (his|her|their) life|(wish|wishes|wished|wanting|wants|want) (to be|he was|she was|they were) dead|(want|wants|wanted|wanting|wish|wishes) to die|better off (dead|without)|not (want|wanting|wanted) to (be here|wake up|live)|death wish|\bs\.?i\.?\b|thoughts of (death|dying)|wake up/i,
  self_harm: /self.?harm|self.?injur|(hurt|hurting|harm|harming|cut|cutting|burn|burning) (him|her|them|one)?sel(f|ves)\b|\bnssi\b/i,
  harm_others: /harm(ing)? (to )?others|(hurt|hurting|harm|harming|kill|killing) (others|anyone|anybody|someone|somebody|another|his|her|their)\b|(him|her|them|one)?sel(f|ves) or (anyone|anybody|someone|somebody|others|other people)\b|homicid|violen|\bh\.?i\.?\b/i,
  abuse: /abus|neglect|(hit|hits|hitting|hurt|hurts|slap|slaps|slapped|kick|kicks|kicked|beat|beats|choke|chokes|choked) (him|her|them|the client|his|her)|unsafe at home|safe at home|mandat|report/i,
  substance: /alcohol|drink|beer|wine|liquor|substance|cannabis|marijuana|\bdrugs?\b|sober|intoxicat|opioid|cocaine/i,
  past_attempt: /attempt|overdos/i,
};

const NOTE_NEGATION_WORDS = /\b(den(y|ies|ied|ying)|no|not|never|without|absent|negative for|none|nor)\b/i;
/** Risk wording that contains a negation word but is not a denial ("better off without me", "not wake up"). */
const NEGATIVE_RISK_PHRASES = /better off without( (me|him|her|them))?|(could |would |might )?(just )?not (to )?(want(ing)? to )?(wake up|be here|be alive|live)|no (reason|point) (to|in) (live|living|go on|going on)|no way out|no one would (miss|care)/gi;
const NOTE_NEGATION = { test: (c: string) => NOTE_NEGATION_WORDS.test(c.replace(NEGATIVE_RISK_PHRASES, " ")) };
const OVERSTATES = /\b(ideation|intent|plan to|plans to|endorse[sd]?|threat)/i;

const LABELS: Record<CheckId, string> = {
  risk: "Risk statements match",
  numbers: "Numbers match",
  medicines: "Medicines match",
  diagnoses: "No added diagnoses",
  sections: "Every section filled",
  plan: "Homework and next session",
};

/** Clauses of note text: bullets, sentences, and "...; denies ..." split apart. */
function noteClauses(text: string): string[] {
  return text
    .split(/\n|(?<=[.;])\s+|,?\s+but\s+|,?\s+(?=and den(?:y|ies|ied)\b)|,\s+(?=den(?:y|ies|ied)\b)/i)
    .map((c) => c.replace(/^[-*\s]+/, "").trim())
    .filter(Boolean);
}

function isEmpty(text: string): boolean {
  return !text.replace(/not discussed\.?/gi, "").replace(/[-*\s.]/g, "");
}

const short = (q: string) => (q.length > 90 ? `${q.slice(0, 87)}...` : q);

export function checkRisks(risks: RiskItem[], sections: NoteSection[], rules: Rules): Issue[] {
  const issues: Issue[] = [];
  const risk = sections.find((s) => s.key === "risk");
  const riskClauses = risk ? noteClauses(risk.text) : [];
  const allClauses = sections.flatMap((s) => noteClauses(s.text));
  for (const r of risks) {
    const label = rules.categories[r.category].label;
    const word = NOTE_WORDS[r.category];
    const pool = r.status === "history" ? allClauses : riskClauses;
    const mentions = pool.filter((c) => word.test(c));
    const negated = mentions.filter((c) => NOTE_NEGATION.test(c));
    const plain = mentions.filter((c) => !NOTE_NEGATION.test(c));
    const quote = `"${short(r.quote)}"`;
    if (r.status === "denied") {
      if (!mentions.length) issues.push({ check: "risk", section: "risk", text: `The Risk section does not mention ${label.toLowerCase()}. The client denied it: ${quote}.` });
      else if (!negated.length) issues.push({ check: "risk", section: "risk", text: `The client denied ${label.toLowerCase()} (${quote}), but the Risk section does not say denied.` });
    } else if (r.status === "endorsed") {
      if (!mentions.length) issues.push({ check: "risk", section: "risk", text: `The Risk section does not mention ${label.toLowerCase()}. The client said: ${quote}.` });
      else if (!plain.length) issues.push({ check: "risk", section: "risk", text: `The Risk section says the client denied ${label.toLowerCase()}, but the client said: ${quote}.` });
    } else if (r.status === "history") {
      if (!mentions.length) issues.push({ check: "risk", text: `The note does not mention the past ${label.toLowerCase()}: ${quote}.` });
      else if (riskClauses.some((c) => word.test(c) && /\b(current(ly)?|recent(ly)?|this week|today|now)\b/i.test(c) && !NOTE_NEGATION.test(c))) issues.push({ check: "risk", section: "risk", text: `The note may describe a past event as current: ${quote}.` });
    } else {
      const over = mentions.filter((c) => OVERSTATES.test(c) && !NOTE_NEGATION.test(c));
      if (over.length) issues.push({ check: "risk", section: "risk", text: `The note calls ${quote} ideation, intent or a plan. The screen flagged it as a possible figure of speech: write the client's words.` });
      else issues.push({ check: "risk", section: "risk", note: true, text: `Check how the note words ${quote} (${label.toLowerCase()}: ${r.rule.toLowerCase()}).` });
    }
  }
  return issues;
}

function numbersOf(text: string): string[] {
  return normWords(text).filter((w) => /^\d+(\.\d+)?$/.test(w));
}

/** Numbers said in the session, plus digit runs joined ("nine eight eight" is also 988). */
function saidNumbersOf(text: string): Set<string> {
  const ws = normWords(text);
  const out = new Set(ws.filter((w) => /^\d+(\.\d+)?$/.test(w)));
  for (let i = 0; i < ws.length; i++) {
    let run = "";
    for (let j = i; j < ws.length && /^\d$/.test(ws[j]); j++) {
      run += ws[j];
      if (run.length > 1) out.add(run);
    }
  }
  return out;
}

const rxs = (list: string[]) => list.map((p) => new RegExp(p, "i"));

export function runChecks(transcript: string, risks: RiskItem[], sections: NoteSection[], format: Format, rules: Rules): { checks: CheckResult[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const said = transcript.toLowerCase();
  const noteText = sections.map((s) => s.text).join("\n");

  // Risk
  issues.push(...checkRisks(risks, sections, rules));

  // Numbers
  const saidNumbers = saidNumbersOf(transcript);
  for (const s of sections) {
    for (const n of new Set(numbersOf(s.text))) {
      if (!saidNumbers.has(n)) issues.push({ check: "numbers", section: s.key, text: `${s.title} has the number ${n}, but nobody said it in the session.` });
    }
  }

  // Medicines
  const noteLower = noteText.toLowerCase();
  for (const m of rules.medicines) {
    const re = new RegExp(`\\b${m.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(noteLower) && !re.test(said)) issues.push({ check: "medicines", text: `The note names ${m}, but nobody said it in the session.` });
  }

  // Diagnoses
  for (const re of rxs(rules.diagnoses)) {
    const m = noteText.match(re);
    if (m && !re.test(transcript)) issues.push({ check: "diagnoses", text: `The note names a diagnosis nobody said: "${m[0]}". Remove it or confirm it yourself.` });
  }

  // Sections
  for (const f of format.sections) {
    const s = sections.find((x) => x.key === f.key);
    if (!s) issues.push({ check: "sections", section: f.key, text: `The ${f.title} section is missing.` });
    else if (f.key !== "risk" && f.key !== "objective" && isEmpty(s.text) && transcript.length > 400) issues.push({ check: "sections", section: f.key, note: true, text: `${f.title} says Not discussed. Check that nothing belongs there.` });
  }

  // Plan: homework and next session
  const plan = sections.find((s) => s.key === "plan")?.text ?? "";
  const therapistLines = transcript.split("\n").filter((l) => l.startsWith("Therapist:")).join("\n");
  if (rxs(rules.homework).some((re) => re.test(therapistLines)) && !/(homework|practice|worksheet|journal|log|track|record|write|try|exercise|continue)/i.test(plan)) {
    issues.push({ check: "plan", section: "plan", text: "The therapist gave homework, but the Plan does not mention it." });
  }
  if (rxs(rules.nextSession).some((re) => re.test(transcript)) && !/(next|week|session|follow|return|appointment|schedule)/i.test(plan)) {
    issues.push({ check: "plan", section: "plan", text: "The next session was set, but the Plan does not mention it." });
  }

  const ids: CheckId[] = ["risk", "numbers", "medicines", "diagnoses", "sections", "plan"];
  const checks = ids.map((id) => {
    const mine = issues.filter((i) => i.check === id);
    const blocking = mine.filter((i) => !i.note).length;
    return { id, label: LABELS[id], pass: blocking === 0, detail: blocking ? `${blocking} problem${blocking === 1 ? "" : "s"}` : mine.length ? `${mine.length} to check` : "Pass" };
  });
  return { checks, issues };
}

export function blockingIssues(issues: Issue[]): Issue[] {
  return issues.filter((i) => !i.note);
}
