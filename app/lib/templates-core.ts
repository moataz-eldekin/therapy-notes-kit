/** Template and rule shapes. No Node imports: used by the server and the browser. */
import type { FormatKey, RiskCategory } from "./types";

export type FormatSection = { key: string; title: string; instructions: string };
export type Format = { label: string; sections: FormatSection[] };
export type Templates = { rules: string[]; formats: Record<FormatKey, Format> };

export type RiskCategoryRule = { label: string; report?: boolean; questions: string[]; statements: string[] };

/** config/risk-rules.json, plus the medicine list. Passed to the browser so edits re-run the checks there. */
export type Rules = {
  categories: Record<RiskCategory, RiskCategoryRule>;
  negation: string[];
  yes: string[];
  no: string[];
  past: string[];
  idioms: string[];
  diagnoses: string[];
  homework: string[];
  nextSession: string[];
  medicines: string[];
};

export const FORMAT_KEYS: FormatKey[] = ["soap", "dap", "birp"];

export function isFormatKey(v: unknown): v is FormatKey {
  return typeof v === "string" && (FORMAT_KEYS as string[]).includes(v);
}

export const RISK_ORDER: RiskCategory[] = ["suicide", "self_harm", "past_attempt", "harm_others", "abuse", "substance"];
