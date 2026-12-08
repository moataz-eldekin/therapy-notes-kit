"use client";

import { ArrowLeftRight, Check, ClipboardCopy, ExternalLink, Lock, LoaderCircle, PenLine, ShieldAlert, Sparkles, Trash2, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Badge, DemoBadge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Textarea } from "@/components/ui/Field";
import { blockingIssues, runChecks } from "@/lib/checks";
import { api, asAppError, postJson } from "@/lib/client";
import { formatDate, formatMoney, formatSeconds, sessionStatus, STATUS_LABELS, totalCost } from "@/lib/format";
import { STATUS_TEXT } from "@/lib/risk";
import type { Format, Rules } from "@/lib/templates-core";
import { formatClock, labeledTranscript, roleOf } from "@/lib/transcript";
import type { AppError, Issue, NoteSection, RiskItem, TherapySession } from "@/lib/types";
import { ApiCallsPanel } from "./ApiCallsPanel";
import { Panel } from "./Panel";

type Resp = { session: TherapySession };

/** Plain text for pasting into the EHR: headings in capitals, then the text. Never the process notes. */
export function noteAsText(sections: NoteSection[]): string {
  return sections.map((s) => `${s.title.toUpperCase()}:\n${s.text}`).join("\n\n");
}

export function SessionView({ initial, readOnly, format, rules }: { initial: TherapySession; readOnly: boolean; format: Format; rules: Rules }) {
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState(false);
  const [ack, setAck] = useState(false);
  const [reviewed, setReviewed] = useState<Set<string>>(new Set());
  const [process, setProcess] = useState(initial.processNotes ?? "");
  const [processSaved, setProcessSaved] = useState(true);

  const draft = s.draft.result;
  const status = sessionStatus(s);
  const running = s.draft.status === "running";
  const signed = Boolean(s.signed);
  const transcript = useMemo(() => labeledTranscript(s.turns, s.roles), [s.turns, s.roles]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      try {
        setS((await api<Resp>(`/api/sessions/${s.id}`)).session);
      } catch {
        // keep the last state
      }
    }, 2000);
    return () => clearInterval(t);
  }, [running, s.id]);

  // The note with unsaved edits, and the checks re-run in the browser (same plain code as the server).
  const working = useMemo(() => (draft ? draft.sections.map((x) => (edits[x.key] !== undefined ? { ...x, text: edits[x.key] } : x)) : []), [draft, edits]);
  const dirty = Object.keys(edits).some((k) => draft?.sections.find((x) => x.key === k)?.text !== edits[k]);
  const live = useMemo(() => (draft && dirty ? runChecks(transcript, s.risks, working, format, rules) : draft ? { checks: draft.checks, issues: draft.issues } : null), [draft, dirty, transcript, s.risks, working, format, rules]);
  const problems = live ? blockingIssues(live.issues) : [];
  const notes = live ? live.issues.filter((i) => i.note) : [];
  const riskTurns = new Map(s.risks.map((r) => [r.turnId, r]));
  const allReviewed = s.risks.every((r) => reviewed.has(r.id));
  const report = s.risks.some((r) => r.report);

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(asAppError(err));
      try {
        setS((await api<Resp>(`/api/sessions/${s.id}`)).session);
      } catch {
        // ignore
      }
    } finally {
      setBusy(null);
    }
  }

  const writeNote = () =>
    act("note", async () => {
      setEdits({});
      setAck(false);
      setS((await postJson<Resp>(`/api/sessions/${s.id}/note`, {})).session);
    });
  const swap = () =>
    act("swap", async () => {
      const other = s.roles.speakers.find((x) => x !== s.roles.therapist) ?? s.roles.therapist;
      setReviewed(new Set());
      setEdits({});
      setS((await postJson<Resp>(`/api/sessions/${s.id}/roles`, { therapist: other })).session);
    });
  const saveEdits = () =>
    act("save", async () => {
      const sections = working.map((x) => ({ key: x.key, text: x.text }));
      setS((await api<Resp>(`/api/sessions/${s.id}/note`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sections }) })).session);
      setEdits({});
      setAck(false);
      setEditing(false);
    });
  const saveProcess = () =>
    act("process", async () => {
      setS((await api<Resp>(`/api/sessions/${s.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ processNotes: process }) })).session);
      setProcessSaved(true);
    });
  const sign = () => act("sign", async () => setS((await postJson<Resp>(`/api/sessions/${s.id}/sign`, { reviewed: [...reviewed], acknowledged: ack })).session));
  const remove = () =>
    act("delete", async () => {
      if (!window.confirm("Delete this session, its transcript and its note? This cannot be undone.")) return;
      await api(`/api/sessions/${s.id}`, { method: "DELETE" });
      router.push("/");
      router.refresh();
    });

  const noteCalls = s.calls.filter((c) => c.path === "/v3/notes" && !c.demo).length;
  const toggle = (id: string) =>
    setReviewed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-[1200px] flex-col gap-4 px-6 pt-10 pb-8">
        <Link href="/" className="text-[14px] text-graphite underline-offset-4 hover:underline">
          All sessions
        </Link>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="font-serif text-[40px] leading-[1.1] tracking-[-0.03em]">{s.client.name}</h1>
            <p className="text-[16px] text-graphite">
              {format.label} note · {s.provider.name}, {s.provider.credentials} · <time dateTime={s.createdAt} suppressHydrationWarning>{formatDate(s.createdAt)}</time>
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={signed ? "fog" : "outline"}>{STATUS_LABELS[status]}</Badge>
              <Badge tone="outline">{s.sourceName}</Badge>
              <Badge tone="outline">{formatSeconds(s.seconds)} of audio</Badge>
              <Badge tone="outline">Sully cost {formatMoney(totalCost(s))}</Badge>
              <Badge tone="outline">Consent confirmed by {s.consent.by}</Badge>
              {s.demo ? <DemoBadge /> : null}
            </div>
          </div>
          {readOnly ? null : (
            <Button variant="ghost" onClick={remove} disabled={Boolean(busy)}>
              <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              Delete
            </Button>
          )}
        </div>
        {error ? <ErrorNotice error={error} /> : null}
        {s.draft.status === "error" && s.draft.error && !error ? <ErrorNotice error={s.draft.error} /> : null}
      </section>

      <section className="bg-cream">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-6 py-10">
          {report ? (
            <div className="flex items-start gap-3 rounded-[16px] border-2 border-ink bg-paper p-5">
              <ShieldAlert aria-hidden className="mt-0.5 h-6 w-6 shrink-0" strokeWidth={1.5} />
              <div className="flex flex-col gap-1">
                <p className="text-[18px] font-medium">Possible mandatory report</p>
                <p className="text-[15px] text-graphite">The client described abuse or neglect. Follow your state&apos;s reporting law and your practice&apos;s policy. This app does not file reports and does not decide whether one is needed.</p>
              </div>
            </div>
          ) : null}

          <Panel
            title="1. Transcript"
            actions={
              readOnly || signed ? null : (
                <Button variant="secondary" size="sm" onClick={swap} disabled={Boolean(busy) || running || s.roles.speakers.length < 2}>
                  {busy === "swap" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : <ArrowLeftRight aria-hidden className="h-4 w-4" strokeWidth={1.5} />}
                  Swap therapist and client
                </Button>
              )
            }
          >
            <p className="text-[14px] text-graphite">
              Sully Transcription labeled each word with a speaker. <span className="font-medium text-ink">Therapist = Speaker {s.roles.therapist + 1}.</span> {s.roles.how}
              {!s.roles.sure ? " " : ""}
            </p>
            <ol className="flex max-h-[560px] flex-col gap-2 overflow-y-auto rounded-[16px] bg-cream p-4" aria-label="Transcript">
              {s.turns.map((t) => {
                const risk = riskTurns.get(t.id);
                const who = roleOf(t.speaker, s.roles);
                return (
                  <li key={t.id} id={t.id} className={`grid grid-cols-[64px_88px_1fr] gap-3 rounded-[8px] px-3 py-2 text-[15px] ${risk ? "border-l-4 border-ink bg-paper" : ""}`}>
                    <span className="pt-0.5 font-mono text-[12px] text-graphite">{formatClock(t.start)}</span>
                    <span className={`text-[14px] ${who === "Therapist" ? "text-graphite" : "font-medium"}`}>{who}</span>
                    <span className="leading-relaxed">{t.text}</span>
                  </li>
                );
              })}
            </ol>
          </Panel>

          <Panel title="2. Risk screen">
            <p className="text-[14px] text-graphite">
              Plain code, no model: every statement about suicide, self-harm, harm to others, abuse or neglect, substance use and past attempts, with the client&apos;s exact words. A negation before the words is a denial. It is a reading aid, not a risk assessment. Read each one against the transcript and tick it.
            </p>
            {s.risks.length === 0 ? (
              <div className="rounded-[16px] bg-cream p-5 text-[15px]">No risk statements found. That is not a risk assessment: ask and document as you normally would.</div>
            ) : (
              <ul className="flex flex-col gap-3">
                {s.risks.map((r) => (
                  <RiskRow key={r.id} r={r} label={rules.categories[r.category].label} checked={reviewed.has(r.id) || signed} disabled={readOnly || signed} onToggle={() => toggle(r.id)} />
                ))}
              </ul>
            )}
          </Panel>

          {readOnly && !draft ? null : (
            <Panel title="3. Write the note">
              <div className="flex flex-col gap-3 rounded-[16px] border border-fog p-5">
                <div className="flex items-center gap-2">
                  <Sparkles aria-hidden className="h-5 w-5" strokeWidth={1.5} />
                  <span className="text-[18px] font-medium">{format.label} note with Sully Note Generation</span>
                </div>
                <p className="text-[14px] text-graphite">
                  One call, $0.17: the Therapist/Client transcript, the {format.label} sections ({format.sections.map((x) => x.title).join(", ")}), the risk items quoted as context{s.previousNote ? " and last session's note as a past visit" : ""}. If a check fails, one rewrite ($0.17 more). Your private process notes are never sent.
                </p>
                <div>
                  <Button size="sm" variant={draft ? "secondary" : "primary"} onClick={writeNote} disabled={readOnly || signed || Boolean(busy) || running}>
                    {busy === "note" || running ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : null}
                    {busy === "note" || running ? "Writing" : draft ? "Write it again" : "Write the note"}
                  </Button>
                </div>
              </div>
              {draft ? (
                <p className="text-[14px] text-graphite">
                  {draft.attempts === 1 ? "The first draft passed the checks." : draft.keptFirst ? "The checks failed, the rewrite was worse, so the first draft is shown with its problems listed." : "The first draft failed a check, so it was rewritten once with the problems listed."}{" "}
                  {s.demo ? "Demo mode: this is the note Sully wrote when the eval ran this sample; nothing was sent." : `${noteCalls} Note Generation call${noteCalls === 1 ? "" : "s"} so far.`}
                </p>
              ) : null}
              {draft?.firstIssues?.length && !draft.keptFirst ? (
                <div className="mt-2 text-[14px] text-graphite">
                  <p>What the checks found in the first draft:</p>
                  <ul className="mt-1 list-disc pl-5">
                    {draft.firstIssues.map((t, i) => (
                      <li key={i}>{t}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Panel>
          )}

          {draft && live ? (
            <Panel
              title="4. Review and sign"
              actions={
                readOnly || signed ? null : (
                  <>
                    <Button variant="secondary" size="sm" onClick={() => setEditing((v) => !v)}>
                      <PenLine aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                      {editing ? "Stop editing" : "Edit the note"}
                    </Button>
                    {dirty ? (
                      <Button size="sm" onClick={saveEdits} disabled={Boolean(busy)}>
                        {busy === "save" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : null}
                        Save edits
                      </Button>
                    ) : null}
                  </>
                )
              }
            >
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {live.checks.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 rounded-[4px] bg-cream px-3 py-2 text-[14px]">
                    {c.pass ? <Check aria-hidden className="h-4 w-4 shrink-0" strokeWidth={1.5} /> : <X aria-hidden className="h-4 w-4 shrink-0" strokeWidth={2} />}
                    <span className={c.pass ? "" : "font-medium"}>{c.label}</span>
                    {c.detail !== "Pass" ? <span className="ml-auto text-[12px] text-graphite">{c.detail}</span> : null}
                  </div>
                ))}
              </div>
              {problems.length || notes.length ? <IssueList problems={problems} notes={notes} /> : null}

              <div className="flex flex-col gap-4">
                {working.map((x) => (
                  <div key={x.key} className="flex flex-col gap-1 border-t border-fog pt-4">
                    <span className="flex items-center gap-2 text-[14px] font-medium tracking-[0.02em] uppercase">
                      {x.title}
                      {x.edited || (edits[x.key] !== undefined && edits[x.key] !== draft.sections.find((y) => y.key === x.key)?.text) ? <Badge tone="outline">Edited by you</Badge> : null}
                    </span>
                    {editing && !readOnly && !signed ? (
                      <Textarea aria-label={`${x.title} text`} rows={Math.max(3, x.text.split("\n").length + 1)} value={x.text} onChange={(e) => setEdits((v) => ({ ...v, [x.key]: e.target.value }))} />
                    ) : (
                      <p className="text-[16px] leading-relaxed whitespace-pre-line">{x.text}</p>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex flex-col gap-3 rounded-[16px] border border-dashed border-silver p-5">
                <span className="flex items-center gap-2 text-[16px] font-medium">
                  <Lock aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                  Private process notes
                </span>
                <p className="text-[14px] text-graphite">Your own thoughts about the session. Kept apart from the note: never copied, printed or sent to Sully.</p>
                {readOnly ? (
                  <p className="text-[14px] text-graphite italic">Only the therapist sees these.</p>
                ) : (
                  <>
                    <Textarea aria-label="Private process notes" rows={3} value={process} onChange={(e) => {
                      setProcess(e.target.value);
                      setProcessSaved(false);
                    }} />
                    <div>
                      <Button size="sm" variant="secondary" onClick={saveProcess} disabled={processSaved || Boolean(busy)}>
                        {busy === "process" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : null}
                        {processSaved ? "Saved" : "Save process notes"}
                      </Button>
                    </div>
                  </>
                )}
              </div>

              {readOnly ? null : signed ? (
                <div className="flex flex-col gap-4 rounded-[16px] bg-cream p-5">
                  <p className="flex items-center gap-2 font-medium">
                    <Check aria-hidden className="h-5 w-5" strokeWidth={1.5} />
                    Signed by {s.signed!.by} on <time dateTime={s.signed!.at} suppressHydrationWarning>{formatDate(s.signed!.at)}</time> after reviewing {s.signed!.risksReviewed} risk item{s.signed!.risksReviewed === 1 ? "" : "s"}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <CopyButton text={noteAsText(draft.sections)} label="Copy for the EHR" />
                    <Link href={`/print/${s.id}`} className={buttonClass("secondary", "sm")}>
                      <ExternalLink aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                      Print or save as PDF
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-3 rounded-[16px] bg-cream p-5">
                  {!allReviewed ? <p className="text-[14px] font-medium">Tick every risk item in step 2 first ({s.risks.filter((r) => !reviewed.has(r.id)).length} left).</p> : null}
                  {problems.length || notes.length ? (
                    <label className="flex items-start gap-3 text-[14px]">
                      <input type="checkbox" className="mt-1 h-4 w-4" checked={ack} onChange={(e) => setAck(e.target.checked)} />
                      I read the {problems.length + notes.length} flagged item{problems.length + notes.length === 1 ? "" : "s"} above and the note matches the session.
                    </label>
                  ) : (
                    <p className="text-[14px] text-graphite">Every check passed. Read the note once more, then sign.</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button onClick={sign} disabled={Boolean(busy) || dirty || !allReviewed || ((problems.length > 0 || notes.length > 0) && !ack)}>
                      {busy === "sign" ? <LoaderCircle aria-hidden className="h-4 w-4 animate-spin" strokeWidth={1.5} /> : <Check aria-hidden className="h-4 w-4" strokeWidth={1.5} />}
                      Sign the note
                    </Button>
                    {dirty ? <span className="text-[14px] text-graphite">Save your edits first.</span> : null}
                    <CopyButton text={noteAsText(working)} label="Copy draft text" />
                  </div>
                </div>
              )}
            </Panel>
          ) : null}

          <ApiCallsPanel calls={s.calls} />
          <p className="text-[14px] text-graphite">
            <ClipboardCopy aria-hidden className="mr-1 inline h-4 w-4" strokeWidth={1.5} />
            Every request above has a curl you can paste. Costs: Transcription $0.30 per audio hour, Note Generation $0.17 per note.
          </p>
        </div>
      </section>
    </div>
  );
}

function RiskRow({ r, label, checked, disabled, onToggle }: { r: RiskItem; label: string; checked: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <li className={`flex flex-col gap-2 rounded-[16px] border p-4 md:flex-row md:items-start md:gap-4 ${r.status === "endorsed" || r.report ? "border-ink" : "border-fog"}`}>
      <label className="flex shrink-0 items-center gap-2 text-[14px] md:w-[120px]">
        <input type="checkbox" className="h-4 w-4" checked={checked} disabled={disabled} onChange={onToggle} aria-label={`Reviewed: ${label}, ${STATUS_TEXT[r.status]}`} />
        Reviewed
      </label>
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[16px] font-medium">{label}</span>
          <Badge tone={r.status === "endorsed" ? "sky" : r.status === "denied" ? "fog" : "outline"}>{STATUS_TEXT[r.status]}</Badge>
          {r.report ? <Badge tone="sky">Possible mandatory report</Badge> : null}
          <a href={`#${r.turnId}`} className="font-mono text-[12px] text-graphite underline underline-offset-4">
            {formatClock(r.at)}
          </a>
          {r.more ? <span className="text-[12px] text-graphite">said {r.more} more time{r.more === 1 ? "" : "s"}</span> : null}
        </div>
        {r.question ? <p className="text-[14px] text-graphite">Therapist: &ldquo;{r.question}&rdquo;</p> : null}
        <p className="text-[15px]">Client: &ldquo;{r.quote}&rdquo;</p>
        <p className="text-[12px] text-graphite">Rule: {r.rule}</p>
      </div>
    </li>
  );
}

function IssueList({ problems, notes }: { problems: Issue[]; notes: Issue[] }) {
  return (
    <div className="flex flex-col gap-3">
      {problems.length ? (
        <div className="flex flex-col gap-1 rounded-[16px] border border-ink p-4">
          <p className="flex items-center gap-2 font-medium">
            <TriangleAlert aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            {problems.length} problem{problems.length === 1 ? "" : "s"} the checks found
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-6 text-[14px]">
            {problems.map((p, i) => (
              <li key={i}>{p.text}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {notes.length ? (
        <div className="flex flex-col gap-1 rounded-[16px] bg-cream p-4">
          <p className="font-medium">
            {notes.length} thing{notes.length === 1 ? "" : "s"} to check
          </p>
          <ul className="flex list-disc flex-col gap-1 pl-6 text-[14px]">
            {notes.map((p, i) => (
              <li key={i}>{p.text}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
