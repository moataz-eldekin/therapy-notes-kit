import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PrintBar } from "@/components/session/PrintBar";
import { canView, requirePageUser } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { formatDate, formatSeconds } from "@/lib/format";
import { getTemplates } from "@/lib/rules";
import { getSession } from "@/lib/store";

/** The note, print-ready (Print, or Save as PDF in the print dialog). Never the private process notes. */
export default async function PrintPage({ params }: PageProps<"/print/[id]">) {
  await connection();
  const user = await requirePageUser();
  const { id } = await params;
  const s = await getSession(id);
  if (!s || !canView(user, s) || !s.draft.result) notFound();
  const note = s.draft.result;
  const clinic = getClinic();
  const label = getTemplates().formats[s.format]?.label ?? "Progress";
  const plain = note.sections.map((x) => `${x.title.toUpperCase()}:\n${x.text}`).join("\n\n");

  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col gap-6 px-6 py-10 print:max-w-none print:px-0 print:py-0">
      <PrintBar text={plain} approved={Boolean(s.signed)} backHref={`/sessions/${s.id}`} />
      {!s.signed ? <p className="rounded-[16px] border border-ink p-4 text-[15px] font-medium">Draft: not signed yet. Do not use this note.</p> : null}
      <section className="flex flex-col gap-3">
        <div className="flex flex-col text-[13px] text-graphite">
          <span className="font-medium text-ink">{clinic.name}</span>
          {[clinic.address, clinic.phone ? `Phone ${clinic.phone}` : null, clinic.fax ? `Fax ${clinic.fax}` : null].filter(Boolean).join(" · ")}
        </div>
        <h1 className="text-[28px] font-medium tracking-[-0.02em]">{label} progress note</h1>
        <dl className="grid grid-cols-[140px_1fr] gap-y-1 text-[14px]">
          <dt className="text-graphite">Client</dt>
          <dd>
            {s.client.name}
            {s.client.dob ? `, born ${s.client.dob}` : ""}
          </dd>
          <dt className="text-graphite">Therapist</dt>
          <dd>
            {s.provider.name}, {s.provider.credentials}
          </dd>
          <dt className="text-graphite">Session</dt>
          <dd>
            {formatDate(s.createdAt)}, {formatSeconds(s.seconds)}
          </dd>
        </dl>
      </section>
      <section className="flex flex-col gap-5 border-t border-ink pt-5 font-serif">
        {note.sections.map((x) => (
          <div key={x.key} className="flex flex-col gap-1">
            <h2 className="font-sans text-[13px] font-semibold tracking-[0.04em] uppercase">{x.title}</h2>
            <p className="text-[16px] leading-relaxed whitespace-pre-line">{x.text}</p>
          </div>
        ))}
      </section>
      <section className="border-t border-fog pt-4 text-[13px] text-graphite">
        {s.signed
          ? `Electronically signed by ${s.signed.by} on ${formatDate(s.signed.at)}. Drafted from a recorded session with the client's consent; the therapist reviewed every risk statement against the transcript before signing.`
          : "Not signed. Drafted from a recorded session; not yet reviewed by the therapist."}
      </section>
    </div>
  );
}
