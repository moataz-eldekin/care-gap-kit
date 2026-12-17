import { NextResponse } from "next/server";
import { requireApiUser } from "@/lib/auth";
import { worklistCsv } from "@/lib/csv";
import { listCharts } from "@/lib/store";

/** GET /api/worklist: every open gap across your patients, as CSV. The admin gets everyone's. No Sully call. */
export async function GET() {
  const user = await requireApiUser();
  if (user instanceof NextResponse) return user;
  const charts = (await listCharts()).filter((c) => user.role === "admin" || c.provider.id === user.id);
  return new NextResponse(worklistCsv(charts), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="care-gaps.csv"', "cache-control": "no-store" } });
}
