// Shared types used by the server and the browser.

export type Credential = "PhD" | "PsyD" | "LCSW" | "LPC" | "LMFT" | "MD" | "NP" | "Other";

/** admin manages accounts; provider = a therapist who records sessions, reviews and signs notes. */
export type Role = "admin" | "provider";

export type ProviderProfile = {
  credentials: Credential;
  specialty: string;
  npi?: string;
};

/** A logged-in account as the app sees it (never includes the password hash). */
export type User = {
  id: string;
  role: Role;
  email: string;
  name: string;
  createdAt: string;
} & Partial<ProviderProfile>;

/** A therapist account: a user with a profile. */
export type Provider = User & ProviderProfile & { role: "provider" };

/** What is saved in data/accounts.json. */
export type StoredAccount = User & { passwordHash: string };

/** A friendly error that is safe to show in the UI. */
export type AppError = {
  title: string;
  message: string;
  status?: number | null;
  code?: string;
  requestId?: string;
};

/** One request made to Sully, recorded for the developer panel. */
export type ApiCall = {
  id: string;
  label: string;
  method: string;
  path: string;
  requestHeaders: Record<string, string>;
  requestBody?: string; // truncated for display
  status: number | null;
  ok: boolean;
  latencyMs: number;
  requestId?: string;
  responsePreview?: string;
  error?: string;
  curl: string;
  demo: boolean;
  note?: string;
  usage?: { promptTokens: number; completionTokens: number };
  /** What this call cost in US dollars, from the Sully price list. */
  cost?: number;
  /** Seconds of audio, for Streaming and Transcription. */
  audioSeconds?: number;
  at: string;
};

// ---------- Therapy session ----------

export type FormatKey = "soap" | "dap" | "birp";

/** One word as Sully heard it. c = confidence 0-1, s = Sully's speaker number. */
export type Word = { w: string; c?: number; start?: number; end?: number; s?: number };

/** A run of words by one speaker. */
export type Turn = { id: string; speaker: number; start: number; end: number; text: string };

/** Which Sully speaker number is the therapist, and how the app decided. */
export type Roles = { therapist: number; how: string; sure: boolean; speakers: number[]; swapped?: boolean };

export type RiskCategory = "suicide" | "self_harm" | "harm_others" | "abuse" | "substance" | "past_attempt";
/**
 * endorsed: the client said yes. denied: the client said no. history: in the past, not now.
 * check: the words matched but the meaning is unclear (a figure of speech, a question with no clear answer).
 */
export type RiskStatus = "endorsed" | "denied" | "history" | "check";

/** One risk statement found by plain code, with the exact words and where they are. */
export type RiskItem = {
  id: string;
  category: RiskCategory;
  status: RiskStatus;
  /** The client's words (and the therapist's question when the answer was yes or no). */
  quote: string;
  question?: string;
  turnId: string;
  at: number;
  /** Which rule matched, in plain words. */
  rule: string;
  /** Abuse or neglect disclosed: may need a mandatory report. */
  report?: boolean;
  /** The same finding said again later in the session (not listed twice). */
  more?: number;
};

export type NoteSection = { key: string; title: string; text: string; edited?: boolean };

export type CheckId = "risk" | "numbers" | "medicines" | "diagnoses" | "sections" | "plan";
export type Issue = {
  check: CheckId;
  text: string;
  section?: string;
  /** Notes for the therapist to read; they do not trigger a rewrite. */
  note?: boolean;
};
export type CheckResult = { id: CheckId; label: string; pass: boolean; detail: string };

export type NoteDraft = {
  sections: NoteSection[];
  checks: CheckResult[];
  issues: Issue[];
  /** 1 = first try passed, 2 = after the one rewrite. */
  attempts: number;
  /** When a rewrite still failed and the first draft had fewer problems, the first draft is kept. */
  keptFirst?: boolean;
  /** The blocking problems the checks found in the first draft, when it was rewritten. */
  firstIssues?: string[];
};

export type Step<T> = {
  status: "idle" | "running" | "done" | "error";
  startedAt?: string;
  finishedAt?: string;
  progress?: string;
  result?: T;
  error?: AppError;
};

export type TherapySession = {
  id: string;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
  provider: Pick<Provider, "id" | "name" | "credentials" | "specialty">;
  client: { name: string; dob?: string };
  format: FormatKey;
  /** The therapist confirmed the client agreed to the recording. Required. */
  consent: { by: string; at: string };
  /** sample = a sample recording, upload = a file, record = recorded in the browser, saved = a sample's saved result ($0). */
  source: "sample" | "upload" | "record" | "saved";
  sourceName: string;
  sample?: string;
  /** Seconds of audio Sully heard. */
  seconds: number;
  words: Word[];
  turns: Turn[];
  roles: Roles;
  risks: RiskItem[];
  /** The last session's note, sent to Note Generation as a past visit. */
  previousNote?: string;
  draft: Step<NoteDraft>;
  /** Private process notes: never in the note, the copy, the print or any Sully request. */
  processNotes?: string;
  signed?: { by: string; at: string; risksReviewed: number; acknowledgedIssues: number };
  calls: ApiCall[];
};
