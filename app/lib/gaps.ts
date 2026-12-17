/**
 * Step 3b: plain code applies each rule in config/rules.json to the facts. No model here.
 *
 * Every rule ends in one of five answers:
 *   not_applicable  age, sex, history, smoking or BMI puts the patient outside the rule
 *   up_to_date      a test that counts was done in time, and the page that proves it
 *   declined        the patient said no within the last year
 *   due             nothing in the chart shows it was done in time
 *   look            the chart does not settle it
 *
 * When in doubt the answer is "look", never "up to date": a gap closed by mistake is a test nobody orders.
 * So a test closes a gap only with words that are on the page, its own date, a result that reads as normal
 * (lib/results.ts), and more than someone's word for it. A date that could fall on either side of the line,
 * a result plain code does not know, and a page that disagrees with itself all go to a person.
 */
import { LOW_OCR_CONFIDENCE } from "./config";
import { addDays } from "./dates";
import { formatDay, longDay } from "./format";
import { DOC_WORDS, type Built } from "./mentions";
import { rules, testName, type Rule } from "./rules";
import { NEEDS_RESULT, sugar } from "./results";
import { ageOn, parseLength, shift, type Unit } from "./when";
import type { Chart, Flag, FlagKind, Gap, GapStatus, Mention, When } from "./types";

type Draft = { kind: FlagKind; severity: Flag["severity"]; text: string; ms: Mention[] };
type Answer = { status: GapStatus; why: string; next?: string | null; ms: Mention[]; missing?: string[]; flags: Draft[]; followUp?: { after: string | null }; again?: string };

const add = (day: string, length: string): string => {
  const m = length.match(/^(\d+)([dwmy])$/);
  if (m) return shift(day, Number(m[1]), m[2] as Unit);
  const l = parseLength(length);
  return l ? shift(day, l.n, l.unit) : day;
};
/** A test's name inside a sentence: "colonoscopy", "Pap test", "FIT stool test". */
const low = (key: string): string => {
  const n = testName(key);
  return /^[A-Z][a-z]/.test(n) && !n.startsWith("Pap") ? n[0].toLowerCase() + n.slice(1) : n;
};
/** "an A1c", "an HPV test", "a urine albumin". */
export const an = (s: string) => `${/^(?:[aei]|o(?!ne)|u(?!rin)|hpv\b|hcv\b|ldct\b|mri\b)/i.test(s) ? "an" : "a"} ${s}`;
const lengthText = (l: string): string => {
  const m = l.match(/^(\d+)([dwmy])$/);
  const word = m ? { d: "day", w: "week", m: "month", y: "year" }[m[2] as Unit] : "";
  return m ? `${m[1]} ${word}${m[1] === "1" ? "" : "s"}` : l;
};
/** "March 2019", "2019" or "June 11, 2019", as exact as the chart is. */
export function whenText(w: When | null | undefined): string {
  if (!w) return "an unknown date";
  if (w.from === w.to) return longDay(w.from);
  if (w.from.endsWith("-01-01") && w.to.endsWith("-12-31") && w.from.slice(0, 4) === w.to.slice(0, 4)) return w.from.slice(0, 4);
  if (w.from.slice(0, 7) === w.to.slice(0, 7)) return longDay(w.from).replace(/ \d+,/, "");
  return `between ${longDay(w.from)} and ${longDay(w.to)}`;
}

/**
 * The same sentence without where it was found. M1 and the checks use this one: a page's own date next to
 * a test reads like the test's date, and it is the easiest mistake to make.
 */
export function bare(text: string): string {
  return text
    .replace(/\s*\((?:the|Records)\s[^()]*?,\s*page \d+\)/g, "")
    .replace(/ of [A-Z][a-z]{2} \d{1,2}, \d{4}, page \d+/g, "")
    .replace(/, page \d+/g, "");
}

export type Facts = { age: number | null; sex: string | undefined; dob: string | undefined; review: string; mentions: Mention[]; where: (m: Mention) => string };

const byDate = (a: Mention, b: Mention) => (a.when?.to ?? a.pageDate ?? "").localeCompare(b.when?.to ?? b.pageDate ?? "") || a.page - b.page;
const byPage = (a: Mention, b: Mention) => (a.pageDate ?? "").localeCompare(b.pageDate ?? "") || a.page - b.page;

/** Has the patient got it? The latest word wins when pages disagree, and the disagreement is kept. */
function historyOf(f: Facts, key: string): { has: boolean; sure: boolean; said: Mention[]; conflict: boolean } {
  const said = f.mentions.filter((m) => m.kind === "history" && m.key === key && !m.forOther).sort(byPage);
  const yes = said.filter((m) => m.state === "has");
  const no = said.filter((m) => m.state === "ruled_out");
  return { has: yes.length > 0, sure: yes.some((m) => !m.unsure), said: yes.length ? yes : no, conflict: yes.length > 0 && no.length > 0 };
}

type Eligible = { ok: true; flags: Draft[]; look?: string; ms: Mention[] } | { ok: false; why: string; ms: Mention[]; look?: boolean; flags: Draft[]; byNumbers?: boolean };

