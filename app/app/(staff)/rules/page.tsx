import { connection } from "next/server";
import { ExternalLink } from "lucide-react";
import { PageHeading } from "@/components/ui/Card";
import { requirePageUser } from "@/lib/auth";
import { formatDay } from "@/lib/format";
import { rules, testName, type Rule } from "@/lib/rules";

const whoText = (w: Rule["who"]) =>
  [
    w.sex ? (w.sex === "female" ? "Women" : "Men") : null,
    w.minAge && w.maxAge ? `ages ${w.minAge} to ${w.maxAge}` : w.minAge ? `age ${w.minAge} and over` : null,
    w.has ? `has ${w.has.replace(/_/g, " ")}` : null,
    w.minBmi ? `BMI ${w.minBmi} or more` : null,
    w.smoking?.packYears ? `${w.smoking.packYears} pack-years or more, smokes now or quit within ${w.smoking.quitWithinYears} years` : w.smoking?.ever ? "ever smoked" : null,
  ]
    .filter(Boolean)
    .join(", ")
    .replace(/^./, (c) => c.toUpperCase());

export default async function RulesPage() {
  await connection();
  await requirePageUser();
  const r = rules();
  return (
    <div className="flex flex-col">
      <section className="mx-auto w-full max-w-[1200px] px-6 pt-10 pb-12">
        <PageHeading before="The sample" highlight="rules">
          {r.rules.length} rules in our own words, from public USPSTF and CDC pages, checked on {formatDay(r.checkedOn)}. They live in config/rules.json: change them there.
        </PageHeading>
      </section>
      <section className="bg-cream">
        <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-6 py-12">
          <p className="rounded-[16px] border border-ink bg-paper p-5 text-[14px]">
            These are samples to build on. They are not HEDIS measures, not complete and not medical advice, and vaccines are not included. USPSTF, AHRQ, HHS and CDC do not endorse this app. Their pages are free to read at the links. Have a clinician review and edit the rules before any real use.
          </p>
          <p className="text-[14px] text-graphite">
            After a refusal, the app asks again in {r.askAgainAfter}. {r.askAgainNote} A check that runs out within {r.dueSoonDays} days is marked due soon. {r.dueSoonNote}
          </p>
          <div className="overflow-x-auto rounded-[16px] border border-fog bg-paper">
            <table className="w-full text-left text-[14px]">
              <thead className="border-b border-fog text-graphite">
                <tr>
                  <th className="px-4 py-3 font-normal">Check</th>
                  <th className="px-4 py-3 font-normal">Who</th>
                  <th className="px-4 py-3 font-normal">What counts, and for how long</th>
                  <th className="px-4 py-3 font-normal">Source</th>
                </tr>
              </thead>
              <tbody>
                {r.rules.map((x) => (
                  <tr key={x.key} className="border-b border-fog align-top last:border-0">
                    <td className="px-4 py-3 font-medium">{x.name}</td>
                    <td className="px-4 py-3">{whoText(x.who)}</td>
                    <td className="px-4 py-3">
                      {x.counts.filter((c) => !c.unnamed).map((c) => `${testName(c.test)}: ${c.every === "once" ? "one time" : c.every}`).join("; ")}
                      {x.needsAll ? " (both needed)" : ""}
                      {x.ours ? <span className="mt-1 block text-graphite">{x.ours}</span> : null}
                    </td>
                    <td className="px-4 py-3">
                      <a href={x.source.url} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1 underline">
                        {x.source.title} <ExternalLink aria-hidden className="mt-1 h-3 w-3 shrink-0" strokeWidth={1.5} />
                      </a>
                      <span className="block text-graphite">{x.source.date}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
