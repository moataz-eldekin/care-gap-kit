import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PrintBar } from "@/components/chart/PrintBar";
import { LocalDay } from "@/components/LocalDay";
import { canView, requirePageUser } from "@/lib/auth";
import { getClinic } from "@/lib/clinic";
import { formatDay, longDay } from "@/lib/format";
import { DECISION_LABELS, STATUS_WORDS, TRACKING_LABELS } from "@/lib/labels";
import { ruleFor } from "@/lib/rules";
import { outreach, standing } from "@/lib/status";
import { getChart } from "@/lib/store";
import type { Chart, Gap } from "@/lib/types";

/** Print-ready (Print, or Save as PDF): the gap list for the chart, then the patient's message on its own page. */
export default async function GapListPage({ params }: PageProps<"/transcript/[id]">) {
  await connection();
  const user = await requirePageUser();
  const { id } = await params;
  const chart = await getChart(id);
  if (!chart || !canView(user, chart) || !chart.review) notFound();
  const clinic = getClinic();
  const r = chart.review;
  const { open, settled, skipped } = groups(chart);
  const note = new Map(r.notes.map((n) => [n.gap, n.text]));
  const byId = new Map(r.mentions.map((m) => [m.id, m]));
  const message = outreach(chart, clinic);
  const pagesOf = (g: Gap) => [...new Set(g.mentions.map((m) => byId.get(m)?.page).filter(Boolean))].sort((a, b) => a! - b!);

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-5 px-6 py-10 font-sans print:max-w-none print:gap-4 print:px-0 print:py-0">
      <PrintBar text={plainText(chart)} backHref={`/charts/${chart.id}`} />
      <section className="flex flex-col gap-2">
        <div className="text-[13px] text-graphite">
          <span className="font-medium text-ink">{clinic.name}</span> {[clinic.address, clinic.phone ? `Phone ${clinic.phone}` : null].filter(Boolean).join(" · ")}
        </div>
        <h1 className="text-[26px] font-medium tracking-[-0.02em]">Care gaps: {chart.patient.name}</h1>
        <p className="text-[14px] text-graphite">
          {chart.patient.dob ? `Born ${longDay(chart.patient.dob)} · ` : ""}as of {longDay(chart.reviewDate)} ·{" "}
          {chart.signed ? (
            <>
              signed by {chart.signed.by}, <LocalDay iso={chart.signed.at} />
            </>
          ) : (
            "not signed yet"
          )}
        </p>
      </section>

      <section className="flex flex-col gap-1">
        <h2 className="border-b border-ink pb-1 text-[14px] font-semibold tracking-[0.02em] uppercase">Open gaps</h2>
        {open.length ? null : <p className="text-[14px]">None.</p>}
        {open.map((g) => (
          <div key={g.id} className="flex break-inside-avoid gap-3 border-b border-fog py-2 text-[13px]">
            <span aria-hidden className="mt-0.5 h-4 w-4 shrink-0 rounded-[3px] border border-ink" />
            <div className="flex flex-1 flex-col gap-0.5">
              <span>
                <span className="text-[14px] font-medium">{g.name}</span> · {STATUS_WORDS[g.status]}
                {pagesOf(g).length ? <span className="text-graphite"> · page {pagesOf(g).join(", ")}</span> : null}
              </span>
              <span>{note.get(g.id) ?? g.why}</span>
              {g.decision?.note ? <span className="text-graphite">Note: {g.decision.note}</span> : null}
            </div>
            <span className="w-[110px] shrink-0 text-right text-graphite">{g.decision ? TRACKING_LABELS[g.tracking?.state ?? "to_do"] : "Not decided yet"}</span>
          </div>
        ))}
      </section>

      <section className="flex flex-col gap-1 text-[13px]">
        <h2 className="border-b border-ink pb-1 text-[14px] font-semibold tracking-[0.02em] uppercase">Not open</h2>
        {settled.map((g) => (
          <p key={g.id} className="break-inside-avoid">
            <span className="font-medium">{g.name}</span>: {settledText(g)}
          </p>
        ))}
        {skipped.length ? (
          <p className="text-graphite">Doesn&apos;t apply: {skipped.map((g) => g.name).join(", ")}.</p>
        ) : null}
      </section>

      <footer className="border-t border-fog pt-2 text-[11px] text-graphite">
        Prepared with Sully. Text to JSON read the pages, plain code applied {r.gaps.length} sample rules based on public USPSTF and CDC pages, {chart.signed ? "and a person decided each gap" : "and no one has signed this list yet"}. The rules are samples: not HEDIS, not complete, and not endorsed by USPSTF, AHRQ, HHS or CDC. Vaccines are not checked. Sources:{" "}
        {[...new Map(r.gaps.filter((g) => g.status !== "not_applicable").map((g) => [ruleFor(g.rule).source.url, ruleFor(g.rule).source])).values()].map((s) => `${s.title} (${s.date})`).join("; ")}.
      </footer>

      {message ? (
        <section className="flex flex-col gap-3 border-t-2 border-ink pt-6 break-before-page print:border-0 print:pt-0">
          <h2 className="text-[22px] font-medium tracking-[-0.02em]">Message to the patient</h2>
          <p className="text-[12px] text-graphite">Draft. Nothing was sent by this app.</p>
          <div className="text-[16px] leading-[1.6] whitespace-pre-wrap">{message}</div>
        </section>
      ) : null}
    </div>
  );
}

function groups(chart: Chart) {
  const gaps = chart.review!.gaps;
  const open = gaps.filter((g) => ["open", "undecided"].includes(standing(g)));
  const skipped = gaps.filter((g) => g.status === "not_applicable" && !g.decision);
  return { open, skipped, settled: gaps.filter((g) => !open.includes(g) && !skipped.includes(g)) };
}
function settledText(g: Gap): string {
  if (!g.decision) return `${STATUS_WORDS[g.status]}. ${g.why}`;
  return `${DECISION_LABELS[g.decision.action]}${g.decision.doneOn ? `, done ${formatDay(g.decision.doneOn)}` : ""}${g.decision.note ? `. ${g.decision.note.replace(/[.\s]+$/, "")}` : ""} (${g.decision.by}).`;
}
function plainText(chart: Chart): string {
  const { open, settled, skipped } = groups(chart);
  const note = new Map(chart.review!.notes.map((n) => [n.gap, n.text]));
  return [
    `Care gaps: ${chart.patient.name}`,
    `As of ${longDay(chart.reviewDate)}. ${chart.signed ? `Signed by ${chart.signed.by}.` : "Not signed yet."}`,
    "",
    "OPEN GAPS",
    ...(open.length ? open.map((g) => `- ${g.name} (${STATUS_WORDS[g.status]}): ${note.get(g.id) ?? g.why}`) : ["None."]),
    "",
    "NOT OPEN",
    ...settled.map((g) => `- ${g.name}: ${settledText(g)}`),
    skipped.length ? `- Doesn't apply: ${skipped.map((g) => g.name).join(", ")}.` : "",
  ].join("\n").trim();
}
