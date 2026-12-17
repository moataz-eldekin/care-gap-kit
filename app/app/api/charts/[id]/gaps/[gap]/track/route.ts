import { NextResponse } from "next/server";
import { requireChartAccess } from "@/lib/auth";
import { errorResponse, readJsonBody } from "@/lib/http";
import { setTracking } from "@/lib/pipeline";
import type { Tracking } from "@/lib/types";

const STATES: Tracking[] = ["to_do", "contacted", "scheduled", "done"];

/**
 * PUT /api/charts/[id]/gaps/[gap]/track: move an open gap along.
 *   {state}   to_do, contacted, scheduled or done
 * Does not clear the sign-off. Owner only. No Sully call.
 */
export async function PUT(request: Request, ctx: RouteContext<"/api/charts/[id]/gaps/[gap]/track">) {
  const { id, gap } = await ctx.params;
  const access = await requireChartAccess(id, true);
  if (access instanceof NextResponse) return access;
  const g = access.chart.review?.gaps.find((x) => x.id === gap);
  if (g?.decision?.action !== "confirm") return errorResponse({ title: "Confirm it first", message: "Only gaps you marked open are tracked." }, 409);
  const state = String((await readJsonBody(request))?.state ?? "") as Tracking;
  if (!STATES.includes(state)) return errorResponse({ title: "Pick a state", message: "Choose to do, contacted, scheduled or done." });
  return NextResponse.json({ chart: await setTracking(id, g.id, state, access.user.name) });
}
