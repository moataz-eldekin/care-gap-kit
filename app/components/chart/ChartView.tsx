"use client";

import { Check, ChevronLeft, ChevronRight, Download, ExternalLink, Image as ImageIcon, LoaderCircle, PenLine, Play, RotateCcw, Trash2, TriangleAlert, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Badge, DemoBadge } from "@/components/ui/Badge";
import { Button, buttonClass } from "@/components/ui/Button";
import { CopyButton } from "@/components/ui/CopyButton";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Select } from "@/components/ui/Field";
import { api, asAppError, postJson } from "@/lib/client";
import { chartStatus, formatDate, formatDay, STATUS_LABELS } from "@/lib/format";
import { DECISION_LABELS, DOC_LABELS, FLAG_LABELS, STATUS_WORDS, TEST_STATUS_WORDS, TRACKING_LABELS } from "@/lib/labels";
import { findQuote } from "@/lib/quote";
import { outreach, standing, undecided } from "@/lib/status";
import type { AppError, Chart, DecisionAction, Flag, Gap, Line, Mention, Page, Review, Source, Tracking } from "@/lib/types";
import { ApiCallsPanel } from "./ApiCallsPanel";

type ChartResponse = { chart: Chart };
type DecideBody = { action: DecisionAction; test: string; doneOn: string; note: string; bothDone?: boolean };
type Proof = { test: string; name: string; every: string | null };
export type RuleInfo = { source: { title: string; url: string; date: string }; needsAll: boolean; proof: Proof[]; afterResult: Proof[] };
const TEXT_TO_JSON_PRICE = 0.05;
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function ChartView({ initialChart, readOnly, formerProvider, chunkCount, demo, info, clinic }: { initialChart: Chart; readOnly: boolean; formerProvider: boolean; chunkCount: number; demo: boolean; info: Record<string, RuleInfo>; clinic: { name: string; phone?: string } }) {
  const router = useRouter();
  const [chart, setChart] = useState(initialChart);
  const [error, setError] = useState<AppError | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<"open" | "fine" | "patient" | "documents">("open");

  const running = chart.read.status === "running";
  const r = chart.review;
  const done = chart.read.status === "done" && Boolean(r);
  const status = chartStatus(chart);
  const mentionById = useMemo(() => new Map((r?.mentions ?? []).map((x) => [x.id, x])), [r]);
  const noteFor = useMemo(() => new Map((r?.notes ?? []).map((n) => [n.gap, n])), [r]);
  const gaps = r?.gaps ?? [];
  const pageFlags = (r?.flags ?? []).filter((f) => !f.gap);
  const needs = gaps.filter((g) => g.status === "due" || g.status === "look");
  const rest = gaps.filter((g) => g.status !== "due" && g.status !== "look");
  const left = undecided(chart).length;
  const n = (s: Gap["status"]) => gaps.filter((g) => g.status === s).length;

  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      try {
        setChart((await api<ChartResponse>(`/api/charts/${chart.id}`)).chart);
      } catch {
        // keep the last known state
      }
    }, 2000);
    return () => clearInterval(t);
  }, [running, chart.id]);

  // A link like /charts/<id>#G3 from the worklist scrolls to that gap.
  useEffect(() => {
    if (!done || typeof window === "undefined" || !window.location.hash) return;
    document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ block: "center" });
  }, [done]);

  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(asAppError(err));
      throw err;
    } finally {
      setBusy(false);
    }
  }
  const quiet = (p: Promise<void>) => void p.catch(() => undefined);

  const pick = (id: string) => {
    setSelected(id);
    const x = mentionById.get(id);
    if (x) setPage(x.page);
  };
  const openPage = (p: number) => {
    setSelected(null);
    setPage(p);
  };
  const run = () => quiet(act(async () => setChart((await postJson<ChartResponse>(`/api/charts/${chart.id}/read`, {})).chart)));
  const remove = () =>
    quiet(
      act(async () => {
        if (!window.confirm("Delete this chart and its gap list? This cannot be undone.")) return;
        await api(`/api/charts/${chart.id}`, { method: "DELETE" });
        router.push("/");
        router.refresh();
      }),
    );
  const decide = (id: string, body: DecideBody | null) =>
    act(async () => {
      const url = `/api/charts/${chart.id}/gaps/${id}`;
      const res = body ? await api<ChartResponse>(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }) : await api<ChartResponse>(url, { method: "DELETE" });
      setChart(res.chart);
    });
  const track = (id: string, state: Tracking) =>
    quiet(act(async () => setChart((await api<ChartResponse>(`/api/charts/${chart.id}/gaps/${id}/track`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ state }) })).chart)));
  const sign = () => quiet(act(async () => setChart((await postJson<ChartResponse>(`/api/charts/${chart.id}/sign`, {})).chart)));

  const firstName = chart.patient.name.split(" ")[0];
  const calls = chart.calls.filter((c) => !c.demo);
  const okCalls = calls.filter((c) => c.ok);
  const tokens = calls.reduce((t, c) => t + (c.usage ? c.usage.promptTokens + c.usage.completionTokens : 0), 0);
  const spent =
    okCalls.filter((c) => c.path.includes("text-to-json")).length * TEXT_TO_JSON_PRICE +
    okCalls.reduce((t, c) => t + (c.usage ? (c.usage.promptTokens * 1.5 + c.usage.completionTokens * 4.6) / 1_000_000 : 0), 0);
  const tabs: Array<[typeof tab, string]> = [
    ["open", `Open gaps · ${needs.length}`],
    ["fine", `Everything else · ${rest.length}`],
    ["patient", "Message to the patient"],
    ["documents", `Documents · ${r?.sources.length ?? 0}`],
  ];
  const card = (g: Gap) => <GapCard key={`${g.id}-${g.decision?.at ?? ""}`} gap={g} note={noteFor.get(g.id)} info={info[g.rule]} mentions={mentionById} flags={r!.flags.filter((f) => f.gap === g.id)} selected={selected} onPick={pick} readOnly={readOnly} busy={busy} onDecide={(b) => decide(g.id, b)} onTrack={(s) => track(g.id, s)} />;

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-[1320px] flex-col gap-5 px-6 pt-10 pb-10">
        <p className="text-[14px] text-graphite">
          {chart.title} · {chart.sourceName}
        </p>
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h1 className="font-serif text-[40px] leading-[1.1] tracking-[-0.03em] md:text-[48px]">
            What {firstName} is <span className="text-sky">due for</span>
          </h1>
          <div className="flex flex-wrap gap-2">
            {done ? (
              <>
                <Link href={`/transcript/${chart.id}`} target="_blank" className={buttonClass("secondary", "sm")}>
                  <ExternalLink aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                  Gap list and PDF
                </Link>
                <a href={`/api/charts/${chart.id}/fhir`} className={buttonClass("secondary", "sm")}>
                  <Download aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                  FHIR JSON
                </a>
              </>
            ) : null}
            {readOnly ? null : (
              <Button variant="secondary" size="sm" onClick={remove} disabled={busy || running}>
                <Trash2 aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                Delete
              </Button>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={status === "signed" ? "sky" : "outline"}>{STATUS_LABELS[status]}</Badge>
          <Badge tone="outline">As of {formatDay(chart.reviewDate)}</Badge>
          <Badge tone="outline">{chart.pages.length} page{chart.pages.length === 1 ? "" : "s"}</Badge>
          {chart.pages.some((x) => x.source === "ocr") ? <Badge tone="outline">{chart.pages.filter((x) => x.source === "ocr").length} read by OCR</Badge> : null}
          {chart.patient.dob ? <Badge tone="outline">Born {formatDay(chart.patient.dob)}</Badge> : null}
          {chart.patient.sex ? <Badge tone="outline">{chart.patient.sex === "female" ? "Female" : "Male"}</Badge> : null}
          <Badge tone="outline">Provider: {chart.provider.name}</Badge>
          {formerProvider ? <Badge>Former provider</Badge> : null}
          {readOnly ? <Badge tone="outline">Read only</Badge> : null}
          {chart.demo ? <DemoBadge /> : null}
        </div>
      </section>

      <section className="bg-cream">
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-6 py-10">
          {!readOnly && !done && !running ? (
            <div className="flex flex-col gap-4 rounded-[16px] border border-ink bg-paper p-6 md:flex-row md:items-center md:justify-between">
              <div className="flex max-w-3xl flex-col gap-1">
                <h2 className="text-[20px] font-medium">Check the chart</h2>
                <p className="text-[14px] text-graphite">Text to JSON pulls every screening, test and related history from the pages, with the words it came from. Plain code checks each rule: due, up to date, declined, doesn&apos;t apply, or needs a look. M1 writes one line per gap for you and one for the patient. You decide each gap.</p>
              </div>
              <div className="flex flex-col gap-1 md:items-end">
                <Button onClick={run} disabled={busy}>
                  {chart.read.status === "error" ? <RotateCcw aria-hidden className="h-4 w-4" strokeWidth={1.5} /> : <Play aria-hidden className="h-4 w-4" strokeWidth={1.5} />}
                  {chart.read.status === "error" ? "Try again" : "Check the chart"}
                </Button>
                <span className="text-[12px] text-graphite">
                  {chart.demo ? "Demo mode: nothing is sent." : `About $${(chunkCount * TEXT_TO_JSON_PRICE + 0.01).toFixed(2)}: ${chunkCount} Text to JSON request${chunkCount === 1 ? "" : "s"} for ${chart.pages.length} pages, and M1's lines.`}
                </span>
              </div>
            </div>
          ) : null}

          {running ? (
            <div role="status" className="flex items-center gap-3 rounded-[16px] border border-fog bg-paper p-6">
              <LoaderCircle aria-hidden className="h-5 w-5 animate-spin" strokeWidth={1.5} />
              <div className="flex flex-col">
                <span className="font-medium">{chart.read.progress ?? "Working"}...</span>
                <span className="text-[14px] text-graphite">Text to JSON reads the pages in parts, plain code checks each rule, then M1 writes the lines.</span>
              </div>
            </div>
          ) : null}
          {chart.read.status === "error" && chart.read.error ? <ErrorNotice error={chart.read.error} /> : null}
          {error ? <ErrorNotice error={error} /> : null}

          {done ? (
            <div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
              <div className="flex min-w-0 flex-col gap-6">
                <div className="flex flex-col gap-4 rounded-[16px] border border-ink bg-paper p-6 md:p-8">
                  <dl className="grid grid-cols-2 gap-4 sm:grid-cols-5">
                    {(["look", "due", "declined", "up_to_date", "not_applicable"] as const).map((s) => (
                      <div key={s} className="flex flex-col-reverse gap-0.5">
                        <dt className="text-[13px] text-graphite">{STATUS_WORDS[s]}</dt>
                        <dd className="font-serif text-[32px] leading-none">{n(s)}</dd>
                      </div>
                    ))}
                  </dl>
                  {pageFlags.length ? (
                    <div className="flex flex-col gap-2 border-t border-fog pt-4">
                      {pageFlags.map((f) => (
                        <p key={f.id} className="flex items-start gap-2 text-[14px]">
                          <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />
                          <span>
                            <span className="font-medium">{FLAG_LABELS[f.kind]}:</span> {f.text}{" "}
                            {f.pages.map((p) => (
                              <button key={p} type="button" onClick={() => openPage(p)} className="underline">
                                p. {p}
                              </button>
                            ))}
                          </span>
                        </p>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="flex flex-col gap-5 rounded-[16px] border border-fog bg-paper p-6 md:p-8">
                  <div role="tablist" aria-label="View" className="flex w-fit flex-wrap gap-1 rounded-[24px] border border-fog p-1">
                    {tabs.map(([t, label]) => (
                      <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`rounded-full px-4 py-1.5 text-[14px] ${tab === t ? "bg-ink font-medium text-paper" : "hover:bg-cream"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                  {tab === "open" ? (
                    <div className="flex flex-col gap-4">
                      {needs.length ? null : <p className="text-[14px] text-graphite">No open gaps. The rules are samples, so check the ones your clinic uses too.</p>}
                      {needs.map(card)}
                    </div>
                  ) : tab === "fine" ? (
                    <div className="flex flex-col gap-4">
                      <p className="text-[14px] text-graphite">If one of these looks wrong, mark it open.</p>
                      {rest.map(card)}
                    </div>
                  ) : tab === "patient" ? (
                    <PatientMessage chart={chart} review={r!} clinic={clinic} />
                  ) : (
                    <Sources sources={r!.sources} pages={chart.pages} mentions={r!.mentions} onPage={openPage} />
                  )}
                </div>

                <div className="flex flex-col gap-3 rounded-[16px] border border-ink bg-paper p-6 md:flex-row md:items-center md:justify-between">
                  <div className="flex flex-col gap-1">
                    <h2 className="text-[18px] font-medium">{chart.signed ? `Signed by ${chart.signed.by}` : "Sign the gap list"}</h2>
                    <p className="text-[14px] text-graphite">
                      {chart.signed ? `${formatDate(chart.signed.at)}. Changing a decision clears the signature. Tracking does not.` : left ? `${left} gap${left === 1 ? "" : "s"} still need${left === 1 ? "s" : ""} a decision.` : "Every gap has a decision."}
                    </p>
                  </div>
                  {readOnly || chart.signed ? null : (
                    <Button onClick={sign} disabled={busy || left > 0}>
                      <PenLine aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                      Sign
                    </Button>
                  )}
                </div>
              </div>

              <PagePane chart={chart} page={page} setPage={openPage} mention={selected ? mentionById.get(selected) : undefined} onClear={() => setSelected(null)} />
            </div>
          ) : null}

          <ApiCallsPanel calls={chart.calls} />
          {calls.length ? (
            <p className="text-[14px] text-graphite">
              {count(calls.filter((c) => c.path.includes("text-to-json")).length, "Text to JSON request")} · {count(calls.filter((c) => c.path.includes("chat")).length, "M1 call")}
              {tokens ? ` · ${tokens.toLocaleString()} M1 tokens` : ""} · about ${spent.toFixed(3)} at list prices
            </p>
          ) : null}
          {demo && !chart.sample ? <p className="text-[14px] text-graphite">Demo mode only replays the sample patients. Add your Sully keys to check your own charts.</p> : null}
        </div>
      </section>
    </div>
  );
}

// ---------- One gap ----------

function MentionChip({ mention, id, active, onClick }: { mention?: Mention; id: string; active: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} title={mention ? `${mention.written}, p. ${mention.page}` : id} className={`mr-1 inline-flex shrink-0 whitespace-nowrap rounded-[30px] border px-2 py-0.5 align-middle font-mono text-[11px] ${active ? "border-ink bg-sky/50" : "border-fog bg-paper hover:border-ink"}`}>
      {mention ? `p. ${mention.page}` : id}
    </button>
  );
}

const inputCls = "min-w-0 rounded-[4px] border border-fog px-3 py-1.5 text-[14px] focus:border-ink focus:outline-none";

function GapCard({ gap, note, info, mentions, flags, selected, onPick, readOnly, busy, onDecide, onTrack }: { gap: Gap; note?: Line; info?: RuleInfo; mentions: Map<string, Mention>; flags: Flag[]; selected: string | null; onPick: (id: string) => void; readOnly: boolean; busy: boolean; onDecide: (b: DecideBody | null) => Promise<void>; onTrack: (s: Tracking) => void }) {
  const open = gap.status === "due" || gap.status === "look";
  const shown = [...new Set([...gap.mentions, ...flags.flatMap((f) => f.mentions)])].map((id) => mentions.get(id)).filter((x): x is Mention => Boolean(x));
  const [action, setAction] = useState<DecisionAction | "">(gap.decision?.action ?? "");
  const proof = ((gap.followUp ? info?.afterResult : info?.proof) ?? []).filter((p) => gap.followUp || !gap.again || p.test === gap.again);
  const [test, setTest] = useState(gap.decision?.test ?? (proof.length === 1 ? proof[0].test : ""));
  const bothMissing = Boolean(info?.needsAll && gap.missing.length > 1);
  const [bothDone, setBothDone] = useState(gap.decision?.action === "close");
  const [doneOn, setDoneOn] = useState(gap.decision?.doneOn ?? "");
  const [text, setText] = useState(gap.decision?.note ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const st = standing(gap);
  // A result that only a clinician's plan settles has no test to close it with.
  const actions = open ? (Object.keys(DECISION_LABELS) as DecisionAction[]).filter((a) => a !== "close" || !gap.followUp || proof.length) : (["confirm"] as DecisionAction[]);
  const save = async (b: DecideBody | null) => {
    setProblem(null);
    try {
      await onDecide(b);
    } catch (err) {
      setProblem(asAppError(err).message);
    }
  };
  return (
    <article id={gap.id} aria-label={gap.name} className={`flex scroll-mt-6 flex-col gap-3 rounded-[12px] border p-4 ${st === "undecided" || st === "open" ? "border-ink" : "border-fog"}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[16px] font-medium">{gap.name}</h3>
        <Badge tone={gap.status === "look" || gap.status === "due" ? "sky" : "outline"}>{STATUS_WORDS[gap.status]}</Badge>
        {gap.soon && gap.next ? <Badge>Due soon: {formatDay(gap.next)}</Badge> : null}
        {flags.map((f) => (
          <Badge key={f.id} tone="outline">
            {FLAG_LABELS[f.kind]}
          </Badge>
        ))}
      </div>
      <p className="text-[15px]">{note?.text ?? gap.why}</p>
      {note && note.text !== gap.why ? (
        <details className="text-[13px] text-graphite">
          <summary className="cursor-pointer">How plain code decided</summary>
          <p className="mt-1">{gap.why}</p>
          {flags.map((f) => (
            <p key={f.id} className="mt-1">
              {FLAG_LABELS[f.kind]}: {f.text}
            </p>
          ))}
          <p className="mt-1">{note.fallback ? "The line above is plain code's." : "The line above was written by M1 and checked by plain code."}</p>
        </details>
      ) : flags.length ? (
        <ul className="text-[13px] text-graphite">
          {flags.map((f) => (
            <li key={f.id}>{f.text}</li>
          ))}
        </ul>
      ) : null}
      {shown.length ? (
        <ul className="flex flex-col gap-1.5 text-[14px]">
          {shown.map((m) => (
            <li key={m.id} className="flex items-start gap-1.5">
              <MentionChip mention={m} id={m.id} active={selected === m.id} onClick={() => onPick(m.id)} />
              <span>
                &quot;{m.quote ?? m.written}&quot;{m.repeatQuote ? <> ... &quot;{m.repeatQuote}&quot;</> : null}{" "}
                <span className="text-graphite">{m.forOther ? `· ${m.forOther}, not the patient` : m.status ? `· ${TEST_STATUS_WORDS[m.status].toLowerCase()}` : ""}</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {info ? (
        <p className="text-[12px] text-graphite">
          Sample rule, based on{" "}
          <a href={info.source.url} target="_blank" rel="noreferrer" className="underline">
            {info.source.title}
          </a>
          , {info.source.date}
        </p>
      ) : null}
      {readOnly ? (
        gap.decision ? <p className="text-[14px]">Decision: {DECISION_LABELS[gap.decision.action]}</p> : null
      ) : (
        <div className="flex flex-col gap-2 border-t border-fog pt-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Decision for ${gap.name}`}>
            {actions.map((a) => (
              <button key={a} type="button" role="radio" aria-checked={action === a} onClick={() => setAction(a)} className={`rounded-[30px] border px-3 py-1 text-[13px] ${action === a ? "border-ink bg-ink text-paper" : "border-fog hover:border-ink"}`}>
                {open ? DECISION_LABELS[a] : "Mark it open"}
              </button>
            ))}
          </div>
          {action ? (
            <div className="flex flex-wrap gap-2">
              {action === "close" ? (
                <>
                  {info && !info.needsAll ? (
                    <select aria-label="Which test was done" value={test} onChange={(e) => setTest(e.target.value)} className={inputCls}>
                      <option value="">Which test?</option>
                      {proof.map((p) => (
                        <option key={p.test} value={p.test}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  {bothMissing ? (
                    <label className="flex items-center gap-2 text-[13px]">
                      <input type="checkbox" checked={bothDone} onChange={(e) => setBothDone(e.target.checked)} />
                      Both were done: {info!.proof.map((p) => p.name).join(" and ")}. The older date:
                    </label>
                  ) : null}
                  {info?.needsAll && gap.missing.length === 1 ? <span className="self-center text-[13px]">{info.proof.find((p) => p.test === gap.missing[0])?.name}, done on:</span> : null}
                  {gap.followUp?.after ? <span className="self-center text-[13px]">Done after {formatDay(gap.followUp.after)}:</span> : null}
                  <input aria-label="Date done" type="date" value={doneOn} onChange={(e) => setDoneOn(e.target.value)} className={inputCls} />
                </>
              ) : null}
              <input aria-label="Note" value={text} onChange={(e) => setText(e.target.value)} placeholder={action === "close" ? "Where is the proof?" : action === "not_applicable" ? "Why doesn't it apply?" : "Note (optional)"} className={`${inputCls} flex-1 basis-48`} />
              <Button size="sm" onClick={() => void save({ action, test, doneOn, note: text, bothDone })} disabled={busy}>
                <Check aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                Save
              </Button>
              {gap.decision ? (
                <Button size="sm" variant="secondary" onClick={() => void save(null)} disabled={busy} aria-label="Clear decision">
                  <X aria-hidden className="h-4 w-4" strokeWidth={1.5} />
                </Button>
              ) : null}
            </div>
          ) : null}
          {problem ? (
            <p role="alert" className="text-[13px] font-medium text-ink">
              {problem}
            </p>
          ) : null}
          {gap.decision ? (
            <p className="text-[13px] text-graphite">
              Saved: {DECISION_LABELS[gap.decision.action]}
              {gap.decision.doneOn ? `, done ${formatDay(gap.decision.doneOn)}` : ""} · {gap.decision.by}, {formatDate(gap.decision.at)}
            </p>
          ) : null}
          {gap.decision?.action === "confirm" ? (
            <div className="flex flex-wrap items-center gap-1.5" role="radiogroup" aria-label={`Where ${gap.name} is`}>
              <span className="mr-1 text-[13px] text-graphite">Where it is:</span>
              {(Object.keys(TRACKING_LABELS) as Tracking[]).map((s) => (
                <button key={s} type="button" role="radio" aria-checked={(gap.tracking?.state ?? "to_do") === s} onClick={() => onTrack(s)} disabled={busy} className={`rounded-[30px] border px-3 py-1 text-[13px] ${(gap.tracking?.state ?? "to_do") === s ? "border-ink bg-sky/50" : "border-fog hover:border-ink"}`}>
                  {TRACKING_LABELS[s]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </article>
  );
}

// ---------- The message ----------

function PatientMessage({ chart, review, clinic }: { chart: Chart; review: Review; clinic: { name: string; phone?: string } }) {
  const text = outreach(chart, clinic);
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14px] text-graphite">A draft to copy. This app sends nothing. The greeting and the closing are fixed text; M1 wrote the lines between, and plain code checked them. It names only tests that are due. Gaps that need a look are left out: call the patient about those.</p>
      {text ? (
        <>
          <div className="rounded-[12px] bg-cream p-4 text-[15px] leading-relaxed whitespace-pre-wrap">{text}</div>
          <div>
            <CopyButton text={text} label="Copy the message" />
          </div>
        </>
      ) : (
        <p className="rounded-[12px] bg-cream p-4 text-[15px]">Nothing to send: no test is due and still open.</p>
      )}
      {review.checks.length ? (
        <ul className="grid gap-1 text-[13px] md:grid-cols-2">
          {review.checks.map((c) => (
            <li key={c.id} className="flex items-start gap-1.5">
              {c.pass ? <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} /> : <TriangleAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={1.5} />}
              <span>
                <span className="font-medium">{c.label}:</span> {c.detail}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {review.dropped.length ? (
        <details className="text-[12px] text-graphite">
          <summary className="cursor-pointer">Replaced by the checks: {review.dropped.length}</summary>
          {review.dropped.map((d, i) => (
            <p key={i} className="mt-1">
              {d.why}
            </p>
          ))}
        </details>
      ) : null}
    </div>
  );
}

function Sources({ sources, pages, mentions, onPage }: { sources: Source[]; pages: Page[]; mentions: Mention[]; onPage: (n: number) => void }) {
  return (
    <ul className="flex flex-col gap-3">
      {sources.map((s) => (
        <li key={s.id} className="flex flex-col gap-0.5 border-b border-fog pb-3 text-[14px]">
          <span>
            <span className="font-mono font-semibold">{s.id}</span> {s.title} <Badge tone="outline">{DOC_LABELS[s.kind]}</Badge>
          </span>
          <span className="text-graphite">
            {[s.date ? formatDay(s.date) : "No date", s.facility, s.author].filter(Boolean).join(" · ")} · {mentions.filter((x) => x.source === s.id).length} fact{mentions.filter((x) => x.source === s.id).length === 1 ? "" : "s"} used ·{" "}
            {s.pages.map((n) => (
              <button key={n} type="button" onClick={() => onPage(n)} className="mr-1 underline">
                p. {n}
              </button>
            ))}
          </span>
        </li>
      ))}
      {pages.filter((x) => x.status !== "ok").map((x) => (
        <li key={x.n} className="text-[14px] text-graphite">
          Page {x.n}: {x.status === "other_patient" ? "another patient, excluded" : x.status === "duplicate" ? `repeat of page ${x.duplicateOf}` : "blank"}
        </li>
      ))}
    </ul>
  );
}

// ---------- Page ----------

function PagePane({ chart, page, setPage, mention, onClear }: { chart: Chart; page: number; setPage: (n: number) => void; mention?: Mention; onClear: () => void }) {
  const p: Page | undefined = chart.pages.find((x) => x.n === page) ?? chart.pages[0];
  const [showImage, setShowImage] = useState(false);
  const markRef = useRef<HTMLElement>(null);
  const at = p && mention && mention.page === p.n ? findQuote(p.text, mention.quote) : null;
  const also = p && mention && mention.page === p.n ? findQuote(p.text, mention.repeatQuote) : null;
  const marks = [at, also].filter((x) => x !== null).sort((a, b) => a.start - b.start).filter((x, i, all) => !i || x.start >= all[i - 1].end);
  useEffect(() => {
    markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [mention?.id, page]);
  if (!p) return null;
  const total = chart.pages.length;
  let body: ReactNode = p.text || "(no text)";
  if (marks.length)
    body = (
      <>
        {marks.map((x, i) => (
          <Fragment key={x.start}>
            {p.text.slice(i ? marks[i - 1].end : 0, x.start)}
            <mark ref={i ? undefined : markRef} className="rounded-[4px] bg-sky/60 px-0.5 text-ink">
              {p.text.slice(x.start, x.end)}
            </mark>
          </Fragment>
        ))}
        {p.text.slice(marks[marks.length - 1].end)}
      </>
    );
  return (
    <div className="flex flex-col gap-3 rounded-[16px] border border-fog bg-paper p-6 md:p-8 lg:sticky lg:top-6 lg:max-h-[calc(100vh-48px)] lg:overflow-hidden">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex w-full min-w-0 items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setPage(Math.max(1, p.n - 1))} disabled={p.n <= 1} aria-label="Previous page">
            <ChevronLeft aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </Button>
          <Select aria-label="Page" value={p.n} onChange={(e) => setPage(Number(e.target.value))} className="min-w-0 flex-1 py-1.5 text-[14px]">
            {chart.pages.map((x) => (
              <option key={x.n} value={x.n}>
                Page {x.n} of {total}
                {x.header?.docType ? ` · ${x.header.docType}` : ""}
                {x.status !== "ok" ? ` (${x.status === "other_patient" ? "excluded" : x.status})` : ""}
              </option>
            ))}
          </Select>
          <Button size="sm" variant="secondary" onClick={() => setPage(Math.min(total, p.n + 1))} disabled={p.n >= total} aria-label="Next page">
            <ChevronRight aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </Button>
        </div>
        {p.image ? (
          <Button size="sm" variant="secondary" onClick={() => setShowImage(!showImage)}>
            <ImageIcon aria-hidden className="h-4 w-4" strokeWidth={1.5} />
            {showImage ? "Show text" : "Show scan"}
          </Button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {p.header?.date ? <Badge tone="outline">{formatDay(p.header.date)}</Badge> : null}
        {p.header?.kind ? <Badge tone="outline">{DOC_LABELS[p.header.kind]}</Badge> : null}
        <Badge tone="outline">{p.source === "ocr" ? `Read by OCR · ${p.confidence ?? "?"}% confidence` : "Text"}</Badge>
        {p.status !== "ok" ? <Badge tone="sky">{p.status === "other_patient" ? "Excluded: another patient" : p.status === "duplicate" ? `Repeat of page ${p.duplicateOf}` : "Blank"}</Badge> : null}
      </div>
      {p.note ? <p className="rounded-[16px] border border-ink p-3 text-[14px]">{p.note}</p> : null}
      {mention ? (
        <div className="flex items-start gap-2 rounded-[16px] bg-cream p-3 text-[14px]">
          <span className="flex-1">
            <span className="font-mono font-semibold">{mention.id}</span> &quot;{mention.written}&quot;{mention.forOther ? ` (${mention.forOther})` : mention.status ? ` (${TEST_STATUS_WORDS[mention.status].toLowerCase()})` : ""}.{" "}
            {mention.page !== p.n ? `On page ${mention.page}.` : at ? "Highlighted below." : mention.quote ? `Not found word for word on this page: "${mention.quote}"` : "No quote."}
          </span>
          <button type="button" onClick={onClear} aria-label="Clear highlight" className="rounded-full p-1 hover:bg-paper">
            <X aria-hidden className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      ) : (
        <p className="text-[14px] text-graphite">Click a page number to see the words it came from.</p>
      )}
      {showImage && p.image ? (
        <a href={`/api/charts/${chart.id}/pages/${p.n}`} target="_blank" rel="noreferrer" title="Open the scan full size" className="block min-h-0 overflow-y-auto rounded-[4px] border border-fog">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`/api/charts/${chart.id}/pages/${p.n}`} alt={`Scan of page ${p.n}`} className="block w-full" />
        </a>
      ) : (
        <pre className={`min-h-0 overflow-y-auto font-sans text-[15px] leading-relaxed whitespace-pre-wrap ${p.status === "other_patient" ? "opacity-50" : ""}`}>{body}</pre>
      )}
    </div>
  );
}
