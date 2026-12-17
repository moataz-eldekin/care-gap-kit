/**
 * Step 4b: plain code checks every line M1 wrote against the gap it is about.
 *
 *   cited     each line is for one gap that was asked about
 *   numbers   every number is in the gap's own facts
 *   dates     every date is in the gap's own facts
 *   names     every test named belongs to the gap
 *   advice    no advice, reassurance or urgency ("important", "don't worry")
 *   private   the patient's line gives no result, condition, risk or family history
 *   plain     short, and the patient's line has no medical shorthand
 */
import { patientFacts } from "./explain";
import { bare } from "./gaps";
import { ruleFor, testName, testWords } from "./rules";
import type { CheckId, CheckResult, Flag, Gap, Issue, Line, Mention } from "./types";

export const CHECK_LABELS: Record<CheckId, string> = {
  cited: "One line per gap",
  numbers: "Every number is in the chart",
  dates: "Every date is in the chart",
  names: "Only the gap's own tests",
  advice: "No advice or reassurance",
  private: "Nothing private in the patient's message",
  plain: "Short, in plain words",
};

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DAY_WORDS = new RegExp(`\\b${MONTH_RE}\\s+\\d{1,2}(?:st|nd|rd|th)?\\b(?!,?\\s*\\d{4})`, "gi");
const DATE_WORDS = new RegExp(
  `\\b${MONTH_RE}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b|\\b${MONTH_RE}\\s+\\d{4}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b\\d{1,2}/\\d{1,2}/\\d{2,4}\\b|\\b\\d{1,2}/\\d{4}\\b|\\b(?:19|20)\\d{2}\\b`,
  "gi",
);
const WORD_NUMBERS: Record<string, string> = {
  once: "1",
  one: "1",
  yearly: "1",
  annual: "1",
  twice: "2",
  two: "2",
  three: "3",
  four: "4",
  five: "5",
  six: "6",
  seven: "7",
  eight: "8",
  nine: "9",
  ten: "10",
  twelve: "12",
};

/** Numbers in a text. A digit stuck to letters is part of a name (A1c, HPV16), not a number. */
export function numbersIn(text: string): string[] {
  return (text.match(/(?<![A-Za-z\d.])(?<![A-Za-z]-)\d+(?:\.\d+)?(?![A-Za-z\d])/g) ?? []).map((n) => String(Number(n)));
}
/** Dates as YYYY-MM-DD, YYYY-MM or YYYY. */
export function datesIn(text: string): string[] {
  const out: string[] = [];
  const mi = (m: string) => MONTHS.findIndex((x) => x.startsWith(m.toLowerCase().replace(".", "").slice(0, 3))) + 1;
  const pad = (n: number) => String(n).padStart(2, "0");
  let rest = text.replace(new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"), (_x, m, d, y) => (out.push(`${y}-${pad(mi(m))}-${pad(+d)}`), " "));
  rest = rest.replace(new RegExp(`\\b${MONTH_RE}\\s+(\\d{4})\\b`, "gi"), (_x, m, y) => (out.push(`${y}-${pad(mi(m))}`), " "));
  rest = rest.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (x) => (out.push(x), " "));
  rest = rest.replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{2,4})\b/g, (_x, m, d, y) => (out.push(`${y.length === 2 ? `20${y}` : y}-${pad(+m)}-${pad(+d)}`), " "));
  rest = rest.replace(/\b(\d{1,2})\/((?:19|20)\d{2})\b/g, (_x, m, y) => (out.push(`${y}-${pad(+m)}`), " "));
  for (const m of rest.matchAll(/\b((?:19|20)\d{2})\b/g)) out.push(m[1]);
  return out;
}

