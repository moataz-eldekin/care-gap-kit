/**
 * Step 4: Sully M1 writes one line per open gap, from what plain code decided. It never sees the pages.
 *
 *   notes     for the care team: why the gap is open and what is missing (gaps that are due or need a look)
 *   messages  for the patient: what is due (gaps that are due only)
 *
 * M1 gets two separate blocks. The patient block holds only the plain name of the test and its last or
 * ordered date: no result, no diagnosis, no family history, so none of it can reach the message.
 * Plain code checks every line (lib/checks.ts), asks for one rewrite, then uses its own line.
 */
import { an, bare, whenText } from "./gaps";
import { ruleFor, testPlain } from "./rules";
import { longDay } from "./format";
import { M1_MODEL, SullyError, chat, type ChatMessage, type ChatRequest } from "./sully";
import type { ApiCall, Chart, Flag, Gap, Line, Mention } from "./types";

export function systemPrompt(): string {
  return `You write short lines about gaps in a patient's preventive care. Plain code has already read the chart and decided every gap. You only put its answer into words. Never change an answer.

Write two lists.

1. "notes": one line for the care team per gap in CARE TEAM GAPS.
- One or two short sentences, at most 40 words: why the gap is open, then what the chart is missing.
- Use only what that gap's entry says. Keep every date, number and test name as given.
- Do not say what to order or do. Say what is missing or what is not settled.
- If a page asked for an earlier repeat, say so and give the time it asked for.
- When the status is "needs a look", say what a person must settle. Do not say the test is due.

2. "messages": one line for the patient per gap in PATIENT GAPS.
- One sentence, at most 30 words, plain words, friendly, starting with "You are due for" or "It is time for".
- Use only what that gap's PATIENT GAPS entry says: the plain name, the choice of tests, the last date, the order date.
- If there is a last date, you may say when the last one was. If one was ordered, you may say we ordered it and have no report yet. If one is already booked, say the day it is booked for.
- Never give a reason, a risk, a result, a condition or a diagnosis. Never mention diabetes, smoking, weight, age or family.

Both lists:
- Never add a test, a date, a number, a place, a person, a cost or a guideline name that the entry does not give.
- No medical advice and no reassurance: no "important", "recommended", "don't worry", "normal", "safe", "serious".
- No ids and no page numbers in the text.

Return JSON only:
{"notes": [{"gap": "G1", "text": "..."}], "messages": [{"gap": "G1", "text": "..."}]}
One note per gap in CARE TEAM GAPS and one message per gap in PATIENT GAPS, in the order given.`;
}

/** What the patient line may use. Also the pool its check reads. */
export type PatientFacts = { name: string; offer: string; last: string | null; ordered: string | null; booked: string | null };

export function patientFacts(g: Gap, flags: Flag[], mentions: Mention[], reviewDate: string): PatientFacts {
  const rule = ruleFor(g.rule);
  const byId = new Map(mentions.map((m) => [m.id, m]));
  const keys = new Set(g.missing.length ? g.missing : g.again ? [g.again] : rule.counts.map((c) => c.test));
  const last = g.mentions
    .map((id) => byId.get(id)!)
    .filter((m) => m?.kind === "test" && m.status === "done" && !m.incomplete && !m.forOther && m.when && keys.has(m.key))
    .sort((a, b) => a.when!.to.localeCompare(b.when!.to))
    .pop();
  const orderFlag = flags.find((f) => f.gap === g.id && f.kind === "ordered");
  const order = orderFlag?.mentions.map((id) => byId.get(id)!).find((m) => m?.status === "ordered" && (!g.again || m.key === g.again));
  const booked = order?.when && order.when.from > reviewDate ? whenText(order.when) : null;
  const offer = g.missing.length ? g.missing.map(testPlain).join(" and a ") : g.again ? testPlain(g.again) : rule.offer;
  return {
    name: g.missing.length ? testPlain(g.missing[0]) : g.again ? testPlain(g.again) : rule.plain,
    offer: /^an? |^the /.test(offer) ? offer : an(offer),
    last: last ? `${testPlain(last.key)}, ${whenText(last.when)}` : null,
    booked: booked ? `${testPlain(order!.key)}, ${booked}` : null,
    ordered: booked ? null : order?.when && !order.noted ? `${testPlain(order.key)}, ${whenText(order.when)}` : order ? testPlain(order.key) : null,
  };
}

