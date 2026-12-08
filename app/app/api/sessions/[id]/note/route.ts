import { NextResponse } from "next/server";
import { requireSessionAccess } from "@/lib/auth";
import { runChecks } from "@/lib/checks";
import { errorResponse, readJsonBody } from "@/lib/http";
import { writeNote } from "@/lib/note";
import { getRules, getTemplates } from "@/lib/rules";
import { sampleDemoNote } from "@/lib/samples";
import { updateSession } from "@/lib/store";
import { SullyError } from "@/lib/sully";
import { labeledTranscript } from "@/lib/transcript";
import type { NoteSection } from "@/lib/types";

export const maxDuration = 120;

/** POST: write the note with Sully Note Generation ($0.17), then run the checks. */
export async function POST(_request: Request, ctx: RouteContext<"/api/sessions/[id]/note">) {
  const access = await requireSessionAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  const s = access.session;
  if (s.signed) return errorResponse({ title: "Already signed", message: "This note is signed." }, 409);
  if (s.draft.status === "running") return errorResponse({ title: "Already writing", message: "Wait for the current note to finish." }, 409);

  await updateSession(s.id, (x) => {
    x.draft = { status: "running", startedAt: new Date().toISOString(), progress: "Sully Note Generation is writing the note", result: x.draft.result };
  });
  try {
    const demoNote = s.demo && s.sample ? await sampleDemoNote(s.sample) : undefined;
    const { draft, calls } = await writeNote(s, demoNote);
    const saved = await updateSession(s.id, (x) => {
      x.draft = { status: "done", startedAt: x.draft.startedAt, finishedAt: new Date().toISOString(), result: draft };
      x.calls.push(...calls);
    });
    return NextResponse.json({ session: saved });
  } catch (err) {
    const appError = err instanceof SullyError ? err.appError : { title: "Could not write the note", message: err instanceof Error ? err.message : String(err) };
    const saved = await updateSession(s.id, (x) => {
      x.draft = { status: "error", startedAt: x.draft.startedAt, finishedAt: new Date().toISOString(), error: appError, result: x.draft.result };
      if (err instanceof SullyError) x.calls.push(err.call);
    });
    return NextResponse.json({ error: appError, session: saved }, { status: 502 });
  }
}

/** PUT {sections: [{key, text}]}: the therapist's edits. The checks run again. */
export async function PUT(request: Request, ctx: RouteContext<"/api/sessions/[id]/note">) {
  const access = await requireSessionAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  const s = access.session;
  if (s.signed) return errorResponse({ title: "Already signed", message: "A signed note cannot be edited." }, 409);
  const current = s.draft.result;
  if (!current) return errorResponse({ title: "No note yet", message: "Write the note first." }, 409);
  const body = await readJsonBody(request);
  const edits = Array.isArray(body?.sections) ? (body.sections as Array<{ key?: unknown; text?: unknown }>) : null;
  if (!edits) return errorResponse({ title: "Check the note", message: "Send the sections to save." });
  const sections: NoteSection[] = current.sections.map((sec) => {
    const e = edits.find((x) => x.key === sec.key);
    if (!e || typeof e.text !== "string") return sec;
    const text = e.text.replace(/\r\n/g, "\n").slice(0, 20_000);
    return text === sec.text ? sec : { ...sec, text, edited: true };
  });
  const { checks, issues } = runChecks(labeledTranscript(s.turns, s.roles), s.risks, sections, getTemplates().formats[s.format], getRules());
  const saved = await updateSession(s.id, (x) => {
    if (x.draft.result) x.draft.result = { ...x.draft.result, sections, checks, issues };
  });
  return NextResponse.json({ session: saved });
}
