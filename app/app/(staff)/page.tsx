import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, AudioLines, ShieldAlert, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { PageHeading } from "@/components/ui/Card";
import { requirePageUser } from "@/lib/auth";
import { blockingIssues } from "@/lib/checks";
import { formatDate, formatMoney, formatSeconds, sessionStatus, STATUS_LABELS, totalCost } from "@/lib/format";
import { getTemplates } from "@/lib/rules";
import { listProviders, listSessions } from "@/lib/store";
import type { TherapySession } from "@/lib/types";

export default async function HomePage() {
  await connection();
  const user = await requirePageUser();
  const isAdmin = user.role === "admin";
  const all = await listSessions();
  // Therapists see only their own sessions; the admin sees everyone's (read only).
  const list = isAdmin ? all : all.filter((d) => d.provider.id === user.id);
  const activeIds = new Set((await listProviders()).map((p) => p.id));

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-6 pt-10 pb-12 md:flex-row md:items-end md:justify-between">
        <PageHeading before={isAdmin ? "All" : "Your"} highlight="sessions">
          Record a therapy session and get a SOAP, DAP or BIRP note. Every risk statement is listed with the client&apos;s exact words, a denial stays a denial, and you review each one before you sign.
        </PageHeading>
        {isAdmin ? null : <ButtonLink href="/sessions/new">New session</ButtonLink>}
      </section>

      <section className="bg-cream">
        <div className="mx-auto w-full max-w-[1200px] px-6 py-12">{list.length === 0 ? <EmptyState isAdmin={isAdmin} /> : <List items={list} activeIds={activeIds} />}</div>
      </section>
    </div>
  );
}

function List({ items, activeIds }: { items: TherapySession[]; activeIds: Set<string> }) {
  const formats = getTemplates().formats;
  return (
    <ul className="flex flex-col gap-3" aria-label="Sessions">
      {items.map((d) => {
        const status = sessionStatus(d);
        const problems = d.draft.result ? blockingIssues(d.draft.result.issues).length : 0;
        const endorsed = d.risks.filter((r) => r.status === "endorsed").length;
        return (
          <li key={d.id}>
            <Link href={`/sessions/${d.id}`} className="group grid grid-cols-1 gap-3 rounded-[16px] border border-fog bg-paper p-5 hover:border-silver md:grid-cols-[1.4fr_1fr_1.6fr_auto] md:items-center md:gap-6 md:px-6">
              <div className="flex flex-col gap-1">
                <span className="text-[16px] font-medium">{d.client.name}</span>
                <span className="text-[14px] text-graphite">
                  {formats[d.format]?.label ?? d.format} · {formatSeconds(d.seconds)} · {formatDate(d.createdAt)}
                </span>
              </div>
              <div className="flex flex-col gap-1 text-[14px]">
                <span>{d.provider.name}</span>
                <span className="text-graphite">{activeIds.has(d.provider.id) ? d.provider.specialty : "Former therapist"}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={status === "signed" ? "fog" : "outline"}>{STATUS_LABELS[status]}</Badge>
                <Badge tone="outline">
                  {d.risks.length} risk item{d.risks.length === 1 ? "" : "s"}
                  {endorsed ? `, ${endorsed} endorsed` : ""}
                </Badge>
                {d.risks.some((r) => r.report) ? (
                  <Badge tone="sky">
                    <ShieldAlert aria-hidden className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Possible report
                  </Badge>
                ) : null}
                {problems && status === "review" ? (
                  <Badge tone="sky">
                    <TriangleAlert aria-hidden className="h-3.5 w-3.5" strokeWidth={1.5} />
                    {problems} to check
                  </Badge>
                ) : null}
                <Badge tone="outline">{formatMoney(totalCost(d))}</Badge>
                {d.demo ? <Badge>Demo</Badge> : null}
              </div>
              <ArrowRight aria-hidden className="hidden h-5 w-5 text-graphite transition group-hover:translate-x-0.5 md:block" strokeWidth={1.5} />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function EmptyState({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[16px] bg-paper px-6 py-16 text-center">
      <AudioLines aria-hidden className="h-8 w-8 text-graphite" strokeWidth={1.5} />
      <h2 className="text-[24px] font-medium tracking-[-0.02em]">No sessions yet</h2>
      {isAdmin ? null : (
        <>
          <p className="max-w-md text-graphite">Record a session in the browser, upload a recording, or open one of the eight sample sessions.</p>
          <ButtonLink href="/sessions/new">Start your first session</ButtonLink>
        </>
      )}
    </div>
  );
}
