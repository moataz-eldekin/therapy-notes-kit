/** Builds a session from Sully's words: turns, roles, risk screen. Shared by the create route and the eval. */
import { getRules } from "./rules";
import { screenRisks } from "./risk";
import { detectRoles, turnsFromWords } from "./transcript";
import type { Roles, RiskItem, Turn, Word } from "./types";

export function analyze(words: Word[], therapist?: number): { turns: Turn[]; roles: Roles; risks: RiskItem[] } {
  const turns = turnsFromWords(words);
  const detected = detectRoles(turns);
  const roles: Roles =
    therapist === undefined || therapist === detected.therapist
      ? detected
      : { ...detected, therapist, sure: true, swapped: true, how: `You set Speaker ${therapist + 1} as the therapist.` };
  return { turns, roles, risks: screenRisks(turns, roles, getRules()) };
}

/** Sully's word objects to the app's (speaker kept). */
export function wordsFromSully(raw: Array<{ word: string; punctuated_word?: string; start?: number; end?: number; confidence?: number; speaker?: number }>): Word[] {
  return raw.map((w) => ({ w: w.punctuated_word ?? w.word, c: w.confidence, start: w.start, end: w.end, s: w.speaker ?? 0 }));
}
