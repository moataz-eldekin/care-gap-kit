import { connection } from "next/server";
import { NewChartForm } from "@/components/chart/NewChartForm";
import { PageHeading } from "@/components/ui/Card";
import { requirePageUser } from "@/lib/auth";
import { listSamples } from "@/lib/samples";

export default async function NewChartPage() {
  await connection();
  await requirePageUser("provider");
  const samples = await listSamples();
  return (
    <div className="flex flex-col">
      <section className="mx-auto w-full max-w-[1200px] px-6 pt-10 pb-12">
        <PageHeading before="New" highlight="chart">
          Upload one patient&apos;s past notes, reports, labs and letters as a PDF, scans, photos or text, or start from a sample patient. Pages are read on this server first. Nothing goes to Sully until you press Check the chart.
        </PageHeading>
      </section>
      <section className="bg-cream">
        <div className="mx-auto w-full max-w-[1200px] px-6 py-12">
          <NewChartForm samples={samples} />
        </div>
      </section>
    </div>
  );
}
