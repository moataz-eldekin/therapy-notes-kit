import { NextResponse } from "next/server";
import { requireSessionAccess } from "@/lib/auth";
import { errorResponse, readJsonBody } from "@/lib/http";
import { deleteSession, updateSession } from "@/lib/store";

export async function GET(_request: Request, ctx: RouteContext<"/api/sessions/[id]">) {
  const access = await requireSessionAccess((await ctx.params).id);
  if (access instanceof NextResponse) return access;
  return NextResponse.json({ session: access.session });
}

/** PATCH {processNotes}: the therapist's private process notes. Kept apart from the note; never sent to Sully. */
export async function PATCH(request: Request, ctx: RouteContext<"/api/sessions/[id]">) {
  const access = await requireSessionAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  const body = await readJsonBody(request);
  if (typeof body?.processNotes !== "string") return errorResponse({ title: "Check the notes", message: "Send processNotes as text." });
  const text = body.processNotes.replace(/\r\n/g, "\n").slice(0, 20_000);
  const saved = await updateSession(access.session.id, (x) => {
    x.processNotes = text || undefined;
  });
  return NextResponse.json({ session: saved });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/sessions/[id]">) {
  const access = await requireSessionAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  await deleteSession(access.session.id);
  return new NextResponse(null, { status: 204 });
}
