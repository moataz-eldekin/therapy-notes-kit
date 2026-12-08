import { notFound } from "next/navigation";
import { connection } from "next/server";
import { SessionView } from "@/components/session/SessionView";
import { canView, requirePageUser } from "@/lib/auth";
import { getRules, getTemplates } from "@/lib/rules";
import { getSession } from "@/lib/store";

export default async function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  await connection();
  const user = await requirePageUser();
  const { id } = await params;
  const s = await getSession(id);
  // Another therapist's session looks exactly like a missing one.
  if (!s || !canView(user, s)) notFound();
  const readOnly = s.provider.id !== user.id;
  // The admin never sees a therapist's private process notes.
  const shown = readOnly ? { ...s, processNotes: undefined } : s;
  return <SessionView initial={shown} readOnly={readOnly} format={getTemplates().formats[s.format]} rules={getRules()} />;
}
