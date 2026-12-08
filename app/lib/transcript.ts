/**
 * From Sully's words to a two-person transcript (plain code, no model):
 *   turnsFromWords  groups consecutive words by Sully's speaker number
 *   detectRoles     guesses which speaker is the therapist from what each one says
 *   labeledTranscript  "Therapist: ..." / "Client: ..." lines, the text sent to Note Generation
 * Pure functions: the server and the browser use them.
 */
import type { Roles, Turn, Word } from "./types";

/** Consecutive words with the same speaker become one turn. */
export function turnsFromWords(words: Word[]): Turn[] {
  const turns: Turn[] = [];
  let cur: { speaker: number; words: Word[] } | null = null;
  const flush = () => {
    if (!cur || !cur.words.length) return;
    const ws = cur.words;
    turns.push({
      id: `t${turns.length + 1}`,
      speaker: cur.speaker,
      start: ws[0].start ?? 0,
      end: ws[ws.length - 1].end ?? ws[0].start ?? 0,
      text: ws.map((w) => w.w).join(" ").replace(/\s+([,.?!;:])/g, "$1"),
    });
  };
  for (const w of words) {
    const s = w.s ?? 0;
    if (!cur || cur.speaker !== s) {
      flush();
      cur = { speaker: s, words: [] };
    }
    cur.words.push(w);
  }
  flush();
  return turns;
}

// Things therapists say far more often than clients. Each match adds a point.
const THERAPIST_CUES = [
  /\?/g,
  /\bhow (have|has|did|do|are|was) (you|things|the week|that)\b/g,
  /\bwhat (brings|would|do you|did you|was that|comes up)\b/g,
  /\b(last|our) (session|time we met)\b/g,
  /\bhomework\b/g,
  /\bon a scale\b/g,
  /\bit sounds like\b/g,
  /\bi'?m hearing\b/g,
  /\b(let'?s|we could|we can) (try|look|talk|work|practice)\b/g,
  /\btell me (more|about)\b/g,
  /\bhow did that (feel|go)\b/g,
  /\bsafety plan\b/g,
  /\bany thoughts of\b/g,
  /\b(see you|our next session|next week)\b/g,
  /\bthat makes sense\b/g,
];
const CLIENT_CUES = [/\bi (feel|felt|have been|'ve been|was|can'?t|keep|just)\b/g, /\bmy (wife|husband|partner|boss|mom|dad|mother|father|kids?|son|daughter|brother|sister|job)\b/g];

function score(text: string, cues: RegExp[]): number {
  const t = text.toLowerCase();
  return cues.reduce((n, re) => n + (t.match(re)?.length ?? 0), 0);
}

/**
 * The therapist is the speaker with the most therapist cues per turn (questions, "last session",
 * "homework", "it sounds like"), minus client cues. "sure" when the gap is clear.
 */
export function detectRoles(turns: Turn[]): Roles {
  const speakers = [...new Set(turns.map((t) => t.speaker))].sort((a, b) => a - b);
  if (speakers.length === 0) return { therapist: 0, how: "No speech was found.", sure: false, speakers };
  if (speakers.length === 1) return { therapist: speakers[0], how: "Sully heard one voice only, so every line is shown as the therapist's. Swap if it was the client.", sure: false, speakers };
  const points = speakers.map((s) => {
    const own = turns.filter((t) => t.speaker === s);
    const text = own.map((t) => t.text).join(" ");
    const words = text.split(/\s+/).length || 1;
    return { s, pts: (score(text, THERAPIST_CUES) - score(text, CLIENT_CUES)) / Math.sqrt(words), questions: (text.match(/\?/g) ?? []).length };
  });
  points.sort((a, b) => b.pts - a.pts);
  const [top, next] = points;
  const sure = top.pts - next.pts > 0.15;
  const how = `Speaker ${top.s + 1} asked ${top.questions} question${top.questions === 1 ? "" : "s"} and used more therapist phrases ("last session", "homework", "it sounds like") than Speaker ${next.s + 1}.`;
  return { therapist: top.s, how: sure ? how : `${how} The gap is small: check and swap if needed.`, sure, speakers };
}

export function roleOf(speaker: number, roles: Roles): "Therapist" | "Client" {
  return speaker === roles.therapist ? "Therapist" : "Client";
}

/** The transcript as Note Generation reads it: one "Therapist:" or "Client:" line per turn. */
export function labeledTranscript(turns: Turn[], roles: Roles): string {
  return turns.map((t) => `${roleOf(t.speaker, roles)}: ${t.text}`).join("\n");
}

export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}
