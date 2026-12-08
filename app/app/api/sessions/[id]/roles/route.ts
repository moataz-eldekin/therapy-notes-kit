import { NextResponse } from "next/server";
import { requireSessionAccess } from "@/lib/auth";
import { errorResponse, readJsonBody } from "@/lib/http";
import { analyze } from "@/lib/session-build";
import { updateSession } from "@/lib/store";

/** POST {therapist: n}: the therapist corrects who is who. The risk screen runs again and any draft note is cleared. */
export async function POST(request: Request, ctx: RouteContext<"/api/sessions/[id]/roles">) {
  const access = await requireSessionAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  const s = access.session;
  if (s.signed) return errorResponse({ title: "Already signed", message: "A signed session cannot change." }, 409);
  if (s.draft.status === "running") return errorResponse({ title: "Writing the note", message: "Wait for the note to finish." }, 409);
  const body = await readJsonBody(request);
  const therapist = Number(body?.therapist);
  if (!s.roles.speakers.includes(therapist)) return errorResponse({ title: "Check the speaker", message: "That speaker is not in this session." });
  const { roles, risks } = analyze(s.words, therapist);
  const saved = await updateSession(s.id, (x) => {
    x.roles = roles;
    x.risks = risks;
    x.draft = { status: "idle" };
  });
  return NextResponse.json({ session: saved });
}
