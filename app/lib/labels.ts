/** Words the screens use. No Node imports, so the browser can use them. */
import type { DecisionAction, DocKind, FlagKind, GapStatus, TestStatus, Tracking } from "./types";

export const STATUS_WORDS: Record<GapStatus, string> = { due: "Due", look: "Needs a look", declined: "Declined", up_to_date: "Up to date", not_applicable: "Doesn't apply" };

export const FLAG_LABELS: Record<FlagKind, string> = {
  abnormal: "Result needs follow-up",
  date_conflict: "Dates disagree",
  patient_word: "No report, only an account",
  no_date: "No date",
  close_date: "Date not exact",
  incomplete: "Not completed",
  not_enough: "Does not count",
  history: "History",
  missing_fact: "Missing fact",
  ordered: "Ordered, no result",
  old_decline: "Declined before",
  shorter_repeat: "Sooner than usual",
  someone_else: "Someone else's test",
  hospice: "Hospice",
  no_quote: "Words not found",
  unclear_result: "Result not clear",
  unclear_repeat: "Repeat date not clear",
  other_patient: "Another patient",
  duplicate_page: "Repeated page",
  injection: "Ignored text",
  low_ocr: "Check the scan",
};
export const DOC_LABELS: Record<DocKind, string> = {
  visit_note: "Visit note",
  report: "Report",
  lab_result: "Lab results",
  letter: "Letter",
  phone_note: "Phone note",
  history: "History",
  other: "Other",
};
export const TEST_STATUS_WORDS: Record<TestStatus, string> = { done: "Done", ordered: "Ordered", declined: "Declined", missed: "Not done", suggested: "Suggested" };
export const DECISION_LABELS: Record<DecisionAction, string> = { confirm: "Open: act on it", close: "Closed with proof", declined: "Patient declined", not_applicable: "Doesn't apply" };
export const TRACKING_LABELS: Record<Tracking, string> = { to_do: "To do", contacted: "Contacted", scheduled: "Scheduled", done: "Done" };
