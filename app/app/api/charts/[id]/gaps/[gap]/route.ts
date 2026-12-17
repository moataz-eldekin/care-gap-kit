import { NextResponse } from "next/server";
import { requireChartAccess } from "@/lib/auth";
import { todayIso } from "@/lib/dates";
import { errorResponse, readJsonBody } from "@/lib/http";
import { setDecision } from "@/lib/pipeline";
import { checkProof } from "@/lib/proof";
import type { DecisionAction } from "@/lib/types";

const ACTIONS: DecisionAction[] = ["confirm", "close", "declined", "not_applicable"];

/**
 * PUT /api/charts/[id]/gaps/[gap]: a person's decision on one gap.
 *   {action, test?, doneOn?, note?}
 *   confirm         it is open: act on it
 *   close           it was done: needs the test, the day (YYYY-MM-DD) and where the proof is. A test that
 *                   would already have run out does not close the gap. A gap that is open because of a result
 *                   needs a follow-up test done after that result. A gap with two tests missing needs both
 *                   (bothDone: true), with the older date.
 *   declined        the patient said no
 *   not_applicable  the rule does not fit this patient: needs a reason
 * DELETE clears it. Any change clears the sign-off. Owner only. No Sully call.
 */
export async function PUT(request: Request, ctx: RouteContext<"/api/charts/[id]/gaps/[gap]">) {
  const { id, gap } = await ctx.params;
  const access = await requireChartAccess(id, true);
  if (access instanceof NextResponse) return access;
  const g = access.chart.review?.gaps.find((x) => x.id === gap);
  if (!g) return errorResponse({ title: "Not found", message: "That gap is not on this list." }, 404);
  const body = await readJsonBody(request);
  const action = String(body?.action ?? "") as DecisionAction;
  if (!ACTIONS.includes(action)) return errorResponse({ title: "Pick a decision", message: "Choose open, closed with proof, declined or doesn't apply." });
  const note = String(body?.note ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  let test: string | null = null;
  let doneOn: string | null = null;
  if (action === "close") {
    doneOn = String(body?.doneOn ?? "").trim();
    const proof = checkProof(g, { test: body?.test, doneOn, note, bothDone: body?.bothDone === true }, { dob: access.chart.patient.dob, review: access.chart.reviewDate, today: todayIso() });
    if ("title" in proof) return errorResponse(proof);
    test = proof.test;
  }
  if (action === "not_applicable" && note.length < 3) return errorResponse({ title: "Add a reason", message: "Say why the rule does not fit this patient." });
  return NextResponse.json({ chart: await setDecision(id, g.id, { action, test, doneOn, note, by: access.user.name }) });
}

export async function DELETE(_request: Request, ctx: RouteContext<"/api/charts/[id]/gaps/[gap]">) {
  const { id, gap } = await ctx.params;
  const access = await requireChartAccess(id, true);
  if (access instanceof NextResponse) return access;
  return NextResponse.json({ chart: await setDecision(id, gap, null) });
}
