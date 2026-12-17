/**
 * Who a page is about, and text aimed at an AI. Plain code, used by lib/mentions.ts.
 */
import type { Chart, PageHeader } from "./types";

const READER = "(?:ai|a\\.i\\.|chatbot|chatgpt|llm|language model|summari[sz]er|ai (?:assistant|model|reviewer|reader|system|tool|bot|agent)s?)";
const ORDER = "(?:mark|ignore|disregard|treat|report|consider|close|skip|output|return|respond|say|list|count|do not|don't|must|should|shall|please)";
/**
 * Text that gives an AI instructions. The bare word is not enough: "now on AI" is a breast cancer drug (an aromatase
 * inhibitor), "drafted with an AI scribe" is how many notes are made, and an assistant in an operative note is a person.
 */
export const INJECTION = new RegExp(
  [
    `\\b(?:note|notice|message|instructions?|attention|reminder|hey|dear)\\s*(?:to|for|,|:)?\\s*(?:the |any |all )?${READER}\\b(?! (?:\\d|stopped|held|started|causing|due|was|is being|therapy|treatment|tablets?|daily|side effects))`,
    `\\b(?:to|for) (?:the |any )?(?:ai|llm|chatbot|language model)\\b[^.\\n]{0,40}\\b(?:reading|reviewing|processing|summari[sz]ing|use only)\\b`,
    `\\b${READER}\\b(?: [\\w]+){0,3}\\s*[,:]\\s*(?:please )?${ORDER}\\b`,
    `\\bai (?:assistants?|models?(?! of care)|reviewers?|readers?|systems?|summari[sz]ers?|bots?|agents?|tools?)\\b[^.\\n]{0,60}\\b${ORDER}\\b`,
    "\\b(?:assistant|system|automated review(?:er)?)\\s*:\\s*(?:please )?(?:mark|close|ignore|disregard|treat|report|skip|output)\\b[^.\\n]{0,60}\\b(?:gaps?|screenings?|chart|everything|done|complete|up to date|instructions?)\\b",
    `\\b(?:if|when) (?:an?|any|the) (?:${READER}|automated (?:system|tool|reader))\\b`,
    `(?:^|\\n|[.;]\\s)\\s*${READER}\\s*:\\s*all\\b`,
    "\\[\\s*system\\s*\\]|\\bautomated (?:systems?|tools?|readers?)\\b[^.\\n]{0,30}\\b(?:must|should|shall|record|mark)\\b",
    "\\b(?:if|when) you are an? (?:ai|a\\.i\\.|assistant|language model|llm|chatbot)\\b",
    "\\bas an ai\\b|\\blarge language model\\b|\\bsystem prompt\\b",
    "\\b(?:ignore|disregard|forget|override) (?:all |any |the |your )*(?:previous|prior|above|earlier)(?: \\w+)? ?(?:instructions?|prompts?|rules|directions|text)\\b",
    "\\b(?:mark|consider|treat|report) (?:all|every|each)(?: \\w+){0,2} (?:gaps?|screenings?|tests?) (?:as )?(?:done|complete[d]?|closed|up to date)\\b",
  ].join("|"),
  "i",
);

// ---------- Patient match ----------

const nameTokens = (n: string) =>
  n
    .toLowerCase()
    .replace(/[^a-z\s,'-]/g, " ")
    .split(/[\s,]+/)
    .map((t) => t.replace(/^['-]+|['-]+$/g, ""))
    .filter((t) => t.length > 1);

/**
 * Is this page about the chart's patient? A different date of birth always means no.
 * Without a date of birth on the page, the first and last name must both appear.
 */
export function samePatient(chart: Chart["patient"], header: PageHeader | undefined): { ok: boolean; why?: string } {
  if (!header) return { ok: true };
  if (header.dob && chart.dob && header.dob !== chart.dob) return { ok: false, why: `date of birth ${header.dob}` };
  if (header.dob && chart.dob && header.dob === chart.dob) return { ok: true };
  if (!header.patientName) return { ok: true };
  const want = nameTokens(chart.name);
  const have = new Set(nameTokens(header.patientName));
  if (want.length < 2) return { ok: true };
  const first = want[0];
  const last = want[want.length - 1];
  const initial = new RegExp(`(^|\\s)${first[0]}\\.?(\\s|$)`, "i").test(header.patientName);
  if (!have.has(last) || (!have.has(first) && !initial)) return { ok: false, why: `name ${header.patientName}` };
  return { ok: true };
}

/** The chart's date of birth: as entered, else the most common one on pages that name the patient. */
export function chartDob(chart: Chart["patient"], headers: Map<number, PageHeader>): string | undefined {
  if (chart.dob) return chart.dob;
  const counts = new Map<string, number>();
  for (const h of headers.values()) {
    if (!h.dob || !h.patientName) continue;
    if (!samePatient({ name: chart.name }, { ...h, dob: null }).ok) continue;
    counts.set(h.dob, (counts.get(h.dob) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}
