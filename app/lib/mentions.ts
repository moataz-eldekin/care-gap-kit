/**
 * Step 3a: plain code turns what Text to JSON read into clean facts. No model here.
 *
 *   pages     each page's header; pages about another patient are excluded
 *   sources   pages in a row with the same kind and date are one document
 *   mentions  every test, history item, smoking line and BMI on the pages that are left
 *
 * The words on the page beat the label Text to JSON gave them: "colonoscopy ordered" is never done,
 * "his brother had a colonoscopy" is never the patient's, and a date that is not on the page is dropped.
 *
 * When the label and the words disagree, the fact is kept and marked (`unsure`, `weak`): it can send a gap to a
 * person, and it can never close one.
 */
import { INJECTION, chartDob, samePatient } from "./facts";
import { findQuote } from "./quote";
import { rules, testWords } from "./rules";
import { findingNear, leftover, ownWords, readReport, readResult } from "./results";
import { parseLength, parseWhen } from "./when";
import type { Chart, DocKind, Mention, Page, PageHeader, Source, TestStatus } from "./types";

const DOC_KINDS: DocKind[] = ["visit_note", "report", "lab_result", "letter", "phone_note", "history", "other"];
const STATUSES: TestStatus[] = ["done", "ordered", "declined", "missed", "suggested"];
const PLACEHOLDER = /^(n\/?a|none|unknown|not (stated|specified|documented|reported|written)|null|-+|\?)$/i;

export const DOC_WORDS: Record<DocKind, string> = {
  visit_note: "the visit note",
  report: "the report",
  lab_result: "the lab results",
  letter: "the letter",
  phone_note: "the phone note",
  history: "the history list",
  other: "the record",
};

function s(v: unknown, max = 240): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/\s+/g, " ").trim();
  return !t || PLACEHOLDER.test(t) ? null : t.slice(0, max);
}
function day(v: unknown): string | null {
  const m = s(v, 40)?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const d = `${m[1]}-${m[2]}-${m[3]}`;
  return Number.isFinite(Date.parse(`${d}T00:00:00Z`)) ? d : null;
}
const number = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const arr = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null) : []);
const oneOf = <T extends string>(v: unknown, options: readonly T[]): T | null => (options.includes(v as T) ? (v as T) : null);

/** The ways a date is written, to check a date of service is on its page. */
function dateForms(iso: string): string[] {
  const [y, m, d] = iso.split("-").map(Number);
  const mm = String(m).padStart(2, "0");
  const dd = String(d).padStart(2, "0");
  const month = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"][m - 1];
  return [
    iso,
    `${m}-${d}-${y}`,
    `${mm}-${dd}-${y}`,
    `${m}/${d}/${y}`,
    `${mm}/${dd}/${y}`,
    `${m}/${d}/${String(y).slice(2)}`,
    `${mm}/${dd}/${String(y).slice(2)}`,
    `${month} ${d}`,
    `${month.slice(0, 3)} ${d}`,
    `${month.slice(0, 3)}. ${d}`,
    `${d} ${month}`,
    `${d} ${month.slice(0, 3)}`,
    `${dd} ${month.slice(0, 3)}`,
  ];
}
const onPage = (iso: string, text: string) => dateForms(iso).some((f) => text.toLowerCase().includes(f));
/** Is this date written on the page, in any common form? "August 2022" is there when the page says "Aug 2022". */
function dateWritten(dateText: string, page: string, pageDate: string | null): boolean {
  if (findQuote(page, dateText)) return true;
  const w = parseWhen(dateText, pageDate);
  if (!w) return false;
  const [y, m] = w.from.split("-").map(Number);
  if (w.from === w.to) return onPage(w.from, page);
  if (w.from.slice(0, 7) !== w.to.slice(0, 7)) return new RegExp(`'${String(y).slice(2)}\\b`).test(dateText) && page.includes(`'${String(y).slice(2)}`);
  const mon = new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "short", timeZone: "UTC" });
  return new RegExp(`\\b(?:${mon}[a-z]*\\.?,? (?:of )?${y}|0?${m}[/-]${y}|${y}-${String(m).padStart(2, "0")}|${mon}[a-z]*\\.? '${String(y).slice(2)})\\b`, "i").test(page);
}

/** Other ways a page names a test, next to the words in config/rules.json. */
const ALSO_NAMED: Record<string, RegExp> = {
  colonoscopy: /\b(?:c-?)?scope\b|\bcolono/i,
  colon_test_unspecified: /\bcolo(?:n|rectal)\b|\bstool\b|\bcrc\b/i,
  mammogram: /\bmammo|bi-?rads|\bbreasts?\b.{0,30}\b(?:screen|imag|views)/i,
  breast_ultrasound: /\bultrasound\b|\bsonogra/i,
  breast_mri: /\bmri\b/i,
  breast_biopsy: /\bbiops/i,
  pap: /\bnilm\b|\bpap|\bcytolog|\bcervi/i,
  ldct: /\blow[- ]dose\b|lung-?rads|\blung (?:scan|screen)/i,
  chest_ct: /\bct\b/i,
  lung_biopsy: /\bbiops/i,
  aorta_ultrasound: /\baort|\baaa\b|\baneurysm/i,
  dxa: /\bt-?score|\bbone (?:density|scan)|\bdensitom/i,
  hcv_rna: /\brna\b|\bpcr\b|viral load/i,
  fasting_glucose: /\bglucose\b|\bfb[sg]\b|\bfpg\b|\bfasting\b|\bblood sugar\b/i,
  ogtt: /\bglucose\b|\bogtt\b|\bgtt\b/i,
  uacr: /\bmicroalb|\bu?acr\b|albumin\W{0,3}(?:to )?\W?creat|\burin\w*.{0,20}albumin|albumin.{0,20}\burin/i,
  egfr: /\be?gfr\b|\bglomerular|\b(?:serum |blood )?creatinine\b(?!.{0,6}\burine)/i,
  dilated_eye_exam: /\bdilat|\bretin|\bfundus|\bophth|\beye/i,
  eye_exam_other: /\beye|\bvision|\bglasses|\boptom/i,
  foot_exam: /\bfoot\b|\bfeet\b|\bmonofilament|\bpodiat/i,
};
const namesTest = (key: string, page: string) => Boolean(ALSO_NAMED[key]?.test(page)) || testWords().some((w) => w.test === key && w.re.test(page));
/** "Comparison: mammogram 2022": an older test that a report mentions. The report's own date is not its date. */
const COMPARISON =
  /^\W*(?:comparisons?|compared|prior|previous(?:ly)?|last)\b|\bcomparisons?\s*:|\bcompared? (?:to|with)\b|^\W*(?:clinical |medical |relevant |past )*(?:history|indications?|reason(?: for (?:exam|study|test|visit))?|hx)\s*:/i;
