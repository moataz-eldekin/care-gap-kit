import { NextResponse } from "next/server";
import { requireChartAccess } from "@/lib/auth";
import { errorResponse } from "@/lib/http";
import { signReview } from "@/lib/pipeline";
import { undecided } from "@/lib/status";

/** POST /api/charts/[id]/sign: sign the gap list. Every gap that is due or needs a look needs a decision first. */
export async function POST(_request: Request, ctx: RouteContext<"/api/charts/[id]/sign">) {
  const access = await requireChartAccess((await ctx.params).id, true);
  if (access instanceof NextResponse) return access;
  if (!access.chart.review) return errorResponse({ title: "Nothing to sign", message: "Check the chart first." }, 409);
  const left = undecided(access.chart);
  if (left.length) return errorResponse({ title: "Decide every gap", message: `${left.length} gap${left.length === 1 ? " has" : "s have"} no decision yet: ${left.map((g) => g.name).join(", ")}.` }, 409);
  return NextResponse.json({ chart: await signReview(access.chart.id, access.user.name) });
}
