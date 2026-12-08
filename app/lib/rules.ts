/**
 * Plain-code configuration the practice can edit: note formats, the risk screen, medicine names.
 * Pure shapes live in lib/templates-core.ts so the browser can use them too.
 */
import { readFileSync } from "node:fs";
import { MEDICINES_FILE, RISK_RULES_FILE, TEMPLATES_FILE } from "./config";
import type { Rules, Templates } from "./templates-core";

export function getTemplates(): Templates {
  return JSON.parse(readFileSync(TEMPLATES_FILE, "utf8")) as Templates;
}

export function getRules(): Rules {
  const raw = JSON.parse(readFileSync(RISK_RULES_FILE, "utf8")) as Omit<Rules, "medicines"> & { _readme?: string };
  delete raw._readme;
  const medicines = readFileSync(MEDICINES_FILE, "utf8")
    .split("\n")
    .map((l) => l.trim().toLowerCase())
    .filter((l) => l && !l.startsWith("#"));
  return { ...raw, medicines };
}