/** Who the rule is for. */
function eligible(rule: Rule, f: Facts): Eligible {
  const w = rule.who;
  const flags: Draft[] = [];
  const used: Mention[] = [];
  const no = (why: string, ms: Mention[] = []): Eligible => ({ ok: false, why, ms, flags: [] });
  // Out by age, smoking or weight: an abnormal result already in the chart still matters (see applyRule).
  const out = (why: string, ms: Mention[] = []): Eligible => ({ ok: false, why, ms, flags: [], byNumbers: true });
  /** A page names something that would take the patient out of the rule, and the words do not settle it. */
  const doubt = (what: string, m: Mention): Eligible => ({
    ok: false,
    look: true,
    why: `The words do not settle ${what}: "${m.written}" (${f.where(m)}).`,
    ms: [m],
    flags: [{ kind: "history", severity: "medium", text: `"${m.written}" in ${f.where(m)} needs a person to read it.`, ms: [m] }],
  });

  if (w.sex && (f.sex === "male" || f.sex === "female") && f.sex !== w.sex) return no(`The rule is for ${w.sex === "female" ? "women" : "men"}.`);

  if (w.has) {
    const h = historyOf(f, w.has);
    if (!h.has) {
      const near = ["prediabetes", "gestational_diabetes"].map((k) => historyOf(f, k)).find((x) => x.has);
      return no(near ? `The chart says ${near.said[0].written}, not diabetes.` : `No ${w.has.replace(/_/g, " ")} in the chart.`, near?.said.slice(0, 1) ?? h.said.slice(0, 1));
    }
    if (!h.said.some((m) => !m.unsure || m.afterNo)) return doubt(`whether the patient has ${w.has.replace(/_/g, " ")}`, h.said[h.said.length - 1]);
    used.push(h.said[h.said.length - 1]);
    if (h.conflict)
      flags.push({
        kind: "history",
        severity: "high",
        text: `One page says the patient has ${w.has.replace(/_/g, " ")} and another says they do not.`,
        ms: f.mentions.filter((m) => m.kind === "history" && m.key === w.has && !m.forOther),
      });
  }

  // History that takes the patient out of the rule, or hands the decision to a clinician.
  for (const [key, why] of Object.entries(rule.clinicianDecides ?? {})) {
    if ((rule.settledBy?.[key] ?? []).some((k) => historyOf(f, k).has)) continue;
    const h = historyOf(f, key);
    if (!h.has) continue;
    const m = h.said[h.said.length - 1];
    if (f.age != null && w.minAge && f.age < w.minAge && f.age < 18) break;
    return {
      ok: false,
      look: true,
      why: `The chart shows ${why}. The standard schedule may not fit, so a clinician decides.`,
      ms: [m],
      flags: [{ kind: "history", severity: "medium", text: `"${m.written}" in ${f.where(m)}. The rule is written for people without it.`, ms: [m] }],
    };
  }
  for (const [key, why] of Object.entries(rule.doesNotApply ?? {})) {
    const h = historyOf(f, key);
    if (h.has && (!h.sure || h.conflict)) return doubt("the history", h.said[h.said.length - 1]);
    if (h.has) return no(`${why} (${f.where(h.said[h.said.length - 1])}).`, [h.said[h.said.length - 1]]);
  }
  for (const key of w.not ?? []) {
    const h = historyOf(f, key);
    // A pregnancy in an old note is over.
    if (key === "pregnant" && !h.said.some((m) => m.pageDate && shift(m.pageDate, 10, "m") > f.review)) continue;
    if (h.has && !h.sure) return doubt(`whether the patient ${key === "diabetes" ? "has diabetes" : `is ${key}`}`, h.said[h.said.length - 1]);
    if (h.has) return no(key === "diabetes" ? "The patient already has diabetes, so it is followed, not screened for." : `The rule is not for patients who are ${key}.`, [h.said[h.said.length - 1]]);
  }

  // Age.
  if (w.minAge || w.maxAge) {
    if (f.age == null)
      return {
        ok: false,
        look: true,
        why: "The chart has no date of birth, so the age cannot be checked.",
        ms: [],
        flags: [{ kind: "missing_fact", severity: "medium", text: "Add the date of birth.", ms: [] }],
      };
    if (w.minAge && f.age < w.minAge) return out(`The rule starts at ${w.minAge}; the patient is ${f.age}.${w.under ? ` ${w.under}` : ""}`);
    if (w.maxAge && f.age > w.maxAge) return out(`The patient is ${f.age}. ${w.over ?? `The rule stops at ${w.maxAge}.`}`);
  }
  const unsure = (why: string, text: string, ms: Mention[]): Eligible => ({ ok: false, look: true, why, ms, flags: [{ kind: "missing_fact", severity: "medium", text, ms }] });
  if (w.sex && f.sex !== w.sex)
    return unsure(`The rule is for ${w.sex === "female" ? "women" : "men"}, and the chart's sex does not settle it.`, "Add the sex the rule should use, or decide from the patient's own anatomy.", []);

  // Smoking.
  if (w.smoking) {
    const said = f.mentions.filter((m) => m.kind === "smoking" && m.smoking && (m.smoking.status || m.smoking.packYears != null)).sort(byPage);
    const latest = [...said].reverse().find((m) => m.smoking!.status);
    if (!latest) return unsure("The chart does not say whether the patient ever smoked.", "Ask about smoking.", said);
    const status = latest.smoking!.status!;
    const smoked = said.filter((m) => m.smoking!.status === "current" || m.smoking!.status === "former" || (m.smoking!.packYears ?? 0) > 0);
    if (status === "never" && !smoked.length) return out("The patient never smoked.", [latest]);
    if (status === "never") return unsure("One page says the patient never smoked and another says they did.", "Ask about smoking: the pages disagree.", [latest, smoked[smoked.length - 1]]);
    used.push(latest);
    if (!w.smoking.ever) {
      const need = w.smoking.packYears!;
      const limit = w.smoking.quitWithinYears!;
      const withPy = said.filter((m) => m.smoking!.packYears != null);
      const pys = withPy.map((m) => m.smoking!.packYears!);
      const py = withPy.length ? withPy[withPy.length - 1] : null;
      if (py && !used.includes(py)) used.push(py);
      const quits = status === "former" ? said.filter((m) => m.smoking!.quit) : [];
      const quitM = quits[quits.length - 1];
      const quit = quitM?.smoking!.quit ?? null;
      if (quitM && !used.includes(quitM)) used.push(quitM);
      // Quit too long ago: the pack-years no longer matter. Every page that gives a quit date has to agree.
      const longAgo = (m: Mention) => add(m.smoking!.quit!.to, `${limit}y`) <= f.review;
      if (said.some((m) => m.smoking!.restarted))
        return unsure("The patient quit and started again, so the last quit date decides it.", "Ask when they last quit, and how much they smoked in all.", said);
      if (quits.length && quits.every(longAgo)) return out(`The patient quit more than ${limit} years ago (${whenText(quit)}).`, [quitM!]);
      if (quits.some(longAgo))
        return unsure(
          `The pages give different quit dates (${[...new Set(quits.map((m) => whenText(m.smoking!.quit)))].join(" and ")}), on both sides of the ${limit} years.`,
          "Ask when they quit.",
          quits,
        );
      // A number written while the patient was still smoking keeps growing: 18 pack-years in 2021 is more today.
      const until = quit && quit.to < f.review ? quit.to : f.review;
      const grown = (m: Mention) => {
        if (!m.pageDate) return need;
        const years = Math.max(0, (Date.parse(until) - Date.parse(m.pageDate)) / (365.25 * 86_400_000));
        return m.smoking!.packYears! + years * 3;
      };
      if (pys.length && pys.every((n) => n < need)) {
        if (pys.some((_, i) => withPy[i].smoking!.atLeast))
          return unsure(
            `The chart gives ${py!.smoking!.packYears} pack-years or more ("${py!.written}"), and the rule needs ${need}.`,
            "Ask how many packs a day and for how many years in all.",
            used,
          );
        if (grown(py!) >= need && !(status === "former" && py!.smoking!.status === "former"))
          return unsure(
            `The last count, ${py!.smoking!.packYears} pack-years (${f.where(py!)}), is under the ${need} the rule needs, and the patient may have smoked more since.`,
            "Ask how many packs a day and for how many years in all.",
            used,
          );
        return out(`The patient has ${py!.smoking!.packYears} pack-years; the rule needs ${need}.`, [py!]);
      }
      if (!pys.length)
        return unsure(
          `The patient ${status === "current" ? "smokes" : "used to smoke"}, but the chart does not say how much.`,
          `Ask how many packs a day and for how many years: the rule needs ${need} pack-years.`,
          used,
        );
      if (pys[pys.length - 1] < need)
        return unsure(
          `The pages give different pack-years (${[...new Set(pys)].join(" and ")}), on both sides of the ${need} the rule needs.`,
          "Ask how many packs a day and for how many years.",
          withPy,
        );
      if (status === "former" && !quit) return unsure("The chart does not say when the patient quit.", `Ask when they quit: the rule covers the first ${limit} years after.`, used);
      if (quit && add(quit.from, `${limit}y`) <= f.review)
        return unsure(`The patient quit ${whenText(quit)}, so the ${limit} years after quitting end around now. The month decides it.`, "Ask which month they quit.", used);
    }
  }

  // BMI: the latest one.
  if (w.minBmi) {
    const bmis = f.mentions.filter((m) => m.kind === "bmi").sort(byPage);
    const last = bmis[bmis.length - 1];
    if (!last) return unsure("The chart has no BMI.", "Add a height and weight.", []);
    // Weight changes. A low BMI from years ago does not take today's patient out of the rule.
    if (last.bmi! < w.minBmi && (!last.pageDate || add(last.pageDate, "2y") <= f.review))
      return unsure(
        `The last BMI in the chart is ${last.bmi}, from ${last.pageDate ? whenText({ from: last.pageDate, to: last.pageDate }) : "a page with no date"}.`,
        "Add a height and weight from the last 2 years.",
        [last],
      );
    if (last.bmi! < w.minBmi) return out(`The latest BMI is ${last.bmi}; the rule starts at ${w.minBmi} (a lower cut-off, 23, is suggested for Asian American patients).`, [last]);
    used.push(last);
  }
  return { ok: true, flags, ms: used };
}

