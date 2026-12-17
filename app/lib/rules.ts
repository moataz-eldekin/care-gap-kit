/** The rules in config/rules.json: what each one needs, what counts, and where it comes from. Read once. */
import { readFileSync } from "node:fs";
import path from "node:path";

export type Rule = {
  key: string;
  name: string;
  plain: string;
  group: string;
  who: {
    sex?: "female" | "male";
    minAge?: number;
    maxAge?: number;
    under?: string;
    over?: string;
    has?: string;
    not?: string[];
    minBmi?: number;
    smoking?: { packYears?: number; quitWithinYears?: number; ever?: boolean };
  };
  counts: Array<{ test: string; every: string; countsFromAge?: number; unnamed?: boolean }>;
  needsAll?: boolean;
  notEnough?: Record<string, string>;
  doesNotApply?: Record<string, string>;
  clinicianDecides?: Record<string, string>;
  settledBy?: Record<string, string[]>;
  /** An abnormal result in `tests` stays open until a later normal one in `clears`. `needs` is what a person may close it with; `twice` asks for two normal tests on different days; `sameDay` lists tests that count from the same sample. */
  followUp?: { tests: string[]; needs: string[]; clears: string[]; say: string; notes?: Record<string, string>; twice?: { unless?: string[] }; sameDay?: string[] };
  /** A shorter interval above a value. */
  sooner?: { test: string; above: number; every: string; say: string };
  /** Where this sample makes a choice the source does not. Shown with the rule. */
  ours?: string;
  repeatNeeded?: { test: string; pattern: string; say: string };
  offer: string;
  source: { title: string; url: string; date: string };
};
export type TestInfo = { name: string; plain: string; words: string[]; code?: { system: string; code: string; display: string } };
export type Rules = {
  checkedOn: string;
  askAgainAfter: string;
  askAgainNote?: string;
  dueSoonDays: number;
  dueSoonNote?: string;
  tests: Record<string, TestInfo>;
  historyKeys: string[];
  rules: Rule[];
};

let cached: Rules | undefined;
export function rules(): Rules {
  cached ??= JSON.parse(readFileSync(path.join(process.cwd(), "config", "rules.json"), "utf8")) as Rules;
  return cached;
}
export const ruleFor = (key: string): Rule => rules().rules.find((r) => r.key === key)!;
export const testName = (key: string): string => rules().tests[key]?.name ?? key.replace(/_/g, " ");

/** Words that name a test, with the rules they belong to. Longest first, so "hcv rna" is found before "hcv". */
let names: Array<{ re: RegExp; test: string }> | undefined;
export function testWords(): Array<{ re: RegExp; test: string }> {
  names ??= Object.entries(rules().tests)
    .flatMap(([test, t]) => t.words.map((w) => ({ w, test })))
    .sort((a, b) => b.w.length - a.w.length)
    .map(({ w, test }) => ({ re: new RegExp(`(?<![a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z])`, "i"), test }));
  return names;
}
/** A test in the patient's words ("low-dose lung scan"). */
export const testPlain = (key: string): string => rules().tests[key]?.plain ?? testName(key).toLowerCase();

/** `fromAge`: the test counts from this age. `sameDay`: it can come from the same sample as the result it follows. */
export type Proof = { test: string; name: string; every: string | null; fromAge?: number; sameDay?: boolean };
/**
 * What a person may close a gap with. An open result needs its follow-up test; every other gap needs a test that
 * counts, or the very test a page asked to repeat. Both have to be in date: a mammogram from 2019 settles a question from 2019, and this year's is still due.
 */
export function proofTests(rule: Rule, gap?: { followUp?: { after: string | null }; again?: string }): Proof[] {
  const counts = new Map(rule.counts.filter((c) => !c.unnamed).map((c) => [c.test, c]));
  const proof = (test: string): Proof => {
    const c = counts.get(test);
    // A follow-up that is not a screening test (a biopsy, an ultrasound) holds as long as the rule's main test.
    const every = c?.every ?? (gap?.followUp ? rule.counts[0].every : null);
    return {
      test,
      name: testName(test),
      every: every && every !== "once" ? every : null,
      ...(c?.countsFromAge ? { fromAge: c.countsFromAge } : {}),
      ...(gap?.followUp && rule.followUp?.sameDay?.includes(test) ? { sameDay: true } : {}),
    };
  };
  return (gap?.followUp ? (rule.followUp?.needs ?? []) : gap?.again ? [gap.again] : [...counts.keys()]).map(proof);
}