export function linesMessage(chart: Pick<Chart, "patient" | "reviewDate">, team: Gap[], patient: Gap[], flags: Flag[], mentions: Mention[]): string {
  const entry = (g: Gap) => {
    const mine = flags.filter((f) => f.gap === g.id);
    return [`${g.id} | ${g.name} | status: ${g.status === "due" ? "due" : "needs a look"}`, `  Why: ${bare(g.why)}`, ...mine.map((f) => `  Also: ${bare(f.text)}`)].join("\n");
  };
  const say = (g: Gap) => {
    const f = patientFacts(g, flags, mentions, chart.reviewDate);
    return [
      `${g.id} | ${f.offer.includes(" or ") ? `${f.name} | can be: ${f.offer}` : f.offer}`,
      f.last ? `  Last one: ${f.last}` : null,
      f.ordered ? `  Ordered, no report yet: ${f.ordered}` : null,
      f.booked ? `  Already booked for: ${f.booked}` : null,
    ]
      .filter(Boolean)
      .join("\n");
  };
  return `Today: ${longDay(chart.reviewDate)}.

CARE TEAM GAPS
${team.length ? team.map(entry).join("\n") : "(none)"}

PATIENT GAPS
${patient.length ? patient.map(say).join("\n") : "(none)"}`;
}

export function linesRequest(messages: ChatMessage[]): ChatRequest {
  return { model: M1_MODEL, messages, response_format: { type: "json_object" }, temperature: 0, max_completion_tokens: 3000, reasoning_effort: "none" };
}

export function rewriteMessage(issues: Array<{ text: string; gap?: string; part?: string }>): string {
  return `The app checked your lines and found these problems:
${issues
  .slice(0, 24)
  .map((i) => `- ${i.gap ? `${i.gap} (${i.part}): ` : ""}${i.text}`)
  .join("\n")}

Return every note and message again in the same JSON shape and fix every problem. Use only what each entry gives.`;
}

export async function callLines(messages: ChatMessage[], label: string): Promise<{ raw: unknown; call: ApiCall }> {
  const { content, call } = await chat(linesRequest(messages), label);
  const raw = parseJson(content);
  if (!raw)
    throw new SullyError({ title: "The lines could not be read", message: "M1 did not return valid JSON. Run it again; the request is in the API calls panel.", requestId: call.requestId }, call);
  return { raw, call };
}

export function parseJson(text: string): unknown {
  const t = text
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```\s*$/, "");
  try {
    return JSON.parse(t);
  } catch {
    const a = t.indexOf("{");
    const b = t.lastIndexOf("}");
    if (a < 0 || b <= a) return undefined;
    try {
      return JSON.parse(t.slice(a, b + 1));
    } catch {
      return undefined;
    }
  }
}

/** Ids and page numbers written into the text are removed, and long dashes become commas. */
export function cleanText(t: string): string {
  return t
    .replace(/[[(]\s*["']?[GFP]\d+["']?(\s*,\s*["']?[GFP]\d+["']?)*\s*[\])]/g, " ")
    .replace(/^\s*G\d+\s*[:|-]\s*/, "")
    .replace(/\(\s*(?:p|pp|page|pages)\.?\s*\d+(?:\s*(?:,|and|-)\s*\d+)*\s*\)/gi, " ")
    .replace(/\(page\s+\d+\)/gi, " ")
    .replace(/,?\s+(?:on\s+)?page\s+\d+/gi, "")
    .replace(/\s*—\s*/g, ", ")
    .replace(/–/g, "-")
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:!?])/g, "$1")
    .trim();
}

/** M1's JSON to lines, keeping only the gaps that were asked about. */
export function validateLines(raw: unknown, team: Gap[], patient: Gap[]): { notes: Line[]; messages: Line[] } {
  const r = (raw ?? {}) as { notes?: unknown; messages?: unknown };
  const pick = (v: unknown, gaps: Gap[]) => {
    const list = Array.isArray(v) ? (v as Array<Record<string, unknown>>) : [];
    return gaps.flatMap((g): Line[] => {
      const x = list.find(
        (y) =>
          y &&
          String(y.gap ?? "")
            .trim()
            .toUpperCase() === g.id,
      );
      const text = typeof x?.text === "string" ? cleanText(x.text).slice(0, 500) : "";
      return text.length >= 8 ? [{ gap: g.id, text, fallback: false }] : [];
    });
  };
  return { notes: pick(r.notes, team), messages: pick(r.messages, patient) };
}

// ---------- Plain code's own lines (used when M1's line fails a check, or with no M1 call) ----------

export const fallbackNote = (g: Gap): Line => ({ gap: g.id, text: cleanText(bare(g.why)), fallback: true });

export function fallbackPatientLine(g: Gap, flags: Flag[], mentions: Mention[], reviewDate: string): Line {
  const f = patientFacts(g, flags, mentions, reviewDate);
  const tail = f.booked
    ? ` It is booked for ${f.booked.split(", ").slice(1).join(", ")}.`
    : f.ordered
      ? ` We ordered it${f.ordered.includes(", ") ? ` (${f.ordered.split(", ").slice(1).join(", ")})` : ""} and have no report yet.`
      : f.last
        ? ` The last one we have is from ${f.last.split(", ").slice(1).join(", ")}.`
        : "";
  return { gap: g.id, text: `You are due for ${f.offer}.${tail}`, fallback: true };
}
