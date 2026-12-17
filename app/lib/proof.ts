/**
 * Closing a gap by hand: what a person has to show. Plain code, used by the decision route and the tests.
 *
 * The test has to count for this rule, be in date on the review date, and be newer than whatever opened the gap:
 * the abnormal result, or the test already in the chart that did not close it.
 */
import { formatDay } from "./format";
import { proofTests, ruleFor, testName } from "./rules";
import type { Gap } from "./types";
import { ageOn, parseLength, shift } from "./when";

const bareName = (key: string) => testName(key).replace(/^[A-Z](?=[a-z])/, (c) => (testName(key).startsWith("Pap") ? c : c.toLowerCase()));

type Given = { test: unknown; doneOn: string; note: string; bothDone: boolean };
type On = { dob?: string | null; review: string; today: string };

/** The test that closes the gap (null when two tests did), or what is wrong, in words for the form. */
export function checkProof(g: Pick<Gap, "rule" | "followUp" | "lastDone" | "missing" | "again">, given: Given, on: On): { test: string | null } | { title: string; message: string } {
  const { doneOn, note } = given;
  const rule = ruleFor(g.rule);
  const proof = proofTests(rule, g).find((t) => t.test === given.test);
  if (!proof && !rule.needsAll)
    return g.followUp && !proofTests(rule, g).length
      ? { title: "Nothing to close it with", message: "This result needs a clinician's plan, not another test. Mark it open, or say why the rule doesn't apply." }
      : g.again && given.test
        ? {
            title: "Not the test that was asked for",
            message: `A page asked for another ${bareName(g.again)}. A different test does not close this gap. If a clinician decides it is enough, mark the gap "Doesn't apply" and say why.`,
          }
        : { title: "Pick the test", message: "Choose which test was done." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(doneOn) || shift(doneOn, 0, "d") !== doneOn) return { title: "Add the date", message: "Closing a gap needs the day the test was done." };
  if (doneOn > on.today) return { title: "Check the date", message: "The test cannot have been done in the future." };
  if (on.dob && doneOn < on.dob) return { title: "Check the date", message: "That day is before the patient was born." };
  if (note.length < 3) return { title: "Say where the proof is", message: 'For example "Report from Northside Imaging, scanned today".' };
  if (g.followUp && !proof) return { title: "Nothing to close it with", message: "This result needs a clinician's plan, not another test. Mark it open, or say why the rule doesn't apply." };
  if (g.followUp?.after && (proof?.sameDay ? doneOn < g.followUp.after : doneOn <= g.followUp.after))
    return { title: "Too early to close it", message: `This gap is open because of a result from ${formatDay(g.followUp.after)}. The follow-up has to be later than that.` };
  if (!g.followUp && g.lastDone && doneOn <= g.lastDone)
    return { title: "Already in the chart", message: `The chart has a test from ${formatDay(g.lastDone)}, and it did not close this gap. Use a newer one, or say why the rule doesn't apply.` };
  if (proof?.fromAge && on.dob && ageOn(on.dob, doneOn) < proof.fromAge)
    return { title: "Too early to close it", message: `${proof.name} counts from age ${proof.fromAge}. The patient was ${ageOn(on.dob, doneOn)} that day.` };
  if (rule.needsAll && g.missing.length > 1 && !given.bothDone)
    return { title: "Both tests are missing", message: `Confirm that both were done: ${g.missing.map(testName).join(" and ")}. Use the older date.` };
  const every = parseLength(rule.needsAll ? rule.counts[0].every : proof!.every);
  if (every) {
    const until = shift(doneOn, every.n, every.unit);
    if (until <= on.review) return { title: "Too old to close it", message: `This test counts for ${every.text}. Done on ${formatDay(doneOn)}, it ran out on ${formatDay(until)}.` };
  }
  return { test: proof?.test ?? null };
}