const ADVICE =
  /\b(don'?t worry|nothing to worry|no need to worry|important|essential|crucial|vital|urgent(?:ly)?|right away|as soon as possible|safe(?:ly|r)?|dangerous|serious|should be fine|reassur\w*|we (?:strongly )?recommend|you should|it is best|best for|protect\w*|early detection|stay healthy|peace of mind)\b/i;
const TEAM_ADVICE = /\b(don'?t worry|should be fine|reassur\w*|we (?:strongly )?recommend|strongly|immediately|order (?:a|an|the|new)|early detection|peace of mind|insurance|guideline\w*)\b/i;
const PRIVATE =
  /\b(diabet\w*|pre-?diabet\w*|positive|negative|reactive|nonreactive|abnormal|normal|results?|polyps?|adenoma\w*|nodule\w*|bi-?rads|lung-?rads|risk\w*|smok\w*|tobacco|pack-?years?|weight|bmi|overweight|obes\w*|brother|sister|mother|father|family|hysterectomy|colitis|diagnos\w*|declin\w*|refus\w*|age|insurance|cost|free)\b/i;
const SHORTHAND = /\b(FIT|gFOBT|sDNA|LDCT|DXA|DEXA|uACR|ACR|eGFR|AAA|HCV|CT|HPV|USPSTF|CDC|FHIR)\b/;

/** Everything one gap's note may draw on. */
export function notePool(g: Gap, flags: Flag[], mentions: Mention[]): string {
  const rule = ruleFor(g.rule);
  const byId = new Map(mentions.map((m) => [m.id, m]));
  return [
    g.name,
    bare(g.why),
    rule.name,
    rule.offer,
    rule.plain,
    ...flags.filter((f) => f.gap === g.id).map((f) => bare(f.text)),
    ...g.mentions
      .map((id) => byId.get(id))
      .filter(Boolean)
      .flatMap((m) => [m!.written, m!.quote, m!.result, m!.dateText, m!.repeatText, testName(m!.key)]),
  ]
    .filter(Boolean)
    .join(" ");
}

function checkText(text: string, pool: string, dates: string[], tests: Set<string>, at: { gap: string; part: "note" | "message" }): Issue[] {
  const out: Issue[] = [];
  const bad = (check: CheckId, why: string) => out.push({ check, ...at, text: `"${text}" ${why}` });
  for (const d of datesIn(text)) {
    // "October 2024" is right for October 2, 2024. A full date needs the same full date.
    if (!dates.some((x) => x === d || (d.length < x.length && x.startsWith(d)))) bad("dates", `gives the date ${d}, which this gap does not have.`);
  }
  const allowed = new Set(numbersIn(pool));
  for (const [w, n] of Object.entries(WORD_NUMBERS)) if (new RegExp(`\\b${w}\\b`, "i").test(pool)) allowed.add(n);
  for (const d of dates) d.split("-").forEach((x) => allowed.add(String(Number(x))));
  const bare = text.replace(DATE_WORDS, " ").replace(DAY_WORDS, " ");
  for (const n of numbersIn(bare)) if (!allowed.has(n)) bad("numbers", `has the number ${n}, which this gap does not have.`);
  const lower = pool.toLowerCase();
  let rest = text;
  for (const { re, test } of testWords()) {
    const hit = rest.match(re)?.[0];
    if (!hit) continue;
    rest = rest.replace(new RegExp(re.source, "gi"), " ");
    if (!tests.has(test) && !lower.includes(hit.toLowerCase())) bad("names", `names ${hit}, which this gap is not about.`);
  }
  return out;
}

export type LinesInput = { notes: Line[]; messages: Line[]; team: Gap[]; patient: Gap[]; flags: Flag[]; mentions: Mention[]; reviewDate: string };

export function runChecks({ notes, messages, team, patient, flags, mentions, reviewDate }: LinesInput): { checks: CheckResult[]; issues: Issue[] } {
  const issues: Issue[] = [];
  const today = [reviewDate];
  const missing = (gaps: Gap[], lines: Line[], part: "note" | "message") => {
    for (const g of gaps) if (!lines.some((l) => l.gap === g.id)) issues.push({ check: "cited", gap: g.id, part, text: `There is no ${part} for ${g.name}.` });
  };
  missing(team, notes, "note");
  missing(patient, messages, "message");
  for (const l of notes) {
    const g = team.find((x) => x.id === l.gap);
    if (!g || l.fallback) continue;
    const rule = ruleFor(g.rule);
    const at = { gap: g.id, part: "note" as const };
    const pool = notePool(g, flags, mentions);
    const tests = new Set([...rule.counts.map((c) => c.test), ...Object.keys(rule.notEnough ?? {}), ...(rule.followUp?.needs ?? [])]);
    issues.push(...checkText(l.text, pool, [...datesIn(pool), ...today], tests, at));
    const adv = l.text.match(TEAM_ADVICE)?.[0];
    if (adv) issues.push({ check: "advice", ...at, text: `"${l.text}" gives advice or pressure ("${adv}"). Say what the chart shows and what is missing.` });
    // The answer is plain code's: the line may not turn it around.
    if (/\bup to date\b/i.test(l.text) && !/up to date/i.test(g.why)) issues.push({ check: "cited", ...at, text: `"${l.text}" says up to date, but this gap is open.` });
    // "The 2022 colonoscopy ran out in 2025" makes no sense without the reason.
    const sooner = flags.find((x) => x.gap === g.id && x.kind === "shorter_repeat");
    if (sooner && g.status === "due" && !/\b(?:repeat|recheck|return)/i.test(l.text))
      issues.push({ check: "cited", ...at, text: `"${l.text}" does not say why it ran out early. Say: ${bare(sooner.text)}` });
    if (g.status === "look" && /\b(?:is|are|now|over)\s?(?:due|overdue)\b/i.test(l.text) && !/\bis due\b/i.test(g.why))
      issues.push({ check: "cited", ...at, text: `"${l.text}" says the test is due, but this gap needs a person to look first.` });
    if (l.text.split(/\s+/).length > 55) issues.push({ check: "plain", ...at, text: `"${l.text}" is too long. Use at most 40 words.` });
  }
  for (const l of messages) {
    const g = patient.find((x) => x.id === l.gap);
    if (!g || l.fallback) continue;
    const at = { gap: g.id, part: "message" as const };
    const f = patientFacts(g, flags, mentions, reviewDate);
    const pool = [f.name, f.offer, f.last, f.ordered, f.booked].filter(Boolean).join(" ");
    const tests = new Set(g.missing.length ? g.missing : g.again ? [g.again] : ruleFor(g.rule).counts.map((c) => c.test));
    issues.push(...checkText(l.text, pool, datesIn(pool), tests, at));
    const adv = l.text.match(ADVICE)?.[0];
    if (adv) issues.push({ check: "advice", ...at, text: `"${l.text}" gives advice or pressure ("${adv}"). Say what is due, nothing more.` });
    const bare = l.text.replace(/\b(?:no|any|have|seen|received|get|got)\s+(?:\w+\s+){0,2}results?\b/gi, " ").replace(/\bwe (?:do not|don't) have (?:\w+\s+)?results?\b/gi, " ");
    const priv = bare.match(PRIVATE)?.[0];
    if (priv && !pool.toLowerCase().includes(priv.toLowerCase())) issues.push({ check: "private", ...at, text: `"${l.text}" says something private ("${priv}"). Name the test and the dates only.` });
    const short = l.text.match(SHORTHAND)?.[0];
    if (short && !new RegExp(`\\b${short}\\b`).test(pool)) issues.push({ check: "plain", ...at, text: `"${l.text}" uses ${short}. Use the plain name: ${f.name}.` });
    if (l.text.split(/\s+/).length > 40) issues.push({ check: "plain", ...at, text: `"${l.text}" is too long. Use at most 30 words.` });
    if (/\b(?:is|are) up to date\b|not due\b/i.test(l.text)) issues.push({ check: "cited", ...at, text: `"${l.text}" says it is not due, but this gap is due.` });
  }
  const checks: CheckResult[] = (Object.keys(CHECK_LABELS) as CheckId[]).map((id) => {
    const n = issues.filter((i) => i.check === id).length;
    return { id, label: CHECK_LABELS[id], pass: !n, detail: n ? `${n} problem${n === 1 ? "" : "s"}` : "Passed" };
  });
  return { checks, issues };
}
