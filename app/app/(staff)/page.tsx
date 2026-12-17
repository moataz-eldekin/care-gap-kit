import Link from "next/link";
import { connection } from "next/server";
import { ArrowRight, Download, FileStack } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { buttonClass, ButtonLink } from "@/components/ui/Button";
import { PageHeading } from "@/components/ui/Card";
import { requirePageUser } from "@/lib/auth";
import { chartStatus, formatDay, STATUS_LABELS } from "@/lib/format";
import { STATUS_WORDS, TRACKING_LABELS } from "@/lib/labels";
import { standing, undecided } from "@/lib/status";
import { listCharts, listProviders } from "@/lib/store";
import type { Chart, Gap } from "@/lib/types";

export default async function HomePage() {
  await connection();
  const user = await requirePageUser();
  const isAdmin = user.role === "admin";
  const all = await listCharts();
  // Providers see only their own; the admin sees everyone's (read only).
  const charts = isAdmin ? all : all.filter((c) => c.provider.id === user.id);
  const activeIds = new Set((await listProviders()).map((p) => p.id));

  return (
    <div className="flex flex-col">
      <section className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-6 pt-10 pb-12 md:flex-row md:items-end md:justify-between">
        <PageHeading before={isAdmin ? "All charts," : "Find the"} highlight={isAdmin ? "read only" : "gaps"}>
          Upload a patient&apos;s notes, reports, labs and letters. The app finds the screenings and tests that are due, shows the words on the page behind each answer, and drafts a reminder for the patient. You decide each gap.
        </PageHeading>
        {isAdmin ? null : <ButtonLink href="/charts/new">New chart</ButtonLink>}
      </section>

      <section className="bg-cream">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-6 py-12">
          {charts.length === 0 ? (
            <EmptyState isAdmin={isAdmin} />
          ) : (
            <>
              <Worklist charts={charts} />
              <ChartList charts={charts} activeIds={activeIds} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}

const STAND = { undecided: 0, open: 1 } as const;

/** Every open gap across patients: the ones waiting for a person first. */
function Worklist({ charts }: { charts: Chart[] }) {
  const rows: Array<{ chart: Chart; g: Gap; st: "open" | "undecided" }> = [];
  for (const c of charts)
    for (const g of c.review?.gaps ?? []) {
      const st = standing(g);
      if ((st === "open" && g.tracking?.state !== "done") || st === "undecided") rows.push({ chart: c, g, st });
    }
  rows.sort((a, b) => STAND[a.st] - STAND[b.st] || Number(b.g.status === "look") - Number(a.g.status === "look") || a.chart.patient.name.localeCompare(b.chart.patient.name));
  const patients = new Set(rows.map((r) => r.chart.id)).size;
  return (
    <section aria-labelledby="open-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="open-title" className="text-[24px] font-medium tracking-[-0.02em]">
          Open gaps
        </h2>
        <span className="flex items-center gap-4 text-[14px] text-graphite">
          {rows.length} gap{rows.length === 1 ? "" : "s"}, {patients} patient{patients === 1 ? "" : "s"}
          {rows.length ? (
            <a href="/api/worklist" className={buttonClass("secondary", "sm")}>
              <Download aria-hidden className="h-4 w-4" strokeWidth={1.5} />
              CSV
            </a>
          ) : null}
        </span>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-[16px] bg-paper px-5 py-4 text-[14px] text-graphite">Nothing open. Gaps show here until they are closed, declined or done.</p>
      ) : (
        <div className="overflow-x-auto rounded-[16px] border border-fog bg-paper">
          <table className="w-full text-left text-[14px]">
            <thead className="border-b border-fog text-graphite">
              <tr>
                <th className="px-4 py-3 font-normal">Patient</th>
                <th className="px-4 py-3 font-normal">Gap</th>
                <th className="px-4 py-3 font-normal">Answer</th>
                <th className="px-4 py-3 font-normal">Where it is</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ chart, g, st }) => (
                <tr key={`${chart.id}-${g.id}`} className="border-b border-fog last:border-0">
                  <td className="px-4 py-3">{chart.patient.name}</td>
                  <td className="px-4 py-3">
                    <Link href={`/charts/${chart.id}#${g.id}`} className="underline-offset-4 hover:underline">
                      {g.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{STATUS_WORDS[g.status]}</td>
                  <td className="px-4 py-3">{st === "undecided" ? "Waiting for a decision" : TRACKING_LABELS[g.tracking?.state ?? "to_do"]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function ChartList({ charts, activeIds }: { charts: Chart[]; activeIds: Set<string> }) {
  return (
    <section aria-labelledby="charts-title" className="flex flex-col gap-3">
      <h2 id="charts-title" className="text-[24px] font-medium tracking-[-0.02em]">
        Charts
      </h2>
      <ul className="flex flex-col gap-3" aria-label="Charts">
        {charts.map((c) => {
          const status = chartStatus(c);
          const r = c.read.status === "done" ? c.read.result : undefined;
          const left = undecided(c).length;
          const excluded = c.pages.filter((p) => p.status === "other_patient").length;
          return (
            <li key={c.id}>
              <Link
                href={`/charts/${c.id}`}
                className="group grid grid-cols-1 gap-3 rounded-[16px] border border-fog bg-paper p-5 hover:border-silver md:grid-cols-[1.4fr_1fr_1.6fr_auto] md:items-center md:gap-6 md:px-6"
              >
                <div className="flex flex-col gap-1">
                  <span className="text-[16px] font-medium">{c.patient.name}</span>
                  <span className="text-[14px] text-graphite">
                    {c.title} · {formatDay(c.reviewDate)} · {c.pages.length} pages
                  </span>
                </div>
                <div className="flex flex-col gap-1 text-[14px]">
                  <span>{c.provider.name}</span>
                  <span className="text-graphite">{activeIds.has(c.provider.id) ? c.provider.specialty : "Former provider"}</span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="outline">{STATUS_LABELS[status]}</Badge>
                  {r ? <Badge tone="outline">{r.counts.due} due</Badge> : null}
                  {r?.counts.look ? <Badge tone="outline">{r.counts.look} need{r.counts.look === 1 ? "s" : ""} a look</Badge> : null}
                  {r && left ? <Badge tone="sky">{left} to decide</Badge> : null}
                  {excluded ? <Badge tone="sky">{excluded} page{excluded === 1 ? "" : "s"} excluded</Badge> : null}
                  {c.demo ? <Badge>Demo</Badge> : null}
                </div>
                <ArrowRight aria-hidden className="hidden h-5 w-5 text-graphite transition group-hover:translate-x-0.5 md:block" strokeWidth={1.5} />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EmptyState({ isAdmin }: { isAdmin: boolean }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-[16px] bg-paper px-6 py-16 text-center">
      <FileStack aria-hidden className="h-8 w-8 text-graphite" strokeWidth={1.5} />
      <h2 className="text-[24px] font-medium tracking-[-0.02em]">No charts yet</h2>
      {isAdmin ? null : (
        <>
          <p className="max-w-md text-graphite">Start with one of the sample patients, or upload a chart of your own.</p>
          <ButtonLink href="/charts/new">Start one</ButtonLink>
        </>
      )}
    </div>
  );
}
