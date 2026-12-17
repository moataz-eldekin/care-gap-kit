import { NextResponse } from "next/server";
import { requireChartAccess } from "@/lib/auth";
import { toFhirBundle } from "@/lib/fhir";
import { errorResponse } from "@/lib/http";

/** GET /api/charts/[id]/fhir: the confirmed gaps as a FHIR R4 Bundle (DetectedIssue and draft ServiceRequest). No Sully call. */
export async function GET(_request: Request, ctx: RouteContext<"/api/charts/[id]/fhir">) {
  const access = await requireChartAccess((await ctx.params).id);
  if (access instanceof NextResponse) return access;
  if (!access.chart.review) return errorResponse({ title: "Nothing yet", message: "Check the chart first." }, 409);
  return new NextResponse(JSON.stringify(toFhirBundle(access.chart), null, 2), {
    headers: { "content-type": "application/fhir+json", "content-disposition": `attachment; filename="care-gaps-${access.chart.id.slice(0, 8)}.json"` },
  });
}
