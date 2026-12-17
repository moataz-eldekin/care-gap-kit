/** Shared helpers: one chart from the facts Text to JSON would return, and open() / shut() to check one answer. */
import { buildGaps } from "../lib/gaps";
import { buildMentions } from "../lib/mentions";
import type { Chart } from "../lib/types";

const REVIEW = "2026-12-14";
export type Test = { test: string; q: string; w?: string; status?: string; date?: string; result?: string; repeat?: string; incomplete?: boolean; reporter?: string; other?: string };
type Item = { item: string; q: string; w?: string; state?: string; other?: string };
export type Smoke = { q: string; status?: string; py?: number; ppd?: number; years?: number; quit?: string };
/** One page: the facts Text to JSON would return, and its text (made from the quotes unless given). */
export type Pg = { kind?: string; type?: string; date?: string; text?: string; tests?: Test[]; history?: Item[]; smoking?: Smoke[]; bmi?: number[] };
export type Who = { age: number; sex: string };

export function run(who: Who, pages: Pg[]) {
  const dob = `${2026 - who.age}-03-10`;
  const raw = { pages: [] as unknown[], tests: [] as unknown[], history: [] as unknown[], smoking: [] as unknown[], bmi: [] as unknown[] };
  const list = pages.map((p, i) => {
    const page = i + 1;
    const date = p.date ?? "2026-10-01";
    raw.pages.push({ page, patient_name: "Alex Doe", dob, document_type: p.type ?? "Note", date_of_service: date, doc_kind: p.kind ?? "visit_note", author: null, facility: null });
    for (const t of p.tests ?? [])
      raw.tests.push({
        page,
        test: t.test,
        written: t.w ?? t.q,
        status: t.status ?? "done",
        date: t.date ?? null,
        result: t.result ?? null,
        repeat: t.repeat ?? null,
        incomplete: t.incomplete ?? false,
        reporter: t.reporter ?? "record",
        for_other: t.other ?? null,
        quote: t.q,
      });
    for (const h of p.history ?? []) raw.history.push({ page, item: h.item, state: h.state ?? "has", for_other: h.other ?? null, written: h.w ?? h.q, quote: h.q });
    for (const s of p.smoking ?? [])
      raw.smoking.push({ page, status: s.status ?? null, pack_years: s.py ?? null, packs_per_day: s.ppd ?? null, years: s.years ?? null, quit: s.quit ?? null, quote: s.q });
    for (const b of p.bmi ?? []) raw.bmi.push({ page, value: b, quote: `BMI ${b}` });
    const lines = p.text ? [p.text] : [...(p.tests ?? []), ...(p.history ?? []), ...(p.smoking ?? [])].map((x) => x.q);
    const day = `${date.slice(5, 7)}/${date.slice(8)}/${date.slice(0, 4)}`;
    return { n: page, text: ["Patient: Alex Doe", `Date: ${day}`, ...lines, ...(p.bmi ?? []).map((b) => `BMI ${b}`)].join("\n"), source: "text" as const, status: "ok" as const };
  });
  const chart = { patient: { name: "Alex Doe", dob, sex: who.sex }, pages: list, reviewDate: REVIEW } as unknown as Chart;
  return buildGaps(buildMentions(chart, [{ pages: list.map((p) => p.n), raw }]), chart);
}

export const W: Who = { age: 56, sex: "female" },
  M: Who = { age: 56, sex: "male" },
  O: Who = { age: 67, sex: "female" },
  OM: Who = { age: 67, sex: "male" };
export const Dm: Pg = { history: [{ item: "diabetes", q: "Type 2 diabetes" }] };
export const SMK: Pg = { smoking: [{ q: "Current smoker, 35 pack-years", status: "current", py: 35 }] };
export const FS: Pg = { smoking: [{ q: "Former smoker", status: "former" }] };
export const T = (test: string, q: string, date?: string, result?: string, x: Partial<Test> = {}): Test => ({ test, q, date, result, ...x });

export let count = 0;
export const failed: string[] = [];
export const opened: string[] = [];
export const gapOf = (who: Who, pages: Pg[], rule: string) => run(who, pages).gaps.find((x) => x.rule === rule)!;
export function open(name: string, who: Who, pages: Pg[], rule: string) {
  count++;
  const g = gapOf(who, pages, rule);
  if (g.status !== "due" && g.status !== "look") failed.push(`CLOSED BY MISTAKE  ${rule} | ${name}: ${g.status}. ${g.why}`);
}
export function shut(name: string, who: Who, pages: Pg[], rule: string, want = "up_to_date") {
  count++;
  const g = gapOf(who, pages, rule);
  if (g.status !== want) failed.push(`LEFT OPEN  ${rule} | ${name}: ${g.status}, want ${want}. ${g.why}`);
}
