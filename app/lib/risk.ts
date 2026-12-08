/**
 * The risk screen: plain code, no model. It reads every client turn (and each risk question the
 * therapist asked, with the client's answer) and lists each statement about suicide, self-harm,
 * harm to others, abuse or neglect, substance use and past attempts, with the exact words.
 *
 *   endorsed  the client said it, or said yes to the question
 *   denied    a negation before the words ("I'm not having any thoughts of hurting myself"), or a no
 *   history   a time in the past ("two years ago", "when I was in college")
 *   check     a figure of speech ("I could kill my brother") or an unclear answer
 *
 * It is a reading aid for the therapist, never a risk assessment. Every item must be ticked
 * as reviewed before the note can be signed. Pure functions: server and browser.
 */
import type { Rules } from "./templates-core";
import { RISK_ORDER } from "./templates-core";
import type { RiskCategory, RiskItem, RiskStatus, Roles, Turn } from "./types";

const rx = (p: string) => new RegExp(p, "i");
const anyOf = (list: string[]) => rx(`\\b(?:${list.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`);
const anyPattern = (list: string[]) => rx(list.map((p) => `(?:${p})`).join("|"));

export function sentences(text: string): string[] {
  return text.split(/(?<=[.?!])\s+/).map((s) => s.trim()).filter(Boolean);
}

/** Clauses: a negation only reaches to the next comma, semicolon or "but". */
function clauses(sentence: string): string[] {
  return sentence.split(/[;,]|\s(?:but|though|although)\s/i).map((c) => c.trim()).filter(Boolean);
}

const QUESTION_START = /^(do|did|does|have|has|are|is|any|were|was|would|could|how much|how often|ever)\b/i;

function isQuestion(s: string): boolean {
  return s.trim().endsWith("?") || QUESTION_START.test(s.trim());
}

const SEVERITY: Record<RiskStatus, number> = { endorsed: 3, check: 2, history: 1, denied: 0 };

type Compiled = {
  cats: Array<{ key: RiskCategory; questions: RegExp; statements: RegExp[]; report: boolean }>;
  negation: RegExp;
  yes: RegExp;
  no: RegExp;
  past: RegExp;
  idioms: RegExp;
};

function compile(rules: Rules): Compiled {
  return {
    cats: RISK_ORDER.map((key) => {
      const c = rules.categories[key];
      return { key, questions: anyPattern(c.questions), statements: c.statements.map(rx), report: Boolean(c.report) };
    }),
    negation: anyOf(rules.negation),
    yes: rx(`^(?:${rules.yes.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`),
    no: rx(`^(?:${rules.no.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`),
    past: anyPattern(rules.past),
    idioms: anyPattern(rules.idioms),
  };
}

/** Is there a negation in the six words before the match, inside the same clause? */
function negatedBefore(clause: string, index: number, negation: RegExp): boolean {
  const before = clause.slice(0, index).split(/\s+/).slice(-6).join(" ");
  return negation.test(before);
}

function statementStatus(key: RiskCategory, clause: string, sentence: string, index: number, c: Compiled): { status: RiskStatus; rule: string } {
  if (c.idioms.test(clause)) return { status: "check", rule: "Matches a common figure of speech: check what the client meant" };
  if (negatedBefore(clause, index, c.negation)) return { status: "denied", rule: "Negation before the words" };
  if (c.past.test(sentence)) return { status: "history", rule: "Said with a time in the past" };
  if (key === "past_attempt") return { status: "check", rule: "A past attempt with no time said: check when" };
  return { status: "endorsed", rule: "Said by the client" };
}

function answerStatus(answer: string, c: Compiled): RiskStatus {
  const a = answer.trim().toLowerCase().replace(/^(um+|uh+|well|honestly|i mean)[, ]+/, "");
  if (c.no.test(a)) return "denied";
  if (c.yes.test(a)) return "endorsed";
  return "check";
}

export function screenRisks(turns: Turn[], roles: Roles, rules: Rules): RiskItem[] {
  const c = compile(rules);
  const found: RiskItem[] = [];
  const isClient = (t: Turn) => t.speaker !== roles.therapist;

  turns.forEach((turn, i) => {
    if (!isClient(turn)) {
      // A risk question from the therapist: the client's next turn answers it.
      const answerTurn = turns.slice(i + 1).find(isClient);
      if (!answerTurn) return;
      for (const q of sentences(turn.text).filter(isQuestion)) {
        for (const cat of c.cats) {
          if (!cat.questions.test(q)) continue;
          // If the client's answer has its own statement about this, that statement decides.
          if (cat.statements.some((re) => re.test(answerTurn.text))) continue;
          const first = sentences(answerTurn.text)[0] ?? answerTurn.text;
          let status = answerStatus(first, c);
          if (status === "endorsed" && (cat.key === "past_attempt" || c.past.test(answerTurn.text))) status = "history";
          found.push({
            id: "",
            category: cat.key,
            status,
            quote: first,
            question: q,
            turnId: answerTurn.id,
            at: answerTurn.start,
            rule: status === "check" ? "Answer to a risk question was not a clear yes or no" : status === "denied" ? "Said no to the therapist's question" : status === "history" ? "Said yes, about the past" : "Said yes to the therapist's question",
          });
        }
      }
      return;
    }
    for (const s of sentences(turn.text)) {
      for (const cl of clauses(s)) {
        for (const cat of c.cats) {
          for (const re of cat.statements) {
            const m = re.exec(cl);
            if (!m) continue;
            const { status, rule } = statementStatus(cat.key, cl, s, m.index, c);
            found.push({ id: "", category: cat.key, status, quote: s, turnId: turn.id, at: turn.start, rule });
            break;
          }
        }
      }
    }
  });

  // One item per turn and category (the most serious), then one per category and status (the first, with a count).
  const perTurn = new Map<string, RiskItem>();
  for (const f of found) {
    const k = `${f.turnId}|${f.category}`;
    const prev = perTurn.get(k);
    if (!prev || SEVERITY[f.status] > SEVERITY[prev.status]) perTurn.set(k, f);
  }
  const merged = new Map<string, RiskItem>();
  for (const f of [...perTurn.values()].sort((a, b) => a.at - b.at)) {
    const k = `${f.category}|${f.status}`;
    const prev = merged.get(k);
    if (prev) prev.more = (prev.more ?? 0) + 1;
    else merged.set(k, { ...f });
  }
  return [...merged.values()]
    .sort((a, b) => RISK_ORDER.indexOf(a.category) - RISK_ORDER.indexOf(b.category) || SEVERITY[b.status] - SEVERITY[a.status])
    .map((f, n) => ({ ...f, id: `r${n + 1}`, report: f.category === "abuse" && f.status !== "denied" ? true : undefined }));
}

export const STATUS_TEXT: Record<RiskStatus, string> = {
  endorsed: "Endorsed",
  denied: "Denied",
  history: "In the past",
  check: "Check the wording",
};

const NOTE_STATUS: Record<RiskStatus, string> = {
  endorsed: "endorsed by the client",
  denied: "denied by the client",
  history: "in the past, not current",
  check: "unclear or a figure of speech: quote the client's words and do not call it ideation, intent or a plan",
};

/** The findings as Note Generation reads them (a contextItem), quotes verbatim. */
export function risksForNote(items: RiskItem[], rules: Rules): string {
  if (!items.length) return "None found by the plain-code screen. Write Not discussed unless the transcript says otherwise.";
  return items
    .map((r) => `- ${rules.categories[r.category].label}: ${NOTE_STATUS[r.status]}. Client: "${r.quote}"${r.question ? ` (answer to: "${r.question}")` : ""}`)
    .join("\n");
}
