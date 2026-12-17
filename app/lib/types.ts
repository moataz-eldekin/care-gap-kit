// Shared types used by the server and the browser.

export type Credential = "MD" | "DO" | "NP" | "PA" | "RN" | "Other";

/** admin manages accounts; provider adds charts and reviews the gaps. */
export type Role = "admin" | "provider";

export type ProviderProfile = {
  credentials: Credential;
  specialty: string;
  npi?: string;
};

/** A logged-in account as the app sees it (never includes the password hash). */
export type User = {
  id: string;
  role: Role;
  email: string;
  name: string;
  createdAt: string;
} & Partial<ProviderProfile>;

/** A provider account: a user with a profile. */
export type Provider = User & ProviderProfile & { role: "provider" };

/** What is saved in data/accounts.json. */
export type StoredAccount = User & { passwordHash: string };

/** A friendly error that is safe to show in the UI. */
export type AppError = {
  title: string;
  message: string;
  status?: number | null;
  code?: string;
  requestId?: string;
};

/** One request made to Sully, recorded for the developer panel. */
export type ApiCall = {
  id: string;
  label: string;
  method: string;
  path: string;
  requestHeaders: Record<string, string>;
  requestBody?: string; // truncated for display
  status: number | null;
  ok: boolean;
  latencyMs: number;
  requestId?: string;
  responsePreview?: string;
  error?: string;
  curl: string;
  demo: boolean;
  note?: string;
  usage?: { promptTokens: number; completionTokens: number };
  at: string;
};

export type ToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };

// ---------- Pages ----------

/** What the page header says (read by Text to JSON, compared with the chart's patient in plain code). */
export type PageHeader = {
  patientName: string | null;
  dob: string | null; // YYYY-MM-DD
  docType: string | null; // "Office Visit Note", "Colonoscopy Report"
  date: string | null; // date of service, YYYY-MM-DD
  kind?: DocKind | null;
  author: string | null;
  facility: string | null;
};

/**
 * visit_note  a clinician's visit note
 * report      the report of a procedure or scan itself (colonoscopy, mammogram, CT, pathology)
 * lab_result  laboratory results
 * letter      a letter or consult note from another office
 * phone_note  a phone call, portal message or nurse note
 * history     a problem list, health maintenance list or an intake form the patient filled in
 * other       anything else (fax cover, order sheet)
 */
export type DocKind = "visit_note" | "report" | "lab_result" | "letter" | "phone_note" | "history" | "other";

/**
 * ok             read and used
 * other_patient  the header names another patient: excluded, nothing on it is used
 * duplicate      word for word the same as an earlier page: not read again
 * blank          no text worth reading
 */
export type PageStatus = "ok" | "other_patient" | "duplicate" | "blank";

export type Page = {
  n: number;
  text: string;
  /** text = the PDF's own text layer or pasted text; ocr = read from the page image on this server. */
  source: "text" | "ocr";
  /** OCR mean confidence, 0-100. */
  confidence?: number;
  /** True when a page image is stored (data/charts/<id>/page-<n>.png). */
  image?: boolean;
  status: PageStatus;
  duplicateOf?: number;
  header?: PageHeader;
  /** Why the page was excluded, in plain words. */
  note?: string;
};

/** One document: pages in a row with the same kind and date. `S2` = the 2nd document. */
export type Source = {
  id: string;
  kind: DocKind;
  title: string;
  date: string | null;
  author: string | null;
  facility: string | null;
  pages: number[];
};

// ---------- What the pages say ----------

/** The earliest and latest day a written date can mean. "2019" is 2019-01-01 to 2019-12-31. */
export type When = { from: string; to: string };

export type MentionKind = "test" | "history" | "smoking" | "bmi";

/**
 * done       the test was done
 * ordered    ordered, referred, scheduled or a kit was given, with no result on that page
 * declined   the patient said no
 * missed     cancelled, a no-show, or never done although it was planned
 * suggested  only recommended, due or discussed
 */
export type TestStatus = "done" | "ordered" | "declined" | "missed" | "suggested";

