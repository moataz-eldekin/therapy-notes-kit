import { NextResponse } from "next/server";
import { requireSessionAccess } from "@/lib/auth";
import { blockingIssues } from "@/lib/checks";
import { errorResponse, readJsonBody } from "@/lib/http";
import { updateSession } from "@/lib/store";

/**
 * POST {reviewed: string[], acknowledged}: the therapist signs.
 * Every risk item must be ticked as reviewed, and open check problems acknowledged.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/sessions/[id]/sign">) {
  const access = await requireSessionAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  const s = access.session;
  const result = s.draft.result;
  if (!result) return errorResponse({ title: "No note yet", message: "Write the note first." }, 409);
  if (s.signed) return NextResponse.json({ session: s });
  const body = await readJsonBody(request);
  const reviewed = new Set(Array.isArray(body?.reviewed) ? body.reviewed.map(String) : []);
  const missing = s.risks.filter((r) => !reviewed.has(r.id));
  if (missing.length) return errorResponse({ title: "Review every risk item", message: `Tick ${missing.length === 1 ? "the last risk item" : `the ${missing.length} risk items left`} after you read ${missing.length === 1 ? "it" : "them"} against the transcript.` }, 409);
  const open = blockingIssues(result.issues).length + result.issues.filter((i) => i.note).length;
  if (open && body?.acknowledged !== true) return errorResponse({ title: "Read the flagged items", message: `There ${open === 1 ? "is 1 item" : `are ${open} items`} to check. Tick the box to confirm you read them.` }, 409);
  const saved = await updateSession(s.id, (x) => {
    x.signed = { by: `${access.user.name}${x.provider.credentials ? `, ${x.provider.credentials}` : ""}`, at: new Date().toISOString(), risksReviewed: s.risks.length, acknowledgedIssues: open };
  });
  return NextResponse.json({ session: saved });
}