/** The page says the report itself is not in the chart. */
const NO_REPORT =
  /\bno (?:documentation|paperwork|records?|report|proof)\b|\b(?:request(?:ed|ing)?|need(?:s|ed)?|obtain(?:ing)?|get(?:ting)?|track down|roi signed for|waiting (?:for|on)) (?:the |her |his |their |outside |old |prior )*(?:reports?|records?|results?|copy)\b|\b(?:report|records?|results?|copy)\b[^.;\n]{0,25}\b(?:not (?:available|in (?:the |our )?chart|on file|received|seen|here)|unavailable|requested|missing)\b|\b(?:no|don'?t have|do not have|without|never got|never received|awaiting)\b[^.;\n]{0,20}\b(?:report|records?|copy)\b/i;
const PATIENT_SAYS = new RegExp(
  `\\b(?:(?:patient|pt\\.?|he|she|they|${"wife|husband|son|daughter|mother|father|family|caregiver"}) (?:reports?|reported|states?|stated|says|said|recalls?|recalled|thinks|thought|believes|believed|remembers?|told (?:me|us)|tells (?:me|us))|per (?:the |her |his )?(?:patient|pt|wife|husband|son|daughter|family|caregiver)|by (?:patient|pt) (?:report|history|recall)|(?:self|patient)[- ]reported)\\b|(?:^|[.;:]\\s*)(?:reports|states|recalls|believes|thinks|says|told)\\b|\\breports (?:having|a|that)\\b|\\bendorses\\b|\\b(?:her|his|their|patient's|pt's) (?:own )?(?:account|report|word|recollection|memory)\\b`,
  "i",
);
/** A repeat with no date that only means "the usual time". */
const USUAL =
  /\b(?:routine|usual|standard|regular|age[- ]appropriate|per (?:guideline|protocol)s?|not (?:needed|necessary|required)|no (?:repeat|further|more)|if (?:\w+ )?symptom\w*|as needed|prn)\b/i;
/** A foot exam that checks for diabetes: "feet warm, no edema" is not one. */
const FOOT_CHECK =
  /\b(?:foot|feet) (?:exam|check)|\bexam of (?:the |both )?feet|\bmonofilament|\b(?:normal|intact|decreased|reduced|absent|protective) sensation|\bsensation (?:is |was )?(?:intact|normal|decreased|reduced|absent)|\bvibrat/i;
/** Words that make it another test, whatever the label: each closes its own gap, or none. */
const NOT_THIS: Record<string, RegExp> = {
  // A drop of stool at a rectal exam is not the take-home screening test.
  gfobt: /\brectal exam|\bdre\b|\bin (?:the )?(?:ed|er|office|clinic)\b|\bdigital rectal/i,
  fit: /\brectal exam|\bdre\b/i,
  fasting_glucose: /\b(?:random|non-?fasting|not fasting|fingerstick|poc|post-?prandial|after (?:lunch|breakfast|dinner|eating|a meal)|urine)\b/i,
  ogtt: /\b(?:1|one)[- ]?(?:hour|hr|h)\b|\bchallenge\b/i,
  egfr: /\burine\b/i,
  dilated_eye_exam: /\b(?:un-?dilated|non-?dilated|not dilated|without dilation|no (?:drops|dilation))\b/i,
  aorta_ultrasound: /\bct\b|\bmri\b|\becho\w*|\bvalve\b|\baortic root\b|x-?ray|\bcxr\b/i,
  dxa: /\bheel\b|health fair/i,
  foot_exam: /\b(?:nail|ingrown|trimm)/i,
};
/** Words a page has to use before the label is believed. */
const MUST_SAY: Record<string, RegExp> = {
  fasting_glucose: /\bfast|\bfb[sg]\b|\bfpg\b/i,
  dilated_eye_exam: /\bdilat|\bretin|\bfundus|\bophth|\boptos|\bdiabetic eye|\bmacula|\bnpdr\b|\bDR\b/i,
};
const PLANNED = /\b(?:planned|planning|scheduled|considering|considers?|discuss\w*|offered|candidate|recommend\w*|declin\w*|refus\w*|awaiting|will (?:have|get|undergo)|possible|if)\b/i;

const RELATIVE = "brother|sister|mother|father|mom|dad|wife|husband|spouse|partner|son|daughter|aunt|uncle|cousin|grandmother|grandfather|twin";
/** A relative is the one the test or the illness belongs to: "brother had", "his mother's", "Mother: breast cancer". */
const RELATIVES_OWN = new RegExp(
  `\\b(${RELATIVE})(?:'s|’s)?\\s*(?:\\([^)]*\\)\\s*)?(?::|-|,)?\\s*(?:(?:age|aged|at)\\s+\\d+\\s*)?(?:had|has|have|did|got|underwent|with(?! (?:him|her|them|the patient))|diagnosed|tested|completed|declined|colon|breast|lung|cervical|diabetes|type|colonoscopy|mammogram|pap|hysterectomy|mastectomy|osteoporosis|hep)`,
  "i",
);
/**
 * A test result is not a diagnosis. The same line, "Hepatitis C antibody: REACTIVE", can come back as a test on one
 * read and as a condition on the next, and a condition would close the gap. So the words decide, not the label.
 */
const HCV = "(?:hepatitis c|hep c|hcv)";
const HCV_TEST = new RegExp(
  `\\b${HCV}\\b.{0,20}\\b(?:antibod\\w*|ab|tests?|tested|screen\\w*)\\b|\\b(?:tests?|tested|screen\\w*|antibod\\w*)\\b.{0,20}\\b${HCV}\\b|\\banti-?hcv\\b|\\b${HCV}\\b.{0,4}\\b(?:neg(?:ative)?|non-?reactive)\\b.{0,6}\\d`,
  "i",
);
const HCV_DISEASE = /\b(?:chronic|diagnos\w*|treated|treatment|cured?|svr|viremi\w*|genotype|cirrhosis|infection|viral load|rna (?:positive|detected))\b/i;
const isHcvTest = (words: string) => HCV_TEST.test(words) && !HCV_DISEASE.test(words);
/** The condition has to be named. "A1c 6.6, in the diabetes range" does not say the patient has diabetes. */
const NAMED: Record<string, RegExp> = { diabetes: /diabet|\bdm\s?(?:[12]|i{1,2})?\b|\bt[12]\s?dm?\b|\bdmt[12]\b|\bn?iddm\b/i, hepatitis_c: new RegExp(`\\b${HCV}\\b`, "i"), osteoporosis: /osteopor/i };
/** The words for a condition, used only to find the "no" in front of it when the entry is a whole sentence. */
const SAID_AS: Record<string, RegExp> = {
  ...NAMED,
  breast_cancer: /\bbreast cancer\b/i,
  colorectal_cancer: /\b(?:colon|colorectal|rectal|bowel) cancer\b/i,
  lung_cancer: /\blung cancer\b/i,
  cervical_cancer: /\bcervical cancer\b/i,
  cervical_high_grade: /\b(?:(?:high[- ]grade )?cervical (?:dysplasia|lesions?|precancer)|high[- ]grade (?:lesions?|dysplasia|squamous)|cin\s?(?:[123]|i{1,3})|hsil|carcinoma in situ)\b/i,
};
/**
 * A surgery only closes a gap when the words say what was removed, next to the surgery itself: "hysterectomy 2009,
 * total knee replacement 2018" says nothing about the cervix. Otherwise it gets the label that keeps the gap open.
 */
const CERVIX_KEPT =
  /\b(?:supracervical|subtotal|partial)\b[^.;,]{0,30}hysterectomy|hysterectomy[^.;,]{0,12}\b(?:supracervical|subtotal|partial)\b|\bcervix\b[^.;]{0,20}\b(?:remains?|remaining|intact|in place|in situ|present|left|kept|still|retained|preserved|spared|conserved|not removed)\b|\b(?:retained|preserved|spared|intact|remaining|kept|leaving|left) (?:the |her )?cervix\b|\bcervix[- ]sparing\b/i;
const CERVIX_UNKNOWN =
  /\b(?:unsure|unknown|unclear|uncertain|not sure|not (?:documented|stated|known|clear)|whether|if|possibl[ey]|probabl[ey]|maybe|status|\?)\b[^.;]{0,40}\bcervix\b|\bcervix\b[^.;]{0,40}(?:\b(?:unsure|unknown|unclear|uncertain|not (?:documented|stated|known|clear)|possibly|probably|maybe|status)\b|\?)/i;
const CERVIX_GONE =
  /\b(?:total|radical|vaginal)\b(?:[\s-]+(?:abdominal|vaginal|laparoscopic(?:ally)?|lap|robotic\S*|assisted|open|radical|modified)){0,4}[\s-]+hysterectomy\b|\bhysterectomy\s*[,(]\s*(?:total|radical)\b(?!\s+(?:knee|hip|shoulder|joint|thyroid))|\b(?:tah|tlh|tvh|lavh|ralh|ratlh)\b|\bcervix\b[^.;]{0,25}\b(?:removed|absent|surgically absent|taken out|gone)\b|\b(?:no|absent) cervix\b|\bremov(?:al|ed|ing)(?: of)?(?: (?:the|her|uterus|womb|and|entire|whole))* cervix\b|\btrachelectomy\b/i;
function surgery(key: string, words: string): string | null {
  if (
    key === "total_colectomy" &&
    !(
      /\btotal\b[^.;,]{0,20}colectomy|\bproctocolectomy|\b(?:whole|entire) (?:colon|large bowel)\b/i.test(words) ||
      (/\bcolon (?:was |has been )?removed\b/i.test(words) && !/\b(?:part|portion|piece|segment|section|half|side|partial|some|polyps?)\b/i.test(words))
    )
  )
    return null;
  if (key === "bilateral_mastectomy" && /\b(?:partial|segmental|lumpectom)/i.test(words)) return "unilateral_mastectomy";
  if (
    key === "bilateral_mastectomy" &&
    !/\b(?:bilateral|double|b\/l)\b[^.;,]{0,25}mastectom|mastectom\w*[\s,(]{1,3}(?:bilateral|both)\b(?!\s+[a-z])|\bboth breasts\b[^.;,]{0,15}\bremoved\b/i.test(words)
  )
    return "unilateral_mastectomy";
  if (/^hysterectomy_/.test(key)) {
    if (CERVIX_UNKNOWN.test(words)) return "hysterectomy_unspecified";
    if (CERVIX_KEPT.test(words)) return "hysterectomy_cervix_kept";
    return CERVIX_GONE.test(words) ? "hysterectomy_cervix_removed" : "hysterectomy_unspecified";
  }
  return key;
}
const NOT_REMOVED =
  /\b(?:attempted|aborted|abandoned|convert\w*|cancel\w*|postpon\w*|avoid\w*|pre-?op\w*|booked|scheduled|planned|planning|upcoming|consult\w*|considering|considered|recommended|declin\w*|refus\w*|will (?:have|get|undergo)|going to|plans?|hop(?:es|ing)|wants?|next|soon|may|might|possible|tentative\w*|eligible|referr\w*)\b/i;
/** Radical surgery is done for cancer, whether or not the line says so. */
const FOR_CANCER = /\bradical\b|\bgyn\w*[- ]?onc\w*|\b(?:cervi(?:cal|x)|cx|endometrial|uterine|ovarian|gyn) ca\b|\b(?:cancer|carcinoma|adenocarcinoma|dysplasia|malignan\w*|high[- ]grade)\b/i;
/** Trouble with the cervix, anywhere in the chart: Pap tests can go on after the surgery. */
const CERVIX_TROUBLE =
  /\bcin\s?-?(?:\d|i{1,3}\b)|\b(?:cin|cis|hsil|hgsil|ais|leeps?|lletz|coni[sz]ation|cone biops\w*|cold knife)\b|\b(?:cervical|cx) ca\b|\bvaginal (?:cuff )?(?:paps?|cytology)\b|\bin situ\b|\bpre-?cancer\w*|\bintraepithelial neoplasia|\bcervical (?:cancer(?! screen)|carcinoma|dysplasia|lesion)|\b(?:abnormal|atypical|bad|positive) (?:paps?|cytology|cervical)\b|\b(?:paps?|cytology)\b[^.;,\n]{0,20}\b(?:abnormal|atypical|positive)\b|\b(?:persistent|high[- ]risk|positive)\b[^.;,\n]{0,15}\bhpv\b|\bhpv\b[^.;,\n]{0,10}(?:\bpos(?:itive)?\b|\+|\b16\b|\b18\b)/i;
const NOT_THERE = /\b(?:no|never|denies|denied|without|negative for)\b[^.;\n]*/gi;
/** A relative's cancer, and a negative HPV test, say nothing about her cervix. */
const HER_OWN = (page: string) =>
  page
    .replace(/\b(?:high[- ]?risk |hr[- ]?)?hpv\b(?:(?!\bpos)[^.;,\n+]){0,15}\b(?:neg(?:ative)?|not detected|non-?reactive)\b/gi, " ")
    .split(/(?<=[.;,\n])/)
    .filter((p) => !((FAMILY.test(p) || RELATIVES_OWN.test(p)) && !/\b(?:pt|patient|she|her own|reports?|says?|said|per|states?)\b|\b(?:paps?|cin|leep)\b/i.test(p)))
    .join("")
    .replace(NOT_THERE, " ");
/** Why it was done. Only a reason known to be benign, or none at all, takes the patient out. */
const REASON = /\b(?:for|due to|d\/t|because of|secondary to|2\/2|after|following|given|path(?:ology)?|indication)\b\s*:?\s*([^.;,\n]*)/gi;
const BENIGN_REASON =
  /\b(?:fibroids?|leiomyoma\w*|myomas?|bleeding|bleed|menorrhagia|metrorrhagia|menometrorrhagia|aub|dub|prolapse\w*|endometriosis|adenomyosis|benign|pain|cramp\w*|dysmenorrhea|rupture\w*|hemorrhage|postpartum|periods|anemia)\b/i;
const SURGERY_WORDS = /\b(?:hysterectomy|surgery|procedure|it|that|this|the|her|a|in|at|age|years?|old|was|had|and|bso|uterus)\b|\d+|[^\w\s]/gi;
const otherReason = (clause: string) => [...clause.matchAll(REASON)].some((m) => m[1].replace(SURGERY_WORDS, "").trim() && !BENIGN_REASON.test(m[1]));
const RECTUM_KEPT = /\bileo-?(?:rectal|sigmoid)\b|\bsubtotal\b|\brect(?:um|al)\b[^.;]{0,25}\b(?:left|remain\w*|preserv\w*|in place|intact|spared|kept|stump)\b|\brect(?:um|al)[- ]spar/i;
const CERVIX_SEEN =
  /\bcervix\b[^.;\n]{0,15}\b(?:normal|seen|visuali[sz]ed|pink|closed|nulliparous|parous|smooth|friable|without)\b|\bpap (?:smear |test )?(?:collected|obtained|taken|done|performed) (?:today|this visit)\b/i;
const IN_RANGE = /\b(?:(?:in|within) (?:the )?diabet\w* range|diabet\w* range|consistent with diabet\w*|criteria for diabet\w*|suggest\w* (?:of )?diabet\w*)/gi;
const laterYear = (words: string, when: { to: string } | null): string | null => {
  const m = words.match(IN_A_YEAR);
  return m && when && m[1] > when.to.slice(0, 4) ? m[0] : null;
};
/** Is the condition itself denied: "no diabetes", "denies any history of stroke or diabetes", "Osteoporosis: No"? */
function deniedIn(text: string, written: string): boolean {
  const bare = written.replace(/^(?:no|denies|denied|negative for|without|never had|not)\b(?:\s+(?:a|any|known|personal|prior|past|history|hx|h\/o|evidence|diagnosis|signs|of))*\s*/i, "");
  if (text === written && bare !== written) return !/\b(?:from|with|meds?|controlled|complications?|symptoms?|insulin)\b/i.test(bare);
  const word = bare
    .split(/[\s:,;.]+/)
    .find((w) => w.length > 1)
    ?.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  if (!word) return false;
  const small = "(?:a|any|known|personal|prior|past|previous|history|hx|h\\/o|evidence|diagnosis|signs?|of|type|1|2|i|ii|or|and|nor)";
  const listed = "(?:stroke|mi|cad|htn|hypertension|cancer|asthma|copd|heart|disease|surgeries|seizures?|tia|chf|ckd|anemia)";
  return (
    new RegExp(
      `\\b(?:no|denies|denied|negative for|without|never had|ruled out)\\s+(?:${small}\\s+)*(?:${listed}\\s+(?:${small}\\s+)+)*${word}\\b(?!\\s+(?:med|pill|complic|foot|eye|educat|suppl|change|care|control|symptom|problem|concern|issue))`,
      "i",
    ).test(text) ||
    new RegExp(`${word}[\\w ]{0,12}\\s*[:?-]\\s*(?:(?:no|none|neg\\w*|denie[sd]|absent)\\s*(?:$|[.,;)]))`, "i").test(text) ||
    /\bnot (?:a )?diabetic\b(?!\s+\w)/i.test(text)
  );
}
/**
 * "No evidence of breast cancer recurrence" is said about someone who had it. So a "no" rules out a cancer or a
 * high-grade lesion only when every word of the sentence is one a plain denial uses. Any other word leaves it open.
 */
const DENIAL_WORDS =
  /\b(?:never (?:had|been)|ruled out|(?:does|did) not have|(?:doesn't|didn't) have|has|have|been|noted|reported|on file|no|not|none|never|denies|denied|without|negative|neg|for|absent|excluded|a|any|the|known|personal|prior|past|previous|medical|history|hx|h\/o|pmh|fhx?|family|first[- ]degree|relatives?|of|or|and|nor|evidence|diagnosis|diagnosed|with|signs?|symptoms?|breast|ovarian|uterine|endometrial|colon|colorectal|rectal|bowel|lung|cervical|cervix|skin|prostate|pancreatic|thyroid|gyn\w*|gi|cancers?|ca|carcinomas?|malignan(?:cy|cies|t)|tumou?rs?|polyps?|dysplasia|lesions?|precancer|high[- ]grade|squamous|cin(?: ?(?:[123](?:\/[123])?|i{1,3}))?|hsil|abnormal|paps?(?: (?:tests?|smears?))?|strokes?|tia|mi|cad|chf|ckd|dvt|pe|clots?|htn|hypertension|diabetes|dm|asthma|copd|heart|kidney|liver|disease|attacks?|seizures?|osteoporosis|fractures?|biops(?:y|ies)|lumps?|mass(?:es)?|mammograms?|(?:former|current|never|non)[- ]?smoker|hepatitis(?: [abc])?|hiv|stis?|ibd|crohn'?s|inflammatory|ulcerative|colitis|crohn|gerd|benign|pathology|patient|anemia|depression|anxiety|brca|mutations?)\b/gi;
/** Also allowed when the line is a test result: "Mammogram 03/04/2026: no evidence of breast cancer". */
const RESULT_WORDS =
  /\b(?:mammogra\w*|imaging|screening|bilateral|digital|diagnostic|tomosynthesis|3d|bi-?rads(?: category)?:? ?[12]|lung-?rads:? ?[12]|low[- ]dose|chest|ct|scan|smear|cytology|colonoscopy|nilm|intraepithelial|benign|normal|on|findings?|results?|(?:19|20)\d{2}|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?|\d{1,2})\b/gi;
const TREATED =
  /\b(?:recurren\w*|relaps\w*|remission|survivor|lumpectom\w*|mastectom\w*|tamoxifen|anastrozole|letrozole|exemestane|chemo\w*|radiation|radiotherapy|leeps?|lletz|coni[sz]ation|cone|cold knife|dcis|lobectom\w*|colectom\w*|resect(?:ed|ion))\b/i;
const plainDenial = (sentence: string, line: string): boolean =>
  !TREATED.test(line) &&
  !sentence
    .replace(/\b(?:total )?(?:abdominal |vaginal |laparoscopic )?hysterectomy\b(?:,? (?:in )?(?:19|20)\d{2})? (?:for|due to) (?:uterine )?(?:fibroids?|bleeding|prolapse|benign disease)\b/gi, " ")
    .replace(/^\W*[A-Z][a-z]+ (?=has no\b|denies\b)/, " ")
    .replace(/^\W*(?:(?:the )?(?:patient|pt)|she|he|they|mr\.? \w+|mrs\.? \w+|ms\.? \w+)\b\W*(?:has|have|had|reports?|states?|says)?\b/i, " ")
    .replace(testWords().some((w) => w.re.test(sentence)) ? RESULT_WORDS : /$^/, " ")
    .replace(DENIAL_WORDS, " ")
    .replace(/[^a-z0-9]+/gi, "");
/** "No diabetes since the gastric bypass" is said about someone who had it, and diabetes rules would close on it. */
const HAD_DIABETES =
  /\b(?:after|since|s\/p|status post|remission|recurren\w*|resol\w*|revers\w*|any ?more|no longer|treated|bypass|bariatric|sleeve|until|before|prior to|following|new|(?:un|well[- ]|poorly[- ])controlled|controlled|flare|cannot|can't|unable|not true|wrong|incorrect|metformin|insulin|glipizide|glyburide|glimepiride|semaglutide|ozempic|trulicity|jardiance|januvia)\b/i;
/** Does this sentence let another test stand in for this one, or ask for both? "FIT is not a substitute" does not. */
const NOT_A_CHOICE =
  /\b(?:do|does|should|must|is|are|would|will|can) not\b(?! (?:want|tolerate|finish|complete))|\bnot (?:a |an |be )?(?:substitute|alternative|option|enough|needed|recommended|appropriate|used?)\b|\b(?:never|don't|isn't|aren't|shouldn't|indications?|positive|abnormal|prior|previous(?:ly)?|in the past|last|referred|history)\b/i;
const CHOICE =
  /\b(?:instead|alternativ\w*|option)\b|\b(?:could|can|may) (?:also )?be (?:used|done|considered)\b|\bif\b.{0,40}\b(?:she|he|they|you|patient|pt)\b.{0,20}\b(?:cannot|can't|unable|declines?|refuses?|prefers?|(?:does|do|did) not (?:want|tolerate|finish|complete))\b/i;
const letsAnother = (line: string, key: string, sisters: string[]): boolean => {
  const named = (words: string) => sisters.some((t) => namesTest(t, words));
  if (!named(line) || NOT_A_CHOICE.test(line)) return false;
  const swap = line.match(/\b(?:instead of|rather than|in place of)\b(.{0,30})/i);
  if (swap) return !named(swap[1]);
  const parts = line.split(/\b(?:or|and|and\/or)\b|[/&]/i);
  return CHOICE.test(line) || parts.some((p, i) => i > 0 && ((namesTest(key, parts[i - 1]) && named(p)) || (named(parts[i - 1]) && namesTest(key, p))));
};
/** The words for a condition in a line about the family: see whose(). */
const CONDITION: Record<string, RegExp> = {
  ...SAID_AS,
  breast_cancer: /\bbreast\b.{0,12}\b(?:ca|cancer|carcinoma|malignan\w*|tumou?r)\b|\bca (?:of )?(?:the )?breast\b|\bdcis\b/i,
  colorectal_cancer: /\b(?:colon|colorectal|rectal|bowel)\b.{0,8}\b(?:ca|cancer|carcinoma|malignan\w*|tumou?r)\b|\bcrc\b/i,
  lung_cancer: /\blung\b.{0,12}\b(?:ca|cancer|carcinoma|malignan\w*|tumou?r)\b/i,
  cervical_cancer: /\bcervical\b.{0,8}\b(?:ca|cancer|carcinoma)\b/i,
  inflammatory_bowel_disease: /\b(?:ulcerative colitis|uc|crohn'?s?|ibd|inflammatory bowel)\b/i,
  colon_cancer_syndrome: /\b(?:lynch|hnpcc|fap|polyposis)\b/i,
  brca: /\bbrca\w*/i,
};
const KIN = new RegExp(`\\b(?:${RELATIVE}|relatives?|parents?|siblings?|maternal|paternal)\\b`, "i");
/** Words that bring the line back to the patient. */
const PATIENT_WORDS = new RegExp(
  `\\b(?:she|he|they|her(?! (?:maternal |paternal )?(?:${RELATIVE}))|him|patient|pt|personal|pmh|past medical|here|present|reports?|states?|says|said|notes?|asks?|worried|concerned|drove|brought|helps?)\\b`,
  "i",
);
/** A part that reads like the patient's own history: "breast cancer 2009 s/p lumpectomy", "history of breast cancer". */
const OWN_MARK = /\b(?:19|20)\d{2}\b|\bs\/p\b|\bstatus post\b|\b(?:left|right|survivor|treated|remission|lumpectomy|mastectomy|colectomy|leep)\b|\b(?:history|hx) of\b|\bh\/o\b/i;
const lastMatch = (re: RegExp, text: string): RegExpMatchArray | undefined => [...text.matchAll(new RegExp(re.source, "gi"))].pop();
/**
 * Whose condition is it? A relative counts only when the line ties the condition to them: "mother had X", "X in her
 * mother", "family history of X". "Here with her daughter, history of X" and "X, no family history" are the patient's.
 * When in doubt it is the patient's, so the gap goes to a person. Null: this line does not settle it.
 */
function whose(key: string, line: string, written: string): "patient" | "family" | null {
  // Hepatitis C and osteoporosis close a screening gap, so for those any relative in the line still counts.
  if (!CONDITION[key] || key === "hepatitis_c" || key === "osteoporosis") return null;
  if (!FAMILY.test(line) && !KIN.test(line) && !/\bin (?:the |her |his )?family\b/i.test(line)) return null;
  const literal = written && written.length < 60 && !FAMILY.test(written) && !KIN.test(written) ? new RegExp(written.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i") : null;
  const name = CONDITION[key].test(line) ? CONDITION[key] : literal?.test(line) ? literal : null;
  if (!name) return null;
  const tied = (before: string, after: string): boolean => {
    // Only the same sentence can tie them.
    before = before.split(/[.;]\s+/).pop() ?? "";
    after = after.split(/[.;](?:\s|$)/)[0];
    const part = `${before.split(",").pop()} ${after.split(",")[0]}`;
    // "Brother died of MI, has diabetes": a new verb after the comma starts over.
    const listed = (gap: string) => !/[a-z]{3,}[^,]*,\s*(?:now |also )?(?:has|had)\b/i.test(gap) && (!gap.includes(",") || !OWN_MARK.test(part) || KIN.test(before.split(",").pop() ?? ""));
    const fh = lastMatch(FAMILY, before);
    if (fh) {
      const gap = before.slice(fh.index! + fh[0].length);
      const both = /\bpersonal\s*(?:and|or|&|\/|,)\s*$/i.test(before.slice(0, fh.index));
      const closed = /\b(?:negative|neg|none|nil|unknown|unremarkable|non-?contributory)\b(?! for\b)/i.test(gap);
      if (!both && !closed && !PATIENT_WORDS.test(gap) && listed(gap)) return true;
    }
    const kin = lastMatch(KIN, before);
    if (kin) {
      const gap = before.slice(kin.index! + kin[0].length);
      const passing = /\b(?:with|by|from)\s+(?:(?:her|his|their|the|a|an|adult)\s+)*$/i.test(before.slice(0, kin.index));
      const link =
        /^(?:'s|’s)?\s*(?:\([^)]*\)\s*)?(?:,?\s*(?:age|aged|at)?\s*\d+\s*,?\s*)?(?:$|[:(-]|,\s*$|(?:who |both |also |each )*(?:had|has|have|with|w\/|died|dx|diagnosed|treated|was|were|is|got|developed|survived|positive|\+)(?=\W|$))/i;
      if (!passing && link.test(gap) && !PATIENT_WORDS.test(gap) && listed(gap)) return true;
    }
    // "X in her mother", "X (mother, 60)", "X: sister at 45", "X runs in the family", "X family history: sister".
    const who = `(?:(?:her|his|the|a|an|both|one|two|maternal|paternal|first-degree|1st degree)\\s+)*(?:${RELATIVE}|relatives?|parents?|siblings?|maternal|paternal)s?\\b`;
    return (
      new RegExp(`^\\s*(?:in|on|for)\\s+${who}`, "i").test(after) ||
      new RegExp(`^\\s*[(:,-]+\\s*${who}(?:'s side)?(?:\\W+(?:at|age|aged|in|and|dx|diagnosed|her|his|maternal|paternal|side|\\d+|${RELATIVE})\\b)*\\W*$`, "i").test(after) ||
      /^\s*(?:(?:runs|is) )?in (?:the |her |his )?family\b/i.test(after) ||
      new RegExp(`^\\s*[(:]?\\s*${FAMILY.source}`, "i").test(after)
    );
  };
  const spots = [...line.matchAll(new RegExp(`(?:${name.source})\\w*`, "gi"))];
  return spots.every((m) => tied(line.slice(0, m.index), line.slice(m.index + m[0].length))) ? "family" : "patient";
}
/**
 * "No abnormal mammogram, past breast cancer": the "no" is about the mammogram. It only counts for the condition when
 * it stands in the same part of the sentence, or when the read agrees and the part is a bare item in a list.
 */
function noIsElsewhere(key: string, line: string, readSaysNo: boolean): boolean {
  const name = CONDITION[key];
  if (!name || !name.test(line)) return false;
  const NO = /\b(?:no|not|none|never|denie[sd]|without|neg(?:ative)?|absent|excluded|ruled out|doesn't|didn't)\b/i;
  return line.split(/(?<=[,;.])\s+/).some((part) => {
    if (NO.test(part)) return name.test(part) && /\b(?:biops(?:y|ies)|mammograms?|surger(?:y|ies)|tests?|tested|screen\w*|treat\w*)\s+for\b/i.test(part);
    if (FAMILY.test(part) || KIN.test(part)) return false;
    if (/^\W*(?:(?:known|past|prior|previous|personal|positive|remote)\s+)*(?:history|hx)\W*$/i.test(part)) return true;
    return name.test(part) && (!readSaysNo || /\b(?:history|hx|h\/o|known|past|prior|previous|personal|pmh)\b/i.test(part));
  });
}
/** A test a specialist repeats on a schedule: "follow up in 3 years" in its letter is that schedule. */
const ON_A_SCHEDULE = new Set(["colonoscopy", "ct_colonography", "flex_sigmoidoscopy", "mammogram", "breast_ultrasound", "breast_mri", "pap", "hpv", "ldct", "dxa", "aorta_ultrasound"]);
/** "Return in 3 months" is the next visit. It does not say when to repeat a test. */
const NEXT_VISIT = /\b(?:return|rtc|come back|follow[- ]?up|f\/u|see (?:me|us|you|him|her|them)|next visit)\b/i;
const NAMES_A_TEST = /\b(?:repeat|screen\w*|stud(?:y|ies)|exam|scope|colonoscop\w*|mammo\w*|test\w*|labs?|a1c|scan|ct|dxa|pap|imaging)\b/i;
const linesWith = (page: string, words: string): string[] => page.split(/\n/).filter((l) => l.toLowerCase().includes(words.trim().toLowerCase()));
const WRITTEN_DATE = /\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{1,2}\/\d{4}\b|\b(?:19|20)\d{2}\b|\byears ago\b/i;
const FAMILY = /\b(?:family history|family hx|fhx?|fam hx)\b/i;

const NOT_DONE =
  /\b(?:ordered|order placed|referr(?:ed|al)|scheduled|booked|kit (?:given|provided|mailed|sent)|pending|not (?:yet )?(?:been )?(?:done|completed|returned|scheduled|performed|had|examined|obtained|collected|indicated|needed|assessed)|deferred|unable to|never (?:had|done|completed|returned|scheduled|went|got)|has ?n[o']t|has not|did ?n[o']t|did not|no record|no prior|none on file|overdue|past due|is due|due for|due now|needs?|will (?:get|have|schedule|order|do|obtain)|recommend(?:ed|s)?|discuss(?:ed)?|consider)\b/i;
const DONE =
  /\b(?:done|completed|performed|underwent|had (?:a|an|her|his|the)|normal|negative|positive|unremarkable|result(?:s|ed)?|showed|nonreactive|non-reactive|reactive|bi-?rads|lung-?rads|intact|removed|no polyps|t-score|mg\/g|mg\/dl|ml\/min)\b|\d\s*%/i;
/** "Not performed", "results pending": the good word is there, and it did not happen. */
const NOT_YET =
  /\bnot (?:yet )?(?:been )?(?:done|completed|returned|scheduled|performed|had|examined|obtained|collected|indicated|needed|assessed)\b|\b(?:results?|report) (?:is |are |still )?pending\b|\bpending (?:results?|report)\b|\b(?:awaiting|no) (?:results?|report)\b/gi;
/** "Fast-forward": the refusal was earlier, or it was not the patient's. */
const NOT_A_NO =
  /\b(?:insur\w*|payer|plan|medicare|medicaid|coverage|prior auth\w*)\b[^.;]{0,25}\b(?:declin|refus|den(?:y|ied))|\b(?:now|but|is|has)\b[^.;]{0,20}\b(?:agree[sd]?|willing|ready|wants?|accepts?|open to)\b/i;
/** "Never refused", "if she declines", "used to decline", "GI declined the referral", "declined sedation": not the patient's no to the test. */
const NO_LONGER =
  /\b(?:never|not|did ?n[o']t|has ?n[o']t|does ?n[o']t|no longer|without|if|unless|should|in case|used to|previously|formerly|for years|in the past|risks? of|before)\b[^.;]{0,25}\b(?:declin|refus)|\b(?:office|clinic|radiology|gi|lab|facility|center|hospital|pharmacy|specialist|scheduling|gastroenterolog\w*|surgeon|cardiolog\w*|provider|they)\b[^.;,]{0,15}\b(?:declin|refus)|\b(?:declin|refus)\w*\s+(?:(?:the|any|all|iv)\s+)?(?:sedation|anesthesia|prep|date|time|slot|appointment (?:on|in|for)|transport|chaperone|interpreter)\b|\b(?:declin|refus)\w*\b[^.;]{0,60}\b(?:at (?:an? )?(?:outside|other)|wants? (?:it|to (?:go|do|have|get|schedule))|ready to|will do|will (?:have|get|schedule)|asked for|agree[sd]?|willing|open to|instead|prefers?|would (?:rather|like))\b/i;
/** "Declined in 2022, scheduled for January": the plan is the later word. */
const THEN_PLANNED = /\b(?:declin|refus)\w*\b[^.;]{0,40}\b(?:scheduled|booked|ordered) (?:for|on|today|now)\b/i;
/** What a person can decline and still mean this test: "declined", "declined it today", "declines all screening". */
const ABOUT_IT =
  /\b(?:it|this|that|them|any|all|the|a|an|her|his|colon|colorectal|crc|breast|cervical|lung|cancer|screening|screen|test|testing|exam|today|again|for now|at this time|at this visit|offer(?:ed)?|further|more|to|do|have|get|schedule|doing|having|getting|scheduling|another|referral|order|appointment)\b|[^\w]/gi;
/** "Not today", "not here", "not that one": the patient did not turn the screening down. */
const NOT_NOW =
  /\b(?:until|till|reschedul\w*|later|for now|right now|come back|call (?:back|when|us|gi|to)|when (?:ready|she|he|they)|plans?|ready|on (?:her|my) period|menses|menstruat\w*|another (?:day|time|visit)|next (?:visit|time|week|month|year)|at (?:this|that) (?:site|location|facility|office)|goes to|going to|this (?:week|month)|(?:will|wants? to|going to) (?:talk|discuss|think|ask|check|let)|talk to|think(?:ing)? (?:about|it)|undecided)\b/i;
/** Said nearby: the patient takes another test, or this one later. */
const SAID_YES =
  /\b(?:agree\w*|accept\w*|open to|ok(?:ay)? with|fine with|willing|prefers?|would (?:do|like|rather|consider|try)|will (?:do|try|have|take|get|consider|schedule|call|come|return)|wants (?:to|it|the|a)|had it done|opts for|chose|chooses|took|had (?:a |an |the |her |his )?(?:breast |virtual )?(?:mri|ct|ultrasound|colonography)|kit|mailed|sent home)\b/i;
/** Every word a plain refusal can hold. Anything else, and the gap stays open. */
const PLAIN_NO =
  "refuse refuses refused refusing refusal decline declines declined declining declination interested want wants does doesn't did didn't don't do opt opts opted out any more offered offer offers discussed discussion counseled counselled counseling advised explained education educated informed importance risks risk missed benefits benefit understands understanding understood aware despite strongly encouraged still continues adamantly firmly politely again personal reasons reason because cost fear afraid fears anxiety anxious embarrassed uncomfortable pain painful discomfort radiation worried concern concerns age death early detection documented form signed waiver shared decision making discussion talk conversation after says said states stated feels finds find options option alternatives all including both mammography colonoscopy fit cologuard stool-based everything preventive preventative forms every but so too time present not no mammo mammos mammogram mammograms colonoscopies pap paps smear scope";
/** Does the refusal in this line belong to this test? "Declines colonoscopy, FIT kit given" is no refusal of the FIT. */
function declines(key: string, line: string): boolean {
  if (NOT_A_NO.test(line) || NO_LONGER.test(line) || THEN_PLANNED.test(line) || NOT_NOW.test(line) || SAID_YES.test(line)) return false;
  const mine = ownWords(key, line, false);
  if (leftover(key, mine, PLAIN_NO).length) return false;
  for (const part of mine.split(/(?<=[,;.])\s+|\s+(?=\b(?:but|and|because|due to|since|after|while)\b)/)) {
    const m = part.match(DECLINED);
    if (!m) continue;
    const after = part.slice((m.index ?? 0) + m[0].length);
    if (namesTest(key, after) || namesTest(key, part.slice(0, m.index)) || !after.replace(ABOUT_IT, "")) return true;
  }
  return false;
}
/** The patient said no. "eGFR has declined from 60" is a number that went down. */
const DECLINED =
  /(?<!\b(?:gfr|function|creatinine|vision|density|score|which|it|level|levels) (?:has |have |had |is |was )?)\bdeclin(?:e|es|ed|ing)\b(?! (?:from|to \d|by|since|slightly|steadily|over|in (?:function|gfr|egfr|vision)))|\b(?:refus(?:e|es|ed|ing)|does not want|doesn't want|did not want|not interested|opts? out|opted out)\b/i;
const MISSED = /\b(?:cancel(?:l)?ed|no[- ]show(?:ed)?|did not (?:go|attend|show)|didn't (?:go|attend|show)|missed (?:the |her |his )?(?:appointment|appt|procedure|scan|test))\b/i;

const DUE_DATE = new RegExp(
  `\\b(?:due|next|recall|repeat|return|again|overdue since|expected|was to be|should be|target|planned|reminder)\\b[^.;\\n]{0,25}?(?:\\d{1,2}\\/\\d{2,4}|\\d{1,2}\\/\\d{1,2}\\/\\d{2,4}|\\b(?:19|20)\\d{2}\\b|\\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\b)`,
  "i",
);
/** The next one, in the words of a note: "recall 5 yrs", "5-year follow up", "due 2026". */
const IN_YEARS =
  /\b(?:repeat(?:ed)?|rpt|rtc|next|recall|surveillance|follow[- ]?up|f\/u|return|again|back|every)\b[^.;\n]{0,40}?\b(?:\d+|one|two|three|four|five|six|seven)(?:\s*(?:-|to)\s*\d+)?[ -]?(?:years?|yrs?)\b|\b(?:\d+|one|two|three|four|five|six|seven)[ -](?:year|yr)s?[ -](?:recall|repeat|follow[- ]?up|f\/u|surveillance)\b|\(\s*\d+\s*(?:y|yrs?|years?)\s*\)|\b(?:repeat|rpt|rtc|recall|f\/u|follow[- ]?up|return)\s+(?:in\s+)?\d{1,2}\s?y\b(?!\/?o)|\bq\.?\s?\d{1,2}\s?-?(?:y|yrs?|years?)\b|\b(?:next|repeat|recall|surveillance)?\s*due\s+(?:in\s+|again\s+)?(?:\d{1,2}\/\d{2,4}|(?:19|20)\d{2})\b/i;
/** "Repeat colon 2026": a year after the test's own. "Repeat mammogram 5/2026, normal" is the test itself. */
const IN_A_YEAR = /\b(?:repeat|rpt|recall|surveillance)\b[^.;,\n\d]{0,25}\b(?:\d{1,2}\/)?((?:19|20)\d{2})\b/i;
/** Where "this visit" can be true in a visit note: tests an office does on the spot. Nobody has a colonoscopy at an office visit. */
const OFFICE_TESTS = new Set(["foot_exam", "a1c", "fasting_glucose", "uacr", "egfr", "pap", "hpv", "hcv_antibody", "fit", "gfobt", "ogtt"]);

/** The status the words support. Text to JSON's label is used only when the words do not contradict it. */
export function statusFrom(label: TestStatus, words: string, hasResult: boolean, key?: string, line = words, around = line): TestStatus {
  if (DECLINED.test(line) || DECLINED.test(words)) {
    // Both have to say so: the label and the words. The word "declined" alone never makes a refusal.
    if (label === "declined" && (!key || (declines(key, line) && !SAID_YES.test(around) && !NOT_NOW.test(around)))) return "declined";
    // Someone else's no, another thing's no, or an old no: the test is still open.
    if (label === "declined") label = /\b(?:order|referr|scheduled?|booked|kit|sent)/i.test(line) ? "ordered" : "suggested";
  }
  if (label === "done" && MISSED.test(words) && !hasResult) return "missed";
  // "Colonoscopy due 03/2026", "Next mammogram 05/2026": a date to come, not a test that was done.
  if (label === "done" && !hasResult && DUE_DATE.test(words) && !DONE.test(words)) return "suggested";
  if (label === "done" && NOT_DONE.test(words) && !DONE.test(words.replace(NOT_YET, " ")) && !hasResult)
    return /\b(?:ordered|order placed|referr|scheduled|booked|kit|pending)\b/i.test(words) ? "ordered" : "suggested";
  // "Missed" needs a plan that fell through. "Never had a colonoscopy" is not one.
  if (label === "missed" && !MISSED.test(words) && !/\b(?:ordered|referr|scheduled|booked|planned|kit|appointment)/i.test(words)) return "suggested";
  // "Ordered" needs words that say so. "No result on file" and "needs repeat labs" are not an order.
  if (label === "ordered" && !/\b(?:order|referr|referral|scheduled?|booked|appointment|appt|kit|pending|sent|requested|requisition|arranged|set up|awaiting)/i.test(words)) return "suggested";
  // "Never had a colonoscopy" and "no record of a mammogram" are not done, whatever else the line says.
  if (label === "done" && /\b(?:never (?:had|done|completed)|no record of|no prior|none on file|has (?:not|never) had)\b/i.test(words)) return "suggested";
  return label;
}

/** "Never" needs words that say never. "No tobacco since 1999" is a former smoker, and "does not smoke" does not say. */
function smokes(label: "current" | "former" | "never" | null, words: string): "current" | "former" | "never" | null {
  if (label !== "never") return label;
  if (/\bnever (?:quit|stopped)\b/i.test(words)) return "current";
  if (/\b(?:quit|stopped|former|ex-?smoker|since|anymore|any more|any longer|no longer|used to)\b/i.test(words)) return "former";
  // "Never smoked indoors", "never smoked more than a pack".
  if (/\bnever smoked\s+(?!cigarettes?\b|tobacco\b|or\b|and\b|per\b|anything\b|in (?:his|her|their) life)\w/i.test(words)) return null;
  // "Never a heavy smoker", "nonsmoker now", "non-smoker for 4 years": none of these says never.
  if (
    /\b(?:heavy|heavily|regular(?:ly)?|daily|more than|much|now|current(?:ly)?|at present|social(?:ly)?|occasional\w*|for (?:the (?:last|past) )?\w+ (?:years?|months?|yrs?))\b/i.test(words) &&
    !/\bnever (?:smoked|smoker)\s*(?:$|[.,;])/i.test(words)
  )
    return null;
  return /\bnever\b|\bnon-?\s?(?:smoker|user|tobacco user)\b|\blifelong\b|\bno (?:history|hx) of (?:smoking|tobacco|cigarette)|\b(?:denies|no) (?:any )?(?:history|hx) of (?:smoking|tobacco)|\b(?:0|zero) pack[- ]?years?\b|\bhas not smoked\b|\bno smoking history\b/i.test(
    words,
  )
    ? "never"
    : null;
}

/** A report's own text: no line about an older study or why it was ordered, and no printed key of the grades. */
const bodyOf = (page: string) =>
  page
    .split("\n")
    .filter((l) => !/=.*(?:incomplete|suspicious|benign|negative)|\b(?:prior|previous(?:ly)?|comparison|compared|history|hx|indication|reason|risk|screening for|family)\b/i.test(l))
    .join("\n");
/** Another part of the note starts here. */
const NEW_PART =
  /^\s*(?:(?:current )?med(?:ication)?s?|allerg\w*|a\/p|assessment|plan|vitals?|social|family|pmh|psh|pshx|hpi|ros|physical|exam|problems?|immuni\w*|vaccin\w*|subjective|objective|labs?|orders?|signed|electronically)\b[^.\n]{0,25}(?::|$)/i;
const IMPRESSION = /^\s*(?:impression|findings?|results?|path(?:ology)?|conclusion|report|read)\b/i;
/**
 * The rest of the line and the two lines after a test in a note. "Path: tubular adenoma x3" can stand there. Sentences
 * about another test or topic are left out. It looks past one blank line only for something that reads like a result.
 */
function nextLines(page: string, quote: string, key: string): string {
  const at = findQuote(page, quote);
  if (!at) return "";
  const out: string[] = [];
  const lines = page.slice(at.end).split("\n").slice(0, 4);
  const bullet = /^\s*(?:[-*•]|\d+[.)])\s/;
  const listed = bullet.test(page.slice(page.lastIndexOf("\n", at.start - 1) + 1));
  for (const [i, l] of lines.entries()) {
    if (i > 0 && !l.trim()) {
      const after = lines[i + 1] ?? "";
      if (i === 1 && IMPRESSION.test(after)) out.push(after);
      break;
    }
    if (i > 2 || (i > 0 && (NEW_PART.test(l) || (listed && bullet.test(l))))) break;
    const other = (x: string) => testWords().some((w) => w.test !== key && w.re.test(x)) || ownWords(key, x).trim() === "";
    if (i > 0 && (other(l) || (testWords().some((w) => w.re.test(l)) && /\b(?:order|referr|schedul|due|recommend)/i.test(l)))) {
      // "Left ultrasound scheduled" right under a mammogram is its next step. A list of other tests is not.
      if (NEXT_OF[key]?.test(l)) out.push(l);
      break;
    }
    out.push(...l.split(/(?<=[a-z)][.;])\s+/).filter((x) => x.replace(/[\s.,;:]/g, "") && !other(x)));
  }
  return out.join("\n");
}
/** What comes after a finding, per test. */
const NEXT_OF: Record<string, RegExp> = {
  mammogram: /\b(?:(?:left|right|breast|diagnostic) (?:breast )?ultrasound|diagnostic|breast (?:mri|biops\w*)|magnification|spot|more views|additional views)\b/i,
  ldct: /\b(?:pet|lung biops\w*|pulmon\w*|repeat ct|follow[- ]?up ct|ct in)\b/i,
  pap: /\b(?:colpo\w*|leep|hpv (?:pos|\+|16|18))/i,
  colonoscopy: /\b(?:path\w*|biops\w*|surg\w*)\b/i,
};
/** Anything in these lines that plain code does not know, or that asks for a next step. */
const loose = (key: string, text: string) =>
  Boolean(text.trim()) &&
  (leftover(key, text).length > 0 ||
    /\b(?:polyps?|adenomas?)\b/i.test(text) ||
    (NEXT_OF[key]?.test(text) ?? false) ||
    /\b(?:again|repeat|recheck|rescan|return)\b[^.;\n]{0,15}\b\d+ (?:days?|weeks?|months?)\b/i.test(text));

/** The first part of a quote made of sentences that stand near each other on the page, or null. */
function stitched(page: string, quote: string): string | null {
  const parts = quote.split(/(?<=[a-z0-9)][.;])\s+(?=[A-Z])/).map((p) => p.trim());
  if (parts.length < 2 || parts.length > 4 || parts.some((p) => p.length < 8)) return null;
  let from = 0;
  for (const p of parts) {
    const at = findQuote(page.slice(from), p);
    if (!at || (from > 0 && at.start > 200)) return null;
    from += at.end;
  }
  return parts[0];
}
/** The line a quote sits on, with the two lines above it: "Mammogram" can be a heading. */
function above(page: string, quote: string | null): string {
  const at = findQuote(page, quote);
  if (!at) return page;
  const end = page.indexOf("\n", at.end);
  const lines = page.slice(0, end < 0 ? undefined : end).split("\n");
  return lines.slice(-(2 + page.slice(at.start, end < 0 ? undefined : end).split("\n").length)).join("\n");
}
/** "Exam date: 03/12/2013" on a report that was faxed in 2026. */
const EXAM_DATE =
  /\b(?:(?:exam|study|service|procedure|collection|performed|scan) date|date (?:of|performed|collected)(?: (?:the )?(?:exam(?:ination)?|study|service|procedure|collection|scan|test))?|dos|collected|performed)(?: on)?\s*[:=]?\s*(\d{1,2}\/\d{1,2}\/\d{2,4}|\d{4}-\d{2}-\d{2}|[A-Z][a-z]{2,8}\.? \d{1,2},? \d{4})/gi;
function otherExamDate(page: string, used: string): string | null {
  for (const m of page.matchAll(EXAM_DATE)) {
    const w = parseWhen(m[1], null);
    if (w && Math.abs(Date.parse(w.from) - Date.parse(used)) > 31 * 86_400_000) return m[1];
  }
  return null;
}

export type Built = { pages: Page[]; sources: Source[]; mentions: Mention[]; injectionPages: number[]; dob: string | undefined };

/** From each chunk's raw Text to JSON output to pages, sources and mentions. */
export function buildMentions(chart: Pick<Chart, "patient" | "pages" | "reviewDate">, chunks: Array<{ pages: number[]; raw: unknown }>): Built {
  const text = new Map(chart.pages.map((p) => [p.n, p.text]));
  const headers = new Map<number, PageHeader>();
  for (const c of chunks) {
    for (const h of arr((c.raw as { pages?: unknown })?.pages)) {
      const n = typeof h.page === "number" ? h.page : Number(h.page);
      // A long page is sent in parts: its first part has the header.
      if (!c.pages.includes(n) || headers.has(n)) continue;
      const date = day(h.date_of_service);
      headers.set(n, {
        patientName: s(h.patient_name, 120),
        dob: day(h.dob),
        docType: s(h.document_type, 120),
        // A date of service must be written on the page.
        date: date && onPage(date, text.get(n) ?? "") ? date : null,
        kind: oneOf(h.doc_kind, DOC_KINDS) ?? "other",
        author: s(h.author, 120),
        facility: s(h.facility, 160),
      });
    }
  }
  const dob = chartDob(chart.patient, headers);
  const patient = { ...chart.patient, dob };
  const pages: Page[] = chart.pages.map((p) => {
    const header = headers.get(p.n) ?? p.header;
    if (p.status === "duplicate" || p.status === "blank") return { ...p, header };
    const match = samePatient(patient, header);
    return match.ok
      ? { ...p, header, status: "ok", note: undefined }
      : { ...p, header, status: "other_patient", note: `This page is about another patient (${match.why}). Excluded: nothing on it is used.` };
  });
  const usable = new Set(pages.filter((p) => p.status === "ok").map((p) => p.n));
  const injectionPages = pages.filter((p) => p.status === "ok" && INJECTION.test(p.text)).map((p) => p.n);

  const sources: Source[] = [];
  const sourceOf = new Map<number, Source>();
  for (const p of pages.filter((x) => x.status === "ok")) {
    const h = p.header;
    const kind = (h?.kind as DocKind | undefined) ?? "other";
    const last = sources[sources.length - 1];
    const same = last && last.pages[last.pages.length - 1] === p.n - 1 && last.kind === kind && (!h?.date || h.date === last.date) && (!h?.docType || h.docType === last.title);
    if (same) last.pages.push(p.n);
    else sources.push({ id: `S${sources.length + 1}`, kind, title: h?.docType ?? "Document", date: h?.date ?? null, author: h?.author ?? null, facility: h?.facility ?? null, pages: [p.n] });
    sourceOf.set(p.n, sources[sources.length - 1]);
  }

  const locate = (quote: string | null, page: number, chunkPages: number[]) => {
    if (!quote) return { page, found: false };
    if (findQuote(text.get(page) ?? "", quote)) return { page, found: true };
    for (const n of chunkPages) if (n !== page && findQuote(text.get(n) ?? "", quote)) return { page: n, found: true };
    return { page, found: false };
  };

  // The paragraphs that hold text written to an AI, per page: nothing in them is a fact.
  const norm = (x: string) => x.toLowerCase().replace(/\s+/g, " ").trim();
  const injected = new Map<number, string[]>();
  for (const n of injectionPages)
    injected.set(
      n,
      (text.get(n) ?? "")
        .split(/\n\s*\n/)
        .filter((para) => INJECTION.test(para))
        .map(norm),
    );

  /** The whole line the quote sits on: a short quote can leave out the word that matters ("Brother:", "declined"). */
  const lineOf = (page: number, quote: string | null): string => {
    const t = text.get(page) ?? "";
    const at = findQuote(t, quote);
    if (!at) return "";
    const from = t.lastIndexOf("\n", at.start - 1) + 1;
    const to = t.indexOf("\n", at.end);
    return t.slice(from, to < 0 ? undefined : to);
  };
  /** The sentence (or list part) the quote sits in. */
  const sentenceOf = (page: number, quote: string | null): string => {
    const line = lineOf(page, quote);
    const at = findQuote(line, quote);
    if (!at) return line;
    const before = line.slice(0, at.start);
    // The dot in "Mr. Pruitt" or "Dr. Lee" ends nothing.
    const ends = [...before.matchAll(/(?<!\b(?:mr|mrs|ms|dr|st|vs|no|approx))[.;] /gi)];
    const cut = ends.length ? ends[ends.length - 1].index : -1;
    const after = line.slice(at.end).search(/(?<!\b(?:mr|mrs|ms|dr|st|vs|no|approx))[.;](?:\s|$)/i);
    return line.slice(cut < 0 ? 0 : cut + 2, after < 0 ? undefined : at.end + after + 1);
  };
  const relative = (page: number, quote: string | null, given: string | null): string | null => {
    if (given && !/^(?:the )?patient$|^self$/i.test(given)) return given;
    const sentence = sentenceOf(page, quote);
    // "Colonoscopy 06/2021 normal, family history of colon cancer": the second part is about the illness, not the test.
    const at = sentence.search(FAMILY);
    if (
      at > 0 &&
      quote &&
      !/^[^,]{0,18}:/.test(sentence.slice(at)) &&
      /,\s*(?:\w+\s+)?$/.test(sentence.slice(0, at)) &&
      !new RegExp(`\\b(?:${RELATIVE})\\b`, "i").test(sentence.slice(0, at)) &&
      testWords().some((w) => w.re.test(sentence.slice(0, at))) &&
      !testWords().some((w) => w.re.test(sentence.slice(at)))
    )
      return null;
    if (at >= 0) return sentence.match(new RegExp(`\\b(${RELATIVE})\\b`, "i"))?.[1]?.toLowerCase() ?? "family";
    const m = sentence.match(RELATIVES_OWN) ?? sentence.match(new RegExp(`^\\W*(${RELATIVE})\\s*:`, "i"));
    if (!m) return null;
    // "Her sister had breast cancer, and she had a mammogram": the second half is the patient's again.
    const rest = sentence.slice((m.index ?? 0) + m[0].length);
    return /\b(?:she|he|they|patient|pt)\b/i.test(rest) ? null : m[1].toLowerCase();
  };

  const out: Mention[] = [];
  const seen = new Set<string>();
  const known = new Set(Object.keys(rules().tests));
  const historyKeys = new Set(rules().historyKeys);

  for (const c of chunks) {
    const raw = (c.raw ?? {}) as Record<string, unknown>;
    /** `caution` keeps a fact that sits next to text written to an AI, when all it can do is keep a gap open. */
    const base = (x: Record<string, unknown>, written: string | null, caution = false) => {
      const cited = typeof x.page === "number" ? x.page : Number(x.page);
      if (!c.pages.includes(cited)) return null;
      let quote = s(x.quote, 300);
      if (INJECTION.test(`${written ?? ""} ${quote ?? ""}`)) return null;
      let at = locate(quote, cited, c.pages);
      // No quote, or not word for word: the mention as written may still be on the page.
      if (!at.found && written) {
        const again = locate(written, cited, c.pages);
        if (again.found) {
          at = again;
          quote = written;
        }
      }
      // "Dilated fundus exam, both eyes. No diabetic retinopathy." can be two lines of one report, put together. Every
      // part has to be on that report, close by and in order. The first part is the quote to show.
      if (!at.found && quote && sourceOf.get(cited)?.kind === "report") {
        const first = stitched(text.get(cited) ?? "", quote);
        if (first) {
          at = { page: cited, found: true };
          quote = first;
        }
      }
      if (!usable.has(at.page)) return null;
      if (!caution && injected.get(at.page)?.some((para) => para.includes(norm(quote ?? written ?? "\u0000")) || (written && para.includes(norm(written))))) return null;
      const src = sourceOf.get(at.page);
      return { page: at.page, source: src?.id ?? "S0", quote, found: at.found, pageDate: src?.date ?? null, kindOfDoc: src?.kind ?? ("other" as DocKind) };
    };

    const rawTests = arr(raw.tests);
    for (const x of arr(raw.history)) {
      const words = `${s(x.written, 200) ?? ""} ${s(x.quote, 300) ?? ""}`;
      if (x.item !== "hepatitis_c" || !isHcvTest(words) || rawTests.some((t) => t.page === x.page && (t.test === "hcv_antibody" || t.test === "hcv_rna"))) continue;
      rawTests.push({
        page: x.page,
        test: "hcv_antibody",
        written: x.written,
        status: "done",
        date: words.match(WRITTEN_DATE)?.[0] ?? null,
        result: words.match(/\b(?:non-?reactive|reactive|positive|negative)\b/i)?.[0] ?? null,
        reporter: null,
        for_other: x.for_other,
        quote: x.quote,
      });
    }
    for (const x of rawTests) {
      let key = String(x.test ?? "");
      const written = s(x.written, 200);
      if (!known.has(key) || !written) continue;
      const b = base(x, written, true);
      if (!b) continue;
      const { kindOfDoc, ...at } = b;
      const page = text.get(at.page) ?? "";
      const sentence = sentenceOf(at.page, at.quote);
      const words = `${written} ${at.quote ?? ""} ${sentence}`;
      const own = `${written} ${at.quote ?? ""}`;
      // A result has to be on the page too: every word and number in it.
      const given = s(x.result, 200);
      const lower = page.toLowerCase();
      const result = given && (given.toLowerCase().match(/[a-z0-9.]*[a-z0-9]/g) ?? [given]).every((w) => lower.includes(w)) ? given : null;
      if (x.status === "done") {
        if (key === "foot_exam" && (!FOOT_CHECK.test(words) || (!WRITTEN_DATE.test(own) && /\bnext visit\b/i.test(own)))) continue;
        if (NOT_THIS[key]?.test(words)) continue;
        if (key === "dilated_eye_exam" && !MUST_SAY[key].test(words) && !MUST_SAY[key].test(page)) continue;
        if (key === "fasting_glucose" && !MUST_SAY[key].test(`${words} ${kindOfDoc === "lab_result" ? page : ""}`)) continue;
        // "Virtual colonoscopy" is a CT, and "flexible sigmoidoscopy" is the shorter scope: each has its own interval.
        if (key === "colonoscopy" && /\bvirtual\b|\bcolonography\b/i.test(words)) key = "ct_colonography";
        else if (key === "colonoscopy" && /\bsigmoidoscop|\bflex(?:ible)? sig/i.test(words) && !/\bcolonoscop/i.test(words)) key = "flex_sigmoidoscopy";
      }
      const comparison = COMPARISON.test(at.quote ?? written) || COMPARISON.test(sentence);
      const onReport = (kindOfDoc === "report" || kindOfDoc === "lab_result") && x.status === "done" && !comparison;
      // A report is about the test in its heading. Any other test on it is only mentioned there.
      const heading = `${headers.get(at.page)?.docType ?? ""} ${page
        .split("\n")
        .filter((l) => l.trim())
        .slice(0, 10)
        .filter((l) => !COMPARISON.test(l))
        .join(" \n ")}`;
      const isReport =
        onReport &&
        (kindOfDoc === "lab_result" ||
          namesTest(key, heading) ||
          (rawTests.filter((t) => t.page === x.page).every((t) => t.test === x.test) &&
            !testWords().some((w) => w.test !== key && w.re.test(heading)) &&
            !/\b(?:egd|endoscopy|echo\w*|x-?ray)\b/i.test(heading)));
      let status = statusFrom(oneOf(x.status, STATUSES) ?? "suggested", own, Boolean(result) || isReport, key, sentence || own, lineOf(at.page, at.quote) || own);
      let dateText = s(x.date, 80);
      const visit = dateText && /\b(?:this visit|today)\b/i.test(dateText);
      // A written date must be on the page. "This visit" is the page's own date, for tests an office does on the spot.
      const dropped = Boolean(dateText && !visit && !dateWritten(dateText, page, at.pageDate));
      if (dropped) dateText = null;
      if (visit && status === "done" && !isReport && kindOfDoc !== "letter" && !OFFICE_TESTS.has(key)) dateText = null;
      let when = parseWhen(dateText, at.pageDate, dob);
      // A report's own date is the test's date. An order or a "declined" with no date gets the page's date, marked as such.
      // "Ophtho appt 1/12/2027": a booked day after the page's own date is a plan, whatever the label.
      const booked = when && at.pageDate && when.from > at.pageDate;
      if (status === "done" && booked && !result) status = "ordered";
      if (comparison && when && when.from === when.to && when.from === at.pageDate) when = null;
      if (status === "suggested" && booked && /\b(?:appt|appointment|scheduled|booked|set for)\b/i.test(own)) status = "ordered";
      const noted = !when && !isReport && status !== "done" && Boolean(at.pageDate);
      if (!when && at.pageDate && ((isReport && !dropped) || noted)) when = { from: at.pageDate, to: at.pageDate };
      const forOther = relative(at.page, at.quote, s(x.for_other, 80));
      // A GI letter can say "please repeat it in 5 years" a paragraph later. If the read missed it, the words are still there.
      const alone = (kindOfDoc === "letter" || kindOfDoc === "report") && x.status === "done" && ON_A_SCHEDULE.has(key) && rawTests.every((t) => t.page !== x.page || t.test === x.test);
      const missed =
        alone && !s(x.repeat, 120)
          ? (page.match(
              /\b(?:repeat(?:ed)?|next|surveillance|follow[- ]?up|return|again)\b[^.\n]{0,40}?\bin (?:\d+|one|two|three|four|five|six|seven)(?:\s*(?:-|to)\s*\d+)? (?:years?|yrs?)\b/i,
            )?.[0] ?? null)
          : !s(x.repeat, 120) && x.status === "done" && ON_A_SCHEDULE.has(key)
            ? (ownWords(key, `${sentence} ${nextLines(page, at.quote ?? written, key)}`).match(IN_YEARS)?.[0] ?? laterYear(ownWords(key, sentence), when))
            : null;
      const sisters = rules()
        .rules.filter((r) => !r.needsAll && r.counts.some((c) => c.test === key))
        .flatMap((r) => r.counts.filter((c) => c.test !== key && !c.unnamed).map((c) => c.test));
      // "The exam was not completed. Repeat colonoscopy with a two-day prep": the request stands a line below the finding.
      const redo =
        x.incomplete === true && (kindOfDoc === "letter" || kindOfDoc === "report") && !s(x.repeat, 120)
          ? (page
              .split(/\n|(?<=\.)\s/)
              .find(
                (l) =>
                  /\b(?:repeat|reschedule)\b/i.test(l) &&
                  !/\b(?:no|not|without|if|unless|instead|cannot|can't|unable|declin\w*|refus\w*)\b/i.test(l) &&
                  namesTest(key, l) &&
                  !sisters.some((t) => namesTest(t, l)),
              )
              ?.trim() ?? null)
          : null;
      const repeatText = s(x.repeat, 120) ?? missed ?? redo;
      // "Repeat colonoscopy or CT colonography", "repeat co-test": the page leaves a choice, so it does not ask for this test alone.
      const asking = repeatText ? [repeatText, ...linesWith(page, repeatText)] : [];
      const elsewhere = repeatText && (kindOfDoc === "letter" || kindOfDoc === "report") ? page.split(/\n|(?<=\.)\s/) : [];
      const repeatChoice = asking.some((l) => /\bco-?test|\b(?:declin\w*|refus\w*)\b/i.test(l)) || [...asking, ...elsewhere].some((l) => letsAnother(l, key, sisters));
      // "Return in 3 months" in a visit note is the next visit. "Follow up in 3 years" in a GI letter is the repeat.
      const inLetter = kindOfDoc === "report" || kindOfDoc === "letter";
      const years = /\b(?:years?|yrs?|y)\b/i.test(repeatText ?? "");
      // A bare "3 months" was read off another line: the line it came from says if it is the next visit.
      const bareFrom = /^\W*(?:in )?\d+ ?(?:days?|weeks?|months?)\W*$/i.test(repeatText ?? "") && !sentence.toLowerCase().includes(repeatText!.toLowerCase()) ? linesWith(page, repeatText!) : [];
      const fromVisit = !ON_A_SCHEDULE.has(key) && bareFrom.length > 0 && bareFrom.every((l) => NEXT_VISIT.test(l) && !NAMES_A_TEST.test(l));
      const isVisit =
        fromVisit ||
        Boolean(
          repeatText &&
          NEXT_VISIT.test(repeatText) &&
          !NAMES_A_TEST.test(repeatText) &&
          !(ON_A_SCHEDULE.has(key) && (inLetter || (years && sentence.toLowerCase().includes(repeatText.toLowerCase().replace(/[.\s]+$/, ""))))),
        );
      const length = isVisit ? null : parseLength(repeatText);
      const onResult = kindOfDoc === "report" || kindOfDoc === "lab_result";
      const reporter = x.reporter === "patient" || (!onResult && PATIENT_SAYS.test(sentence)) ? "patient" : "record";
      const noReport = !onResult && status === "done" && NO_REPORT.test(sentence);
      const listed = kindOfDoc === "visit_note" || kindOfDoc === "history" || kindOfDoc === "phone_note" || kindOfDoc === "other";
      // In a note the test's name has to stand on the line or just above it: "Breast ultrasound normal" is no mammogram.
      const weak = !at.found || !namesTest(key, listed ? above(page, at.quote) : page);
      // "Next one due April 2025" is a date; "repeat in 3 years" is a length; "repeat colonoscopy soon" is neither.
      const asks = isVisit ? null : repeatText;
      const repeatOn = asks && !length ? parseWhen(asks, null) : null;
      const repeatUnclear = Boolean(asks && !length && !repeatOn && !USUAL.test(asks));
      let read = readResult(key, result, at.quote ?? (weak ? "" : written), sentence);
      const report = isReport ? readReport(key, page) : null;
      if (report && read.reading !== "abnormal") read = report;
      if (status === "done" && read.reading !== "abnormal" && read.reading !== "unclear" && rules().rules.some((r) => r.followUp && r.counts.some((c) => c.test === key))) {
        // A report or letter always has a result. When the read brings none, a person opens the page: the finding may be on the next line.
        if (read.reading === "none" && (isReport || alone)) read = { reading: "unclear", note: "the page has a report, and no result was read from it" };
        else if (isReport && when && otherExamDate(page, when.from)) read = { reading: "unclear", note: `the page also gives an exam date of ${otherExamDate(page, when.from)}` };
        else if (read.reading === "none" && loose(key, nextLines(page, at.quote ?? written, key))) read = { reading: "unclear", note: "the words after it say more than a date" };
        else if (findingNear(key, (isReport || alone) && kindOfDoc !== "lab_result" ? bodyOf(page) : nextLines(page, at.quote ?? written, key), isReport || alone))
          read = { reading: "unclear", note: "the lines around it name a finding" };
      }
      const inInjected = injected.get(at.page)?.some((para) => para.includes(norm(at.quote ?? written)) || para.includes(norm(written)));
      if (inInjected && !(status === "done" && read.reading === "abnormal")) continue;
      const dedupe = `t|${at.page}|${key}|${status}|${when?.from ?? ""}|${forOther ?? ""}|${read.reading}|${repeatText ?? ""}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      out.push({
        id: "",
        kind: "test",
        key,
        written,
        ...at,
        forOther,
        status,
        dateText,
        when,
        noted,
        result,
        reporter,
        isReport,
        incomplete:
          x.incomplete === true ||
          /\b(?:poor prep|inadequate (?:prep|bowel|sample|specimen)|unsatisfactory|not completed|could not be completed|incomplete (?:exam|colonoscopy|study)|(?:poor|suboptimal|inadequate|limited) (?:prep\w*|visuali[sz]ation|study|views)|prep\w* (?:was |is )?(?:poor|suboptimal|inadequate)|cecum (?:was )?not reached|(?:only )?to the splenic flexure|ungradable|not gradable|aborted)\b/i.test(
            words,
          ) ||
          (status === "done" &&
            /\b(?:tnp|qns|hemoly[sz]ed|recollect|not received|quantity not sufficient|test not (?:performed|run|done)|cancel(?:l)?ed(?: by)?|container empty|specimen rejected)\b/i.test(
              `${result ?? ""} ${own}`,
            )),
        repeatText,
        repeat: length ? `${length.n}${length.unit}` : null,
        repeatOn,
        repeatUnclear,
        ...(repeatChoice ? { repeatChoice } : {}),
        reading: read.reading,
        readingNote: read.note,
        noReport,
        weak,
        repeatQuote: (length || repeatOn) && repeatText && !findQuote(at.quote ?? written, repeatText) && findQuote(text.get(at.page) ?? "", repeatText) ? repeatText : null,
      });
    }
    for (const x of arr(raw.history)) {
      const key = String(x.item ?? "");
      const written = s(x.written, 200);
      if (!historyKeys.has(key) || !written) continue;
      const b = base(x, written, true);
      if (!b) continue;
      const { kindOfDoc: _k, ...at } = b;
      void _k;
      const careful = key === "diabetes" || rules().rules.some((r) => r.clinicianDecides?.[key]);
      if (!careful && injected.get(at.page)?.some((para) => para.includes(norm(at.quote ?? written)) || para.includes(norm(written)))) continue;
      if (key === "hepatitis_c" && isHcvTest(`${written} ${at.quote ?? ""}`)) continue;
      const sentence = sentenceOf(at.page, at.quote) || written;
      // "Never screened" or "Lung-RADS 4A" filed as a cancer names no cancer. The first says nothing, and the second is a
      // test result, which the rule reads as a test.
      if (/_cancer$/.test(key)) {
        const told = `${written} ${at.quote ?? ""}`;
        const names = /\b(?:cancer(?! screen)|carcinoma|adenocarcinoma|malignan\w*|tumou?r|neoplasm|dcis|ca|crc)\b/i.test(told);
        if (!names && (x.state === "ruled_out" || /\b(?:lung|bi)-?\s?rads\b|\bcancer screen/i.test(told))) continue;
      }
      // "No history of stroke or diabetes" rules it out. "No complications from diabetes" and "not well-controlled
      // diabetes" do not: only small words and other conditions may stand between the "no" and the condition.
      const part = sentence.split(/;\s|\.\s/).find((p) => findQuote(p, at.quote ?? written) || p.includes(written)) ?? sentence;
      // "She has no history of cervical dysplasia": the entry is the whole sentence, so look for the "no" in front of the
      // condition. Only when the read says it is ruled out, and the line names the condition once with nothing taken back.
      const names = SAID_AS[key] ? [...part.matchAll(new RegExp(SAID_AS[key].source, "gi"))].map((m) => m[0]) : [];
      const wholeLine =
        x.state === "ruled_out" &&
        names.length === 1 &&
        !/\b(?:but|except|until|however|although|since|then|now|other than|besides|prior to)\b/i.test(part) &&
        new RegExp(
          `\\b(?:no|denies|denied|negative for|without|never had|does not have|doesn't have|never (?:been )?diagnosed with)\\s+(?:(?:a|any|known|personal|prior|past|previous|history|hx|h\\/o|evidence|diagnosis|of)\\s+)*${names[0].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`,
          "i",
        ).test(part);
      const denied = deniedIn(part, written) || deniedIn(written, written) || wholeLine;
      const named0 = NAMED[key] ? part.search(NAMED[key]) : part.indexOf(written);
      const acrossComma = !denied && named0 > 0 && /\b(?:no|denies|denied|negative for|without|never had|ruled out|not)\b/i.test(part.slice(0, named0));
      const between = part.slice(0, Math.max(named0, 0)).replace(/^.*\b(?:no|denies|denied|negative for|without|never)\b/i, "");
      const listed =
        x.state === "ruled_out" &&
        /(?:,|\bor|\band|\bof|\/)\s*$/i.test(between) &&
        /^[a-z/]*\w*\s*(?:$|[,.;)]|or\b|and\b|type|mellitus)/i.test(part.slice(Math.max(named0, 0))) &&
        /\b(?:no|denies|denied|negative for|without|never)\b/i.test(part) &&
        !/\b(?:from|for|with|meds?|medication|symptoms?|complications?|controlled)\b[^,]*$/i.test(part.slice(0, Math.max(named0, 0)).replace(/negative for/i, ""));
      const said0 = `${written} ${at.quote ?? ""}`;
      // The label alone never rules a condition out: "Diabetes: no new concerns" can come back labelled that way.
      const labelOnly =
        x.state === "ruled_out" &&
        !denied &&
        !listed &&
        !/\b(?:ruled out|excluded|absent|(?:does not|doesn't|did not) have)\b/i.test(part) &&
        !(key !== "diabetes" && /\b(?:neg(?:ative)?|non-?reactive|not detected|normal)\b/i.test(said0));
      // "No diabetic nephropathy" rules out the kidney trouble. People say it about patients who have diabetes.
      const onlyTrouble = key === "diabetes" && /\bdiabetic (?!patient|diet|or\b|and\b)[a-z]{3,}/i.test(part) && !/\bdiabetes\b|\bt?[12]?dm\b|\bnot (?:a )?diabetic\b/i.test(part);
      const line = `${sentence} ${linesWith(text.get(at.page) ?? "", at.quote ?? written).join(" ")}`;
      const takenBack =
        key === "diabetes"
          ? HAD_DIABETES.test(sentence) || noIsElsewhere(key, sentence, x.state === "ruled_out")
          : /_cancer$|_high_grade$|^inflammatory_bowel/.test(key) && (!plainDenial(sentence, line) || noIsElsewhere(key, sentence, x.state === "ruled_out"));
      const state = !onlyTrouble && !takenBack && (denied || listed || (x.state === "ruled_out" && !labelOnly && !acrossComma)) ? "ruled_out" : "has";
      const inANo = onlyTrouble && (denied || listed || x.state === "ruled_out");
      // "No family history of breast cancer, she was treated in 2009": the second half is about the patient.
      const ownToo =
        /_cancer$|_high_grade$/.test(key) &&
        /,[^.;]*\b(?:she|he|pt|patient|her own|his own)\b[^.;]*\b(?:treated|diagnosed|cancer|surgery|lumpectom\w*|mastectom\w*|chemo\w*|radiation|leep|cone)\b/i.test(sentence);
      const given = s(x.for_other, 80);
      const toldOther = given && !/^(?:the )?patient$|^self$/i.test(given);
      const owner = toldOther ? null : whose(key, sentence, written);
      const kin = owner === "family" ? (sentence.match(KIN)?.[0].toLowerCase() ?? "family") : null;
      const forOther = ownToo || owner === "patient" ? null : (relative(at.page, at.quote, given) ?? kin);
      // "Screen for diabetes", "hepatitis C exposure" and "osteoporosis screening: overdue" are not a diagnosis.
      const said = `${written} ${at.quote ?? ""}`;
      if (
        state === "has" &&
        /\b(?:screen(?:ing)? for|evaluat\w* for|risk (?:of|for|factors?)|(?:high|low|at)[- ]risk|prevent(?:ion)?(?: of)?|ppx|prophyla\w*|rule out|r\/o|concern for|to check for|expos(?:ure|ed))\b/i.test(
          said,
        )
      )
        continue;
      if (state === "has" && /^(?:hepatitis_c|osteoporosis|diabetes)$/.test(key) && /\bscreen(?:ing|ed)?\b/i.test(said)) continue;
      if (key === "diabetes" && /\binsipidus\b/i.test(said)) continue;
      const shaky =
        (key === "diabetes" && /\b(?:resolved|remission|revers(?:ed|al)|no longer|history of|h\/o)\b/i.test(sentence)) ||
        (NAMED[key] !== undefined && /\b(?:possible|possibly|suspect(?:ed)?|probable|probably|likely|questionable|vs\.?|borderline|unconfirmed|never followed|lost to follow)\b|\?/i.test(said)) ||
        (!careful && (PATIENT_SAYS.test(sentence) || /\b(?:told|no op note)\b/i.test(sentence)));
      // "Hepatitis C positive 2018" is a screening result until someone treats it or names the infection.
      const onlyResult = key === "hepatitis_c" && /\b(?:positive|reactive|negative)\b|\+/i.test(said) && !HCV_DISEASE.test(said);
      // A value "in the diabetes range" is a result. Anything else filed under a condition it does not name goes to a person.
      const named = !NAMED[key] || NAMED[key].test(said.replace(IN_RANGE, ""));
      if (state === "has" && !named && (said !== said.replace(IN_RANGE, "") || /\bosteopenia\b/i.test(said) || testWords().some((w) => w.re.test(said)))) continue;
      // Prediabetes is not diabetes, whatever the label.
      const fixed =
        key === "diabetes" && /\b(?:pre-?diabet|gestational|borderline)/i.test(written)
          ? /gestational/i.test(written)
            ? "gestational_diabetes"
            : "prediabetes"
          : surgery(key, `${at.found ? "" : written} ${at.quote ?? ""} . ${sentence}`);
      if (!fixed) continue;
      // "No Pap needed, s/p total hysterectomy 2012, discussed calcium": the part with the surgery says it was done.
      const clause = sentence.split(/,\s|;\s/).find((p) => /colectomy|mastectom|hysterectom|\b(?:tah|tlh|tvh|lavh|ralh|ratlh)\b/i.test(p)) ?? "";
      const years = [...clause.matchAll(/\b(?:19|20)\d{2}\b/g)].map((y) => y[0]);
      const opDone =
        /colectomy|mastectomy|hysterectomy/.test(fixed) &&
        !PLANNED.test(clause) &&
        !/\b(?:no|not|denies|never|without)\b/i.test(clause) &&
        (/\bs\/p\b|\bstatus post\b|\bunderwent\b/i.test(clause) || years.some((y) => y <= (at.pageDate ?? chart.reviewDate).slice(0, 4)));
      const operation = /colectomy|mastectomy|hysterectomy/.test(fixed);
      // Cut short, cancelled or still to come: the organ is there. And after a high-grade lesion or cancer, follow-up goes on.
      const stillThere =
        operation &&
        (NOT_REMOVED.test(sentence) ||
          (fixed === "total_colectomy" && RECTUM_KEPT.test(sentence)) ||
          (fixed === "hysterectomy_cervix_removed" &&
            (FOR_CANCER.test(sentence) ||
              otherReason(clause) ||
              pages.some((p) => p.status === "ok" && CERVIX_TROUBLE.test(HER_OWN(p.text))) ||
              pages.some((p) => p.status === "ok" && (p.n === at.page || (p.header?.date && at.pageDate && p.header.date > at.pageDate)) && CERVIX_SEEN.test(p.text)))));
      const unsure =
        state === "has" && (stillThere || inANo || shaky || onlyResult || !named || !at.found || labelOnly || (acrossComma && !opDone) || (operation && !opDone && PLANNED.test(sentence || written)));
      const dedupe = `h|${at.page}|${fixed}|${state}|${forOther ?? ""}|${unsure}`;
      if (seen.has(dedupe)) continue;
      seen.add(dedupe);
      out.push({ id: "", kind: "history", key: fixed, written, ...at, forOther, state, unsure, afterNo: unsure && named && at.found && (acrossComma || shaky || labelOnly) });
    }
    for (const x of arr(raw.smoking)) {
      const b = base(x, null);
      if (!b) continue;
      const { kindOfDoc: _k, ...at } = b;
      void _k;
      // "Lives with husband, has smoked a pack a day": the husband is only company.
      const company = new RegExp(`\\b(?:with|by|from)\\s+(?:(?:her|his|the|a)\\s+)?(?:${RELATIVE}),\\s+(?:has|had|have)\\b`, "i").test(sentenceOf(at.page, at.quote));
      if (!at.found || (!company && relative(at.page, at.quote, null))) continue;
      const ppd = number(x.packs_per_day);
      const years = number(x.years);
      const quitText = s(x.quit, 80);
      const onIt = quitText && (findQuote(text.get(at.page) ?? "", quitText) || (text.get(at.page) ?? "").includes(quitText));
      // Worked out from packs and years only when neither is a range or has changed: "35 years, now half a pack" is not 17.5.
      const smoke = sentenceOf(at.page, at.quote) || at.quote || "";
      const changed =
        /\b(?:now|down to|cut (?:down|back)|used to|up to|about|around|or so|over|more than|at least|approx\w*|on and off|off and on|restart\w*|relaps\w*|resumed|again)\b|\d\s*(?:-|to)\s*\d|~|>|\+/i.test(
          smoke,
        );
      const given = number(x.pack_years);
      const packYears = given ?? (ppd && years ? Math.round(ppd * years * 10) / 10 : null);
      out.push({
        id: "",
        kind: "smoking",
        key: "smoking",
        written: at.quote ?? "Smoking",
        ...at,
        forOther: null,
        smoking: {
          ...(packYears != null && changed ? { atLeast: true } : {}),
          ...(/\b(?:restart\w*|relaps\w*|resumed|quit again|went back|back to smoking|started (?:back|again|up)|picked (?:it )?(?:back )?up|for good)\b/i.test(smoke) ? { restarted: true } : {}),
          status: smokes(oneOf(x.status, ["current", "former", "never"] as const) ?? (quitText ? "former" : null), smoke),
          packYears,
          quit: onIt ? parseWhen(quitText, at.pageDate, dob) : null,
          quitText: onIt ? quitText : null,
        },
      });
    }
    for (const x of arr(raw.bmi)) {
      const value = number(x.value);
      const b =
        value &&
        value >= 10 &&
        value <= 90 &&
        !new RegExp(`\\b(?:goal|target|ideal|desired|was|previous|prior)\\b[^.;\\n]{0,15}${value}`, "i").test(
          `${s(x.quote, 300) ?? ""} . ${text.get(typeof x.page === "number" ? x.page : Number(x.page)) ?? ""}`,
        )
          ? base(x, null)
          : null;
      if (!b || !value || !(text.get(b.page) ?? "").includes(String(value))) continue;
      const { kindOfDoc: _k, ...at } = b;
      void _k;
      out.push({ id: "", kind: "bmi", key: "bmi", written: at.quote ?? `BMI ${value}`, ...at, forOther: null, bmi: value });
    }
  }
  out.sort((a, b) => a.page - b.page);
  out.forEach((m, i) => (m.id = `P${i + 1}`));
  return { pages, sources, mentions: out, injectionPages, dob };
}