/** One fact written on one page. `P12` = the 12th in page order. */
export type Mention = {
  id: string;
  page: number;
  source: string;
  kind: MentionKind;
  /** Tests: a key from config/rules.json. History: a history key. */
  key: string;
  /** As written ("Colonoscopy 2019, normal"). */
  written: string;
  quote: string | null;
  found: boolean;
  /** The page's own date: how recent this line is. */
  pageDate: string | null;
  /** Someone in the family or household, as written ("brother"). Never counts for this patient. */
  forOther: string | null;
  // tests
  status?: TestStatus;
  dateText?: string | null;
  when?: When | null;
  /** `when` is only the date of the page that mentions it ("DXA was ordered last fall"), not the day it happened. */
  noted?: boolean;
  result?: string | null;
  /** record = written in a report, a result or by a clinician; patient = only the patient's word. */
  reporter?: "record" | "patient";
  /** The document is the report or the result itself. */
  isReport?: boolean;
  /** The test could not be completed or read. */
  incomplete?: boolean;
  /** "Repeat in 3 years", as written, and as a length of time. */
  repeatText?: string | null;
  /** The words that ask for the repeat, when they are outside the quote. */
  repeatQuote?: string | null;
  repeat?: string | null;
  /** "Next one due April 2025": the days it can mean. */
  repeatOn?: When | null;
  /** The page asks for a repeat and plain code cannot tell when. */
  repeatUnclear?: boolean;
  /** The page lets another test do, or asks for two together: "repeat colonoscopy or CT colonography". */
  repeatChoice?: boolean;
  /** What plain code made of the result (lib/results.ts). Only "normal" closes a gap. */
  reading?: "normal" | "abnormal" | "unclear" | "none";
  readingNote?: string;
  /** Done somewhere else, and the page says the report is not here. */
  noReport?: boolean;
  /** The words are not on the page, or the page never names the test. It can open a gap, never close one. */
  weak?: boolean;
  // history
  state?: "has" | "ruled_out";
  /** The label and the words disagree, or it was only planned. A person decides. */
  unsure?: boolean;
  /** `unsure` only because a "no" or "denies" comes earlier in the same list. Enough to keep a gap open. */
  afterNo?: boolean;
  // smoking
  smoking?: { status: "current" | "former" | "never" | null; packYears: number | null; quit: When | null; quitText: string | null; atLeast?: boolean; restarted?: boolean };
  // bmi
  bmi?: number;
};

// ---------- Gaps ----------

/**
 * due             nothing in the chart shows it was done in time
 * look            the chart does not settle it: a person must
 * declined        the patient said no within the last year
 * up_to_date      done in time, with the proof
 * not_applicable  the rule is not for this patient
 */
export type GapStatus = "due" | "look" | "declined" | "up_to_date" | "not_applicable";

export type DecisionAction = "confirm" | "close" | "declined" | "not_applicable";
export type Decision = {
  action: DecisionAction;
  /** Close with proof: which test, and when it was done (YYYY-MM-DD). */
  test: string | null;
  doneOn: string | null;
  note: string;
  by: string;
  at: string;
};
export type Tracking = "to_do" | "contacted" | "scheduled" | "done";

/** One rule applied to this patient. `G3` = the 3rd one on the list. */
export type Gap = {
  id: string;
  rule: string;
  name: string;
  group: string;
  status: GapStatus;
  /** Why, in plain words. Written by plain code. */
  why: string;
  /** The next due date (up to date), or the date it ran out (due). */
  next: string | null;
  /** Up to date, but due within the next 90 days. */
  soon: boolean;
  /** The proof, or the lines that leave it open. */
  mentions: string[];
  /** The tests still missing, when a rule needs more than one. */
  missing: string[];
  /** A page asked for this very test again, sooner than the rule. Another kind of test does not settle it. */
  again?: string;
  /** Open because of a result: only a follow-up test done after this day closes it. */
  followUp?: { after: string | null };
  /** The last test that did not close the gap: proof has to be newer than this. */
  lastDone?: string | null;
  flags: string[];
  decision?: Decision;
  tracking?: { state: Tracking; at: string; by: string };
};