/** Tests nobody has twice in three months when the first was complete. */
const ON_LIST = new Set(["colonoscopy", "ct_colonography", "flex_sigmoidoscopy", "mammogram", "pap", "hpv", "ldct", "dxa"]);

const halfway = (from: string, to: string) => new Date((Date.parse(from) + Date.parse(to)) / 2).toISOString().slice(0, 10);

/** Abnormal results that a later test settled. Filled by openResult for the chart at hand. */
const settled = new WeakSet<Mention>();

type Cover = { covers: "yes" | "maybe" | "no"; until: string | null; m: Mention; why?: Draft };

/** Does one done test still count on the review date? */
function coverage(rule: Rule, m: Mention, f: Facts): Cover {
  const c = rule.counts.find((x) => x.test === m.key)!;
  const once = c.every === "once";
  const name = testName(m.key);
  const line = `${name} in ${f.where(m)}`;
  const maybe = (kind: FlagKind, text: string, until: string | null = null): Cover => ({ covers: "maybe", until, m, why: { kind, severity: "medium", text, ms: [m] } });
  // Past its date already, by the rule or by the page's own "repeat in 3 years": the gap is open whatever the result says.
  const asked = m.when && m.reporter === "record" && !m.noReport && ((m.repeat && add(m.when.to, m.repeat) <= f.review) || (m.repeatOn && m.repeatOn.to <= f.review));
  const ranOut = asked || (m.when && !once && !m.repeatOn && add(m.when.to, c.every) <= f.review);
  if (!ranOut) {
    if (m.reporter === "patient" || m.noReport) return { covers: "maybe", until: null, m, why: patientWord(m, f) };
    if (m.weak) return maybe("no_quote", `${line} could not be matched to the words on the page ("${m.written}"), so it does not count on its own.`);
    if (c.unnamed)
      return maybe(
        "missing_fact",
        `${f.where(m).replace(/^./, (x) => x.toUpperCase())} says a colon screening was done ("${m.written}") and does not name the test, so how long it counts is not known.`,
      );
    if (m.reading === "unclear")
      return maybe("unclear_result", `${line}${m.when ? `, ${whenText(m.when)}` : ""}: plain code cannot read "${m.result ?? m.written}" for certain${m.readingNote ? ` (${m.readingNote})` : ""}.`);
    // An abnormal result never closes a gap by itself. It counts only when a later test settled it (see openResult).
    if (rule.followUp && m.reading === "abnormal" && !settled.has(m))
      return maybe("abnormal", `${line}${m.when ? `, ${whenText(m.when)}` : ""}, was not normal ("${m.result ?? m.written}"), so it does not count on its own.`);
    if (NEEDS_RESULT.has(m.key) && m.reading === "none") return maybe("unclear_result", `${line}${m.when ? `, ${whenText(m.when)}` : ""}, has no result written ("${m.written}").`);
    if (m.repeatUnclear) return maybe("unclear_repeat", `${line}${m.when ? `, ${whenText(m.when)}` : ""}, asks for a repeat with no clear date: "${m.repeatText}".`);
  }
  if (!m.when && (m.reporter === "patient" || m.noReport)) return { covers: "maybe", until: null, m, why: patientWord(m, f) };
  if (!m.when) {
    if (once && !c.countsFromAge && m.reporter === "record") return { covers: "yes", until: null, m };
    return { covers: "maybe", until: null, m, why: { kind: "no_date", severity: "medium", text: `${line} has no date: "${m.written}".`, ms: [m] } };
  }
  // "Pap done today" in a visit note: it was taken, and nobody has the result yet.
  if (rule.followUp && m.reading === "none" && !m.isReport && m.key !== "foot_exam" && m.when.from === m.when.to && m.when.from === m.pageDate)
    return { covers: "maybe", until: null, m, why: { kind: "unclear_result", severity: "medium", text: `${line} was done on the day of the note, and the chart has no result yet.`, ms: [m] } };
  if (c.countsFromAge && f.dob) {
    if (ageOn(f.dob, m.when.to) < c.countsFromAge)
      return {
        covers: once ? "maybe" : "no",
        until: null,
        m,
        why: { kind: "not_enough", severity: "low", text: `${line} was done before age ${c.countsFromAge}, so it does not count on its own.`, ms: [m] },
      };
  }
  // A clinician's own "repeat in 3 years" is used when it is sooner than the rule, never when it is later.
  let every = once ? null : c.every;
  let why: Draft | undefined;
  if (m.repeat && m.reporter === "record" && (once || add("2000-01-01", m.repeat) < add("2000-01-01", c.every))) {
    every = m.repeat;
    why = { kind: "shorter_repeat", severity: "low", text: `The page asks for a repeat in ${lengthText(m.repeat)}${once ? "" : `, sooner than the rule's ${c.every}`} (${f.where(m)}).`, ms: [m] };
  }
  const word = m.reporter === "patient" || m.noReport;
  // "Next one due April 2025": the page's own date, used when it comes before the rule's.
  if (m.repeatOn && m.reporter === "record" && (once || m.repeatOn.from < add(m.when.from, c.every))) {
    const asked: Draft = {
      kind: "shorter_repeat",
      severity: "low",
      text: `The page asks for the next one in ${whenText(m.repeatOn)}${once ? "" : `, sooner than the rule's ${c.every}`} (${f.where(m)}).`,
      ms: [m],
    };
    if (m.repeatOn.to <= f.review) return { covers: "no", until: m.repeatOn.to, m, why: asked };
    if (m.repeatOn.from <= f.review) return { covers: "maybe", until: m.repeatOn.from, m, why: asked };
    return word ? { covers: "maybe", until: m.repeatOn.from, m, why: patientWord(m, f) } : { covers: "yes", until: m.repeatOn.from, m, why: asked };
  }
  const sooner = rule.sooner;
  if (
    sooner?.test === m.key &&
    !m.repeat &&
    m.when &&
    sugar(m.key, m.result ?? null, m.quote ?? m.written)! > sooner.above &&
    add(m.when.to, sooner.every) <= f.review &&
    add(m.when.from, c.every) > f.review
  )
    return {
      covers: "maybe",
      until: add(m.when.from, c.every),
      m,
      why: {
        kind: "abnormal",
        severity: "medium",
        text: `${name} ${m.result ?? m.written} of ${whenText(m.when)} (${f.where(m)}) is more than ${lengthText(sooner.every)} old. ${sooner.say}. A clinician decides if it is time.`,
        ms: [m],
      },
    };
  if (!every) return word ? { covers: "maybe", until: null, m, why: patientWord(m, f) } : { covers: "yes", until: null, m };
  const early = add(m.when.from, every);
  const late = add(m.when.to, every);
  if (late <= f.review) return { covers: "no", until: late, m, why };
  if (word) return { covers: "maybe", until: early, m, why: patientWord(m, f) };
  if (early > f.review) return { covers: "yes", until: early, m, why };
  return {
    covers: "maybe",
    until: early,
    m,
    why: {
      kind: "close_date",
      severity: "medium",
      text: `${line} was done ${/^between/.test(whenText(m.when)) ? "" : "in "}${whenText(m.when)}: whether it still counts depends on the day.`,
      ms: [m],
    },
  };
}
const patientWord = (m: Mention, f: Facts): Draft => ({
  kind: "patient_word",
  severity: "medium",
  text:
    m.noReport && m.reporter !== "patient"
      ? `The ${low(m.key)} is mentioned ("${m.written}", ${f.where(m)}), and the page says its report is not in the chart.`
      : `The ${low(m.key)} reads like the patient's own account ("${m.written}", ${f.where(m)}), and there is no report in the chart.`,
  ms: [m],
});

/**
 * An abnormal result stays open until a later, normal result of a test that settles it. The later test needs
 * its own date, on a later day: a same-day HPV test does not settle a Pap, and "Colonoscopy: normal" on a list
 * with no date settles nothing.
 */
function openResult(rule: Rule, f: Facts): Answer | null {
  const fu = rule.followUp;
  if (!fu) return null;
  const end = (m: Mention) => m.when?.to ?? m.pageDate ?? "";
  const start = (m: Mention) => m.when?.from ?? m.pageDate ?? "";
  const mine = f.mentions.filter((m) => m.kind === "test" && !m.forOther && m.status === "done");
  const bads = mine
    .filter((m) => fu.tests.includes(m.key) && m.reading === "abnormal" && (!m.incomplete || m.readingNote))
    .sort((a, b) => end(a).localeCompare(end(b)) || Number(Boolean(a.isReport)) - Number(Boolean(b.isReport)));
  const side = (m: Mention) => [/\bleft\b/i, /\bright\b/i].map((re) => re.test(`${m.written} ${m.quote ?? ""} ${m.result ?? ""}`));
  const after = (bad: Mention) =>
    mine
      .filter(
        (m) =>
          m !== bad &&
          // "Chest film" read as a chest CT: the page does not name the test, so it is not shown as a later one.
          !m.weak &&
          (fu.needs.includes(m.key) || fu.clears.includes(m.key)) &&
          !m.incomplete &&
          m.when &&
          !m.noted &&
          m.when.from <= f.review &&
          (m.when.from > start(bad) || (fu.sameDay?.includes(m.key) && m.when.from === start(bad))),
      )
      .sort(byDate);
  const isSettled = (bad: Mention) => {
    const good = after(bad).filter(
      (m) =>
        // "Mammogram 05/14 normal" in a note, two days after a report that asked for more views: that is the same study, not a new one.
        !(m.key === bad.key && bad.isReport && !m.isReport && m.when!.from <= add(end(bad), "14d")) &&
        fu.clears.includes(m.key) &&
        m.reading === "normal" &&
        !m.weak &&
        !m.noReport &&
        m.reporter !== "patient" &&
        (m.when!.from > end(bad) || fu.sameDay?.includes(m.key)),
    );
    // The left breast does not settle the right one.
    const [l, r] = side(bad);
    const fits = good.filter((m) => l === r || side(m)[0] === side(m)[1] || side(m)[0] === l);
    // Some results take more than one normal test: two different days.
    const need = fu.twice && !fu.twice.unless?.includes(bad.readingNote ?? "") ? 2 : 1;
    const again = need > 1 ? fits.filter((m) => m.key === bad.key) : fits;
    return again.length > 0 && new Set(fits.map((m) => m.when!.from)).size >= need;
  };
  for (const m of bads) if (isSettled(m)) settled.add(m);
  const bad = bads.filter((m) => !settled.has(m)).pop();
  if (!bad) return null;
  const later = after(bad);
  const name = testName(bad.key);
  const tail = (bad.result ?? bad.written).replace(/[.\s]+$/, "");
  const say = (bad.readingNote && fu.notes?.[bad.readingNote]) || fu.say;
  const next = later[later.length - 1];
  const then = next
    ? `A later ${low(next.key)} (${whenText(next.when)}${next.result ? `, ${next.result.replace(/[.\s]+$/, "")}` : ""}) does not settle it on its own, so a clinician decides the next step.`
    : fu.needs.length
      ? `The chart shows no later test that settles it.`
      : "";
  const flag: Draft = { kind: "abnormal", severity: "high", text: `${name} ${bad.when ? `of ${whenText(bad.when)} ` : ""}(${f.where(bad)}): ${tail}. ${say}.`, ms: [bad, ...(next ? [next] : [])] };
  return {
    status: "look",
    why: `${say} (${name}${bad.when ? `, ${whenText(bad.when)}` : ""}: ${tail}).${then ? ` ${then}` : ""}`,
    ms: flag.ms,
    flags: [flag],
    next: null,
    followUp: { after: start(bad) || null },
  };
}

/** The answer for one set of tests (a whole rule, or one test of a rule that needs them all). */
function answer(rule: Rule, counts: Rule["counts"], f: Facts): Answer {
  const asked: { test?: string } = {};
  const a = decide(rule, counts, f, asked);
  // "Repeat the colonoscopy in 3 years" asks for a colonoscopy. A stool test, fine for most people, is not that,
  // whatever the answer is now: due, declined or a person's call.
  const choices = counts.filter((c) => !c.unnamed);
  return asked.test && a.status !== "up_to_date" && !a.followUp && choices.length > 1 && choices.some((c) => c.test === asked.test) ? { ...a, again: asked.test } : a;
}
function decide(rule: Rule, counts: Rule["counts"], f: Facts, asked: { test?: string }): Answer {
  const keys = new Set(counts.map((c) => c.test));
  const mine = f.mentions.filter((m) => m.kind === "test" && !m.forOther);
  const flags: Draft[] = [];
  const inRule = mine.filter((m) => keys.has(m.key));
  const done = inRule.filter((m) => m.status === "done" && !(m.when && m.when.from > f.review)).sort(byDate);
  const future = inRule.filter((m) => m.status === "done" && m.when && m.when.from > f.review);
  const whole = done.filter((m) => !m.incomplete);
  const partial = done.filter((m) => m.incomplete);
  const day = (m: Mention) => m.when?.to ?? m.pageDate ?? "";
  const name = (m: Mention) => testName(m.key);

  // 1. A result that needs a next step, with no normal result after it.
  const open = openResult(rule, f);
  if (open) return open;

  // 2. What still counts. Per test, the latest one with a record and a date speaks for that test, with any the
  //    patient reports or that has no date kept beside it. A clinician's own repeat date outranks older tests.
  // The same test on the same days, once with a normal result and once with none, is one normal test.
  const loose = (m: Mention) => m.reporter === "patient" || Boolean(m.noReport) || Boolean(m.weak);
  const speak: Mention[] = [];
  for (const key of keys) {
    const list = whole.filter((m) => m.key === key);
    const firm = list
      .filter((m) => m.when && !loose(m))
      .sort((a, b) => a.when!.to.localeCompare(b.when!.to) || Number(Boolean(a.repeat)) - Number(Boolean(b.repeat)) || Number(Boolean(a.isReport)) - Number(Boolean(b.isReport)));
    const top = firm[firm.length - 1];
    // The same test written on two pages: keep the one that carries the repeat date.
    const same = top ? firm.filter((m) => m.when!.from <= top.when!.to && m.when!.to >= top.when!.from) : [];
    const asks = (m: Mention) => Boolean(m.repeat || m.repeatOn || m.repeatUnclear);
    const nextDay = (m: Mention) => (m.repeat ? add(m.when!.from, m.repeat) : (m.repeatOn?.from ?? null));
    /** Written by whoever did the test, or soon after it: it knows more than a list does. */
    const firstHand = (m: Mention) => Boolean(m.isReport || (m.pageDate && m.pageDate >= m.when!.from && m.pageDate <= add(m.when!.to, "3m")));
    const read = same.filter((m) => m.reading === "normal");
    const unclear = same.filter((m) => m.reading === "unclear");
    const murk = unclear.filter(firstHand);
    // A list that says "normal" does not overrule a letter plain code could not read.
    const from = murk.length && !read.some(firstHand) ? murk : read.length ? read : unclear.length ? unclear : same;
    // When the pages disagree on the next one, the soonest date counts: a list's "next due 2032" does not undo a letter's "repeat in 3 years".
    // A list can date the same scope a day or a few weeks off, or give only the year after. Nobody repeats a 3-year scope in 3 months.
    // A list can date the same scope a day or a few weeks off. The letter that asked for a sooner repeat still speaks for it.
    const near =
      top && !top.isReport && ON_LIST.has(key)
        ? firm.filter(
            (m) =>
              !same.includes(m) &&
              firstHand(m) &&
              nextDay(m) &&
              m.when!.to < top.when!.from &&
              (add(m.when!.to, "3m") >= top.when!.from || halfway(m.when!.to, nextDay(m)!) > top.when!.from) &&
              nextDay(m)! >= add(m.when!.from, "1y"),
          )
        : [];
    const soonest = [...same, ...near].filter(nextDay).sort((a, b) => nextDay(a)!.localeCompare(nextDay(b)!))[0];
    const pick = soonest ?? from.find((m) => asks(m) && m.isReport) ?? from.find(asks) ?? from.find((m) => m.isReport) ?? (read.length ? from[from.length - 1] : (from[from.length - 1] ?? top));
    const best =
      pick && from.length && pick.reading !== from[0].reading && pick.reading !== "abnormal" && from[0].reading !== "abnormal"
        ? { ...pick, reading: from[0].reading, readingNote: from[0].readingNote }
        : pick;
    if (best) speak.push(best);
    speak.push(...list.filter((m) => (!m.when || loose(m)) && !(top && m.when && m.when.from <= top.when!.to)));
  }
  let covers = speak.map((m) => coverage(rule, m, f));
  const recall = covers
    .filter((c) => c.why?.kind === "shorter_repeat")
    .sort((a, b) => day(a.m).localeCompare(day(b.m)))
    .pop();
  if (recall) covers = covers.filter((c) => c === recall || day(c.m) > day(recall.m) || !c.m.when);

  // The page asked for this very test again and it is late: another kind of test in between does not settle it.
  const late = recall && recall.covers !== "yes" && !covers.some((c) => c.m.key === recall.m.key && c.m.when && !loose(c.m) && day(c.m) > day(recall.m)) ? recall : undefined;
  // So did the report of one that could not be finished: "Repeat colonoscopy with a two-day prep".
  // A test that lasts longer settles it: a normal colonoscopy after a stool sample the lab could not use.
  const lasts = (key: string) => {
    const every = counts.find((c) => c.test === key && !c.unnamed)?.every;
    return every ? add("2000-01-01", every) : "";
  };
  const settled = (m: Mention) => whole.some((x) => x.when && !loose(x) && day(x) > day(m) && (x.key === m.key || lasts(x.key) > lasts(m.key)));
  const unfinished = partial.filter((m) => (m.repeat || m.repeatOn || m.repeatUnclear) && !settled(m)).pop();
  const request = late?.m ?? unfinished;
  // "Repeat co-test in 1 year", or the same request on two tests of one day, asks for both.
  const onlyOne = request && !request.repeatChoice && !settled(request) && !done.some((x) => x.key !== request.key && day(x) === day(request) && (x.repeat || x.repeatOn || x.repeatUnclear));
  asked.test = onlyOne ? request.key : undefined;
  if (recall && recall.covers !== "yes") {
    const other = covers.find((c) => c.covers === "yes" && c.m.key !== recall.m.key);
    if (other && !covers.some((c) => c.covers === "yes" && c.m.key === recall.m.key))
      return {
        status: "look",
        why: `The page asked for another ${low(recall.m.key)} ${recall.m.repeatOn ? `in ${whenText(recall.m.repeatOn)}` : `in ${lengthText(recall.m.repeat!)}`} after ${whenText(recall.m.when)}, and the chart shows ${an(low(other.m.key))} (${whenText(other.m.when)}) instead. A clinician decides if that is enough.`,
        next: null,
        ms: [recall.m, other.m],
        flags: [recall.why!],
      };
  }

  const best = covers
    .filter((c) => c.covers === "yes")
    .sort((a, b) => (a.until ?? "9999").localeCompare(b.until ?? "9999"))
    .pop();
  const maybe = covers.filter((c) => c.covers === "maybe").sort((a, b) => day(a.m).localeCompare(day(b.m)));
  // A finding nobody could read is not settled by another kind of test: a FIT does not answer for a colonoscopy.
  const murky = maybe.filter((c) => c.m.reading === "unclear" && c.why?.kind === "unclear_result" && !covers.some((x) => x.covers === "yes" && x.m.key === c.m.key && day(x.m) >= day(c.m))).pop();
  const badTry = partial.filter((m) => !best || day(m) >= day(best.m)).pop();

  if (best) {
    const m = best.m;
    if (unfinished && asked.test === unfinished.key && m.key !== unfinished.key && day(m) > day(unfinished))
      return {
        status: "look",
        why: `The ${low(unfinished.key)} of ${whenText(unfinished.when)} was not completed and its report asks for another one (${f.where(unfinished)}). The chart shows ${an(low(m.key))} (${whenText(m.when)}) instead. A clinician decides if that is enough.`,
        next: null,
        ms: [unfinished, m],
        flags: [incomplete(unfinished, f)],
      };
    const said = `${name(m)} ${m.when ? whenText(m.when) : "(no date, one time is enough)"}${m.result ? `, ${m.result.replace(/[.\s]+$/, "")}` : ""} (${f.where(m)})`;
    if (best.why) flags.push(best.why);
    if (murky)
      return {
        status: "look",
        why: `${murky.why!.text} The ${low(m.key)} of ${whenText(m.when)} is a different test, so a clinician decides if that is enough.`,
        next: null,
        ms: [murky.m, m],
        flags: [...flags, murky.why!],
      };
    if (badTry)
      return {
        status: "look",
        why: `The latest ${low(badTry.key)} (${whenText(badTry.when)}) was not completed, and the one before it was ${whenText(m.when)}. A clinician decides if it must be repeated.`,
        next: null,
        ms: [badTry, m],
        flags: [incomplete(badTry, f)],
      };
    // Polyps with no repeat date: the 10 years do not hold.
    const rn = rule.repeatNeeded;
    if (rn && m.key === rn.test && !m.repeat && !m.repeatOn && new RegExp(rn.pattern, "i").test(m.result ?? `${m.written} ${m.quote ?? ""}`))
      return {
        status: "look",
        why: `${rn.say} (${f.where(m)}).`,
        next: null,
        ms: [m],
        flags: [{ kind: "missing_fact", severity: "medium", text: "Ask the office that did it when the next one is due.", ms: [m] }],
      };
    // The only report in the chart is older, and a list or a note gives a later date: one of them may be wrong.
    const report = whole.filter((x) => x.key === m.key && x.isReport && x.when && !(x.when.from <= (m.when?.to ?? "") && x.when.to >= (m.when?.from ?? ""))).pop();
    if (!m.isReport && m.when && report && coverage(rule, report, f).covers === "no" && report.when!.to < m.when.from)
      return {
        status: "look",
        why: `${f.where(m)} gives ${whenText(m.when)} for the ${low(m.key)}, but the only report in the chart is from ${whenText(report.when)} (${f.where(report)}). If the report is the right one, it is due.`.replace(
          /^./,
          (c) => c.toUpperCase(),
        ),
        next: null,
        ms: [m, report],
        flags: [
          { kind: "date_conflict", severity: "high", text: `Two dates for the ${low(m.key)}: ${whenText(m.when)} (${f.where(m)}) and ${whenText(report.when)} (${f.where(report)}).`, ms: [m, report] },
        ],
      };
    const again = inRule
      .filter((x) => x.status === "ordered" && day(x) > day(m))
      .sort(byDate)
      .pop();
    if (again)
      flags.push({
        kind: "ordered",
        severity: "low",
        text: `${an(low(again.key)).replace(/^a/, "A")} was ordered after that (${f.where(again)}), and the chart has no result yet: "${again.written}".`,
        ms: [again],
      });
    const unread = rule.followUp && m.reading === "none" && m.key !== "dxa" ? " The chart gives no result for it." : "";
    return { status: "up_to_date", why: `${said}.${unread}${best.until ? ` Next due ${longDay(best.until)}.` : " One time is enough."}`, next: best.until, ms: [m], flags };
  }
  if (badTry && !maybe.length) flags.push(incomplete(badTry, f));
  if (maybe.length) {
    const m = maybe[maybe.length - 1];
    if (m.why) flags.push(m.why);
    return { status: "look", why: m.why?.text ?? "The chart does not settle it.", next: null, ms: [...new Set([m.m, ...(badTry ? [badTry] : [])])], flags };
  }

  // 3. Nothing counts: due, unless the patient said no.
  const ranOut = covers
    .filter((c) => c.covers === "no" && c.m.when)
    .sort((a, b) => (a.until ?? "").localeCompare(b.until ?? ""))
    .pop();
  // A stool test that came after the late repeat and has run out too does not take its place.
  const last = late?.covers === "no" ? late : ranOut;
  const between = last && ranOut && ranOut !== last ? ranOut : undefined;
  if (last?.why) flags.push(last.why);
  const lastDay = [last, ranOut].map((c) => (c ? day(c.m) : "")).sort()[1];
  const plans = [...inRule.filter((m) => m.status === "ordered" || m.status === "missed"), ...future].filter((m) => day(m) >= lastDay).sort(byDate);
  // "Ordered last fall", written in a later note, is the same order: the page with the order's own date speaks for it.
  const latest = plans[plans.length - 1];
  const exact = [...plans].reverse().find((m) => !m.noted && m.when && m.when.from === m.when.to);
  const plan = latest && exact && (latest.noted || latest.when!.from < latest.when!.to) ? exact : latest;
  const refused = inRule.filter((m) => m.status === "declined" && !m.weak && day(m) >= lastDay).sort(byDate);
  // A no to a stool test is not a no to the colonoscopy a page asked for.
  const named = (m: Mention) => !asked.test || m.key === asked.test || counts.some((c) => c.test === m.key && c.unnamed);
  const no = refused.filter(named).pop();
  const otherNo = refused.filter((m) => !named(m)).pop();
  if (otherNo)
    flags.push({
      kind: "old_decline",
      severity: "low",
      text: `The patient declined ${an(low(otherNo.key))}, ${whenText(otherNo.when)} (${f.where(otherNo)}). The page asked for ${an(low(asked.test!))}, which is a different test.`,
      ms: [otherNo],
    });
  const planDay = latest ? day(latest) : "";
  const lastText = last
    ? `The last one that counts was ${an(low(last.m.key))}, ${whenText(last.m.when)} (${f.where(last.m)})${last.until ? `; it ran out ${longDay(last.until)}` : ""}.${last.why?.kind === "shorter_repeat" ? (last.m.repeatOn ? ` The page asked for the next one in ${whenText(last.m.repeatOn)}.` : ` The page asked for a repeat in ${lengthText(last.m.repeat!)}.`) : ""}${between ? ` ${an(low(between.m.key)).replace(/^a/, "A")} came after it, ${whenText(between.m.when)}, and is a different test.` : ""}`
    : badTry
      ? `The only one in the chart could not be completed.`
      : `The chart shows no ${counts.length === 1 ? low(counts[0].test) : rule.offer.replace(/^an? /, "").replace(/ or an? /, " or ")}.`;
  if (no && !(plan && planDay >= day(no) && plan.status !== "missed")) {
    const at = day(no);
    if (at && add(at, rules().askAgainAfter) > f.review)
      return {
        status: "declined",
        why: `The patient declined ${an(low(no.key))}, ${whenText(no.when)} (${f.where(no)}). Ask again after ${longDay(add(at, rules().askAgainAfter))}.`,
        next: add(at, rules().askAgainAfter),
        ms: [no],
        flags,
      };
    flags.push({
      kind: "old_decline",
      severity: "low",
      text: `The patient declined ${an(low(no.key))} ${at ? `on ${longDay(at)}, more than a year ago` : "on an unknown date"} (${f.where(no)}). Ask again.`,
      ms: [no],
    });
  }
  if (plan)
    flags.push({
      kind: "ordered",
      severity: "medium",
      text:
        plan.status === "missed"
          ? `${name(plan)} was planned but not done: "${plan.written}" (${f.where(plan)}).`
          : plan.when && plan.when.from > f.review
            ? `${name(plan)} is booked for ${whenText(plan.when)} (${f.where(plan)}).`
            : plan.noted
              ? `An order for ${an(low(plan.key))} is mentioned in ${f.where(plan)}, with no order date, and the chart has no result.`
              : `${name(plan)} was ordered${plan.when ? ` (${whenText(plan.when)})` : ""}, and the chart has no result (${f.where(plan)}).`,
      ms: [plan],
    });
  for (const [key, why] of Object.entries(rule.notEnough ?? {})) {
    const other = mine
      .filter((m) => m.key === key && m.status === "done")
      .sort(byDate)
      .pop();
    if (other) flags.push({ kind: "not_enough", severity: "medium", text: `${why}: "${other.written}" (${f.where(other)}).`, ms: [other] });
  }
  const ms = [...new Set([...(last ? [last.m] : []), ...(between ? [between.m] : []), ...flags.flatMap((x) => x.ms)])];
  return { status: "due", why: lastText, next: last?.until ?? null, ms, flags };
}
const incomplete = (m: Mention, f: Facts): Draft => ({
  kind: "incomplete",
  severity: "medium",
  text: `${testName(m.key)} ${m.when ? `of ${whenText(m.when)} ` : ""}could not be completed or read (${f.where(m)}): "${m.result ?? m.written}". It does not count.`,
  ms: [m],
});

const WORST: GapStatus[] = ["look", "due", "declined", "up_to_date"];

/** One rule, start to finish. */
export function applyRule(rule: Rule, f: Facts): Answer {
  const e = eligible(rule, f);
  if (!e.ok && (e.byNumbers || e.look) && !(rule.who.not ?? []).some((k) => historyOf(f, k).has)) {
    const open = openResult(rule, f);
    if (open && e.byNumbers) return { ...open, why: `${open.why} (${e.why.replace(/\.$/, "")}, so the routine rule does not apply, and the result still needs someone.)` };
    if (open) return { ...open, why: `${open.why} ${e.why}`, flags: [...open.flags, ...e.flags], ms: [...new Set([...open.ms, ...e.ms])] };
  }
  if (!e.ok) return { status: e.look ? "look" : "not_applicable", why: e.why, ms: e.ms, next: null, flags: e.flags };
  let a: Answer;
  if (rule.needsAll) {
    const parts = rule.counts.map((c) => ({ c, a: answer(rule, [c], f) }));
    const open = parts.filter((p) => p.a.status !== "up_to_date");
    if (!open.length) {
      const next =
        parts
          .map((p) => p.a.next)
          .filter((d): d is string => Boolean(d))
          .sort()[0] ?? null;
      a = {
        status: "up_to_date",
        why: parts.map((p) => p.a.why.replace(/ Next due [^.]+\./, "")).join(" ") + (next ? ` Next due ${longDay(next)}.` : ""),
        next,
        ms: parts.flatMap((p) => p.a.ms),
        flags: parts.flatMap((p) => p.a.flags),
      };
    } else {
      const status = WORST.find((s) => open.some((p) => p.a.status === s))!;
      const fine = parts.filter((p) => p.a.status === "up_to_date");
      a = {
        status,
        why: [...open.map((p) => `${testName(p.c.test)}: ${p.a.why}`), ...fine.map((p) => `${testName(p.c.test)} is up to date.`)].join(" "),
        next:
          open
            .map((p) => p.a.next)
            .filter((d): d is string => Boolean(d))
            .sort()[0] ?? null,
        ms: parts.flatMap((p) => p.a.ms),
        missing: open.map((p) => p.c.test),
        flags: parts.flatMap((p) => p.a.flags),
      };
    }
  } else a = answer(rule, rule.counts, f);

  a.flags.push(...e.flags);
  if (e.flags.some((x) => x.severity === "high") && a.status !== "look") a = { ...a, status: "look", why: `${e.flags[0].text} ${a.why}` };
  a.ms = [...new Set([...a.ms, ...a.flags.flatMap((x) => x.ms), ...(a.status === "up_to_date" ? [] : e.ms)])];

  // A relative's test never counts; say so when it could be mistaken for the patient's.
  if (a.status === "due" || a.status === "look") {
    const keys = new Set(rule.counts.map((c) => c.test));
    const other = f.mentions.find((m) => m.kind === "test" && m.forOther && keys.has(m.key));
    if (other)
      a.flags.push({
        kind: "someone_else",
        severity: "low",
        text: `A ${low(other.key)}${other.when && !other.noted ? ` (${whenText(other.when)})` : ""} in ${f.where(other)} belongs to someone else (${other.forOther}). It does not count.`,
        ms: [other],
      });
  }
  // Hospice: screening is the clinician's call.
  const hospice = historyOf(f, "hospice");
  if (hospice.has && (a.status === "due" || a.status === "up_to_date")) {
    const m = hospice.said[0];
    a = {
      ...a,
      status: "look",
      why: `The patient is in hospice (${f.where(m)}), so a clinician decides whether this still helps. ${a.why}`,
      ms: [...new Set([m, ...a.ms])],
      flags: [{ kind: "hospice", severity: "high", text: `Hospice or comfort care: ${f.where(m)}. No outreach is written.`, ms: [m] }, ...a.flags],
    };
  }
  return a;
}

/** The newest test in the chart that did not close this gap, when its day is known: the same test is not new proof. */
function lastDone(rule: Rule, f: Facts, a: Answer): string | null {
  if (a.status !== "due" && a.status !== "look") return null;
  const keys = new Set(rule.counts.map((c) => c.test));
  const days = f.mentions
    .filter(
      (m) =>
        m.kind === "test" &&
        m.status === "done" &&
        !m.forOther &&
        keys.has(m.key) &&
        m.when &&
        m.when.from === m.when.to &&
        m.when.to <= f.review &&
        (m.incomplete || m.repeat || m.repeatOn || m.repeatUnclear),
    )
    .map((m) => m.when!.to);
  return days.sort().pop() ?? null;
}

const ORDER: GapStatus[] = ["look", "due", "declined", "up_to_date", "not_applicable"];

/** Every rule, in order of what needs doing, with its flags; then the problem pages. */
export function buildGaps(built: Built, chart: Pick<Chart, "patient" | "reviewDate">): { gaps: Gap[]; flags: Flag[] } {
  const src = new Map(built.sources.map((x) => [x.id, x]));
  const where = (m: Mention) => {
    const d = src.get(m.source);
    const what = d ? (d.kind === "other" || d.kind === "report" ? (d.title.toLowerCase().startsWith("the ") ? d.title : `the ${d.title}`) : DOC_WORDS[d.kind]) : "the record";
    return `${what}${d?.date ? ` of ${formatDay(d.date)}` : ""}, page ${m.page}`;
  };
  const dob = built.dob;
  const facts: Facts = { age: dob ? ageOn(dob, chart.reviewDate) : null, sex: chart.patient.sex?.toLowerCase(), dob, review: chart.reviewDate, mentions: built.mentions, where };
  const soon = addDays(chart.reviewDate, rules().dueSoonDays);
  const rows = rules().rules.map((rule, i) => ({ rule, i, a: applyRule(rule, facts) }));
  const high = (a: Answer) => (a.flags.some((x) => x.severity === "high") ? 0 : 1);
  rows.sort((x, y) => ORDER.indexOf(x.a.status) - ORDER.indexOf(y.a.status) || high(x.a) - high(y.a) || x.i - y.i);
  const gaps: Gap[] = [];
  const flags: Flag[] = [];
  const pagesOf = (ms: Mention[]) => [...new Set(ms.map((m) => m.page))].sort((a, b) => a - b);
  for (const { rule, a } of rows) {
    const id = `G${gaps.length + 1}`;
    const mine = a.status === "not_applicable" ? [] : a.flags.filter((x, i) => a.flags.findIndex((y) => y.kind === x.kind && y.text === x.text) === i);
    const ids = mine.map((x) => {
      const f: Flag = { id: `F${flags.length + 1}`, kind: x.kind, severity: x.severity, text: x.text, gap: id, mentions: x.ms.map((m) => m.id), pages: pagesOf(x.ms) };
      flags.push(f);
      return f.id;
    });
    const last = lastDone(rule, facts, a);
    gaps.push({
      id,
      rule: rule.key,
      name: rule.name,
      group: rule.group,
      status: a.status,
      why: a.why,
      next: a.next ?? null,
      soon: a.status === "up_to_date" && Boolean(a.next && a.next <= soon),
      mentions: a.ms.map((m) => m.id),
      missing: a.missing ?? [],
      ...(last ? { lastDone: last } : {}),
      flags: ids,
      ...(a.followUp ? { followUp: a.followUp } : {}),
      ...(a.again && (a.status === "due" || a.status === "look" || a.status === "declined") ? { again: a.again } : {}),
    });
  }
  const page = (kind: FlagKind, severity: Flag["severity"], n: number, text: string) => flags.push({ id: `F${flags.length + 1}`, kind, severity, text, gap: null, mentions: [], pages: [n] });
  for (const p of built.pages) {
    if (p.status === "other_patient")
      page("other_patient", "high", p.n, `Page ${p.n} is about another patient (${p.note?.match(/\((.*)\)/)?.[1] ?? "different header"}). Excluded: nothing on it is used. It may be misfiled.`);
    if (p.status === "duplicate") page("duplicate_page", "low", p.n, `Page ${p.n} repeats page ${p.duplicateOf}. Read once.`);
    if (built.injectionPages.includes(p.n)) page("injection", "high", p.n, `Page ${p.n} has text written to an AI (telling it what to mark as done). Ignored: it is not proof of anything.`);
    if (p.status === "ok" && p.source === "ocr" && (p.confidence ?? 100) < LOW_OCR_CONFIDENCE)
      page("low_ocr", "medium", p.n, `Page ${p.n} was hard to read (OCR confidence ${Math.round(p.confidence ?? 0)}%). Check it against the page image.`);
  }
  return { gaps, flags };
}