/**
 * abnormal         a result that needs a next step, with no next step in the chart
 * date_conflict    two pages give dates that change the answer
 * patient_word     it reads like the patient's own account, with no report
 * no_date          done, but no date
 * close_date       the date is not exact enough to settle it
 * incomplete       the test could not be completed
 * not_enough       a different test was done, which does not count
 * history          the patient's history changes or may change the rule
 * missing_fact     the chart lacks a fact the rule needs (pack-years, BMI, sex)
 * ordered          ordered, with no result in the chart
 * old_decline      declined more than a year ago, or a different test was declined
 * shorter_repeat   the clinician asked for it sooner than the rule
 * someone_else     the test on the page was a relative's
 * hospice          the patient is in hospice
 */
export type GapFlagKind =
  | "abnormal"
  | "date_conflict"
  | "patient_word"
  | "no_date"
  | "close_date"
  | "incomplete"
  | "not_enough"
  | "history"
  | "missing_fact"
  | "ordered"
  | "old_decline"
  | "shorter_repeat"
  | "someone_else"
  | "hospice"
  | "no_quote"
  | "unclear_result"
  | "unclear_repeat";
/** Problems with the pages themselves. */
export type PageFlagKind = "other_patient" | "duplicate_page" | "injection" | "low_ocr";
export type FlagKind = GapFlagKind | PageFlagKind;

/** Something a person should know before deciding. `F3` = the 3rd one. */
export type Flag = {
  id: string;
  kind: FlagKind;
  severity: "high" | "medium" | "low";
  text: string;
  gap: string | null;
  mentions: string[];
  pages: number[];
};

// ---------- What M1 writes ----------

/** For the care team (note) or for the patient (message), about one gap. */
export type Line = {
  gap: string;
  text: string;
  /** True when M1's line failed a check and plain code's line is shown instead. */
  fallback: boolean;
};

export type CheckId = "cited" | "numbers" | "dates" | "names" | "advice" | "private" | "plain";
export type Issue = { check: CheckId; text: string; gap?: string; part?: "note" | "message"; noRewrite?: boolean };
export type CheckResult = { id: CheckId; label: string; pass: boolean; detail: string };

export type ReadInfo = { documents: number; counts: Record<GapStatus, number>; flags: number; usable: number; excluded: number };

export type Step<T> = {
  status: "idle" | "running" | "done" | "error";
  startedAt?: string;
  finishedAt?: string;
  progress?: string;
  result?: T;
  error?: AppError;
};

export type Review = {
  sources: Source[];
  mentions: Mention[];
  gaps: Gap[];
  flags: Flag[];
  /** M1's line for the care team: one per gap that is due or needs a look. */
  notes: Line[];
  /** M1's line for the patient: one per gap that is due. */
  messages: Line[];
  /** M1 lines removed by the last pass, with why. */
  dropped: Array<{ text: string; why: string }>;
  checks: CheckResult[];
  issues: Issue[];
  /** 1 = M1's first try passed, 2 = after the one rewrite, 0 = no M1 call. */
  attempts: number;
  /** M1's JSON for the kept attempt (the eval saves it to replay the sample in demo mode). */
  source?: unknown;
  /** A hash of what M1 was sent, so a recorded answer is replayed only for the same request. */
  linesKey?: string;
  /** Raw Text to JSON output per chunk, cached by chunk hash. */
  chunks: Record<string, unknown>;
  key: string;
  at: string;
};

// ---------- Charts ----------

/** One patient's chart. Stored in data/charts/<id>.json. */
export type Chart = {
  id: string;
  createdAt: string;
  updatedAt: string;
  demo: boolean;
  provider: Pick<Provider, "id" | "name" | "credentials" | "specialty">;
  /** The patient, as staff entered them. Pages naming anyone else are excluded. */
  patient: { name: string; dob?: string; sex?: string };
  title: string;
  /** The day the gaps are worked out for. Every "due" counts to this day. */
  reviewDate: string;
  pages: Page[];
  sample?: string;
  sourceName: string;
  review?: Review;
  /** Reading: Text to JSON, plain code, then M1's lines. */
  read: Step<ReadInfo>;
  signed?: { by: string; at: string };
  calls: ApiCall[];
};
