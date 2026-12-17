/**
 * What a result says, in plain code. No model here.
 *
 *   normal     every word that belongs to this test is a word this file knows, and they say it was fine
 *   abnormal   it needs a next step, or a clinician has to set the next date
 *   unclear    there is a word this file does not know, or the words ask for something more
 *   none       a clean line with no result ("Mammogram: done 05/14/2026")
 *
 * It does not look for bad words and call the rest normal: "cecal ulcer, internal hemorrhoids" has no bad word on
 * any list. It takes out what it knows, and if anything is left a person reads the line. So a finding nobody
 * thought of costs a look, not a missed result. When a common normal wording goes to a person too often, add it
 * to KNOWN. Never add a word that can name a finding there: nodule, lesion, mass, cancer.
 *
 * A "no ..." makes a result normal only when it denies what the test looks for (LOOKS_FOR). A BI-RADS or Lung-RADS
 * 1 or 2 may stand next to the small things in GRADED, and nothing else. Blood sugar and kidney tests are read by
 * their number. tests/mixed.ts checks all of this with thousands of lines.
 */
import { testWords } from "./rules";

export type Reading = "normal" | "abnormal" | "unclear" | "none";
export type Read = { reading: Reading; note?: string };

/** Tests where a date on its own says nothing: the result decides what happens next. */
export const NEEDS_RESULT = new Set(["fit", "gfobt", "sdna_fit", "colon_test_unspecified", "hpv", "hcv_antibody", "hcv_rna", "aorta_ultrasound", "a1c", "fasting_glucose", "ogtt", "egfr", "uacr"]);

// ---------- Which words belong to this test ----------

/** Things that share a line with a screening test and are not about it. */
const OTHER_TOPIC =
  /\b(?:cbc|cmp|bmp|lfts?|liver|lipids?|cholesterol|tsh|hiv|hep(?:atitis)? [ab]\b|syphilis|rpr|chlamydia|gonorrh?ea|gc\/?ct|trich\w*|bv|yeast|h\.? ?pylori|urinalysis|ua|psa|ekg|ecg|echo\w*|stress test|chest x-?ray|cxr|egd|endoscopy|abdomen|abdominal exam|pelvic exam|breast exam|external genitalia|heart|lungs? clear|flu|influenza|covid\S*|pneumo\w*|shingles|tetanus|tdap|vaccin\w*|immuni[sz]ation\w*|shots?|statin|chaperone|quitting|smoking|tobacco|weight|bp|blood pressure|dental|skin(?! (?:thick|retract|dimpl|change))|family history|fhx?|family hx)\b/i;
const RELATIVE = /\b(?:brother|sister|mother|father|mom|dad|wife|husband|son|daughter|aunt|uncle|cousin|grandmother|grandfather)(?:'s|’s)?\b/i;
const others = new Map<string, RegExp>();
function otherTests(key: string): RegExp {
  let re = others.get(key);
  if (!re) {
    const mine = testWords().filter((w) => w.test === key);
    const src = testWords()
      .filter(
        (w) =>
          w.test !== key &&
          !mine.some((m) => m.re.source === w.re.source) &&
          !/^(?:eye_exam_other|colon_test_unspecified|colposcopy|breast_biopsy|lung_biopsy)$/.test(w.test) &&
          !(key === "aorta_ultrasound" && w.test === "dilated_eye_exam"),
      )
      .map((w) => w.re.source);
    others.set(key, (re = new RegExp(src.join("|"), "i")));
  }
  return re;
}
const named = (key: string, text: string) => testWords().some((w) => w.test === key && w.re.test(text));

/**
 * The parts of a line that are about this test: "FIT 10/2026, Pap 05/2025 normal" gives FIT only its date. A part
 * that names another test or topic, and the parts after it, belong to that one until this test is named again.
 */
export function ownWords(key: string, line: string, lists = true): string {
  // "He refused a colonoscopy and returned a FIT card" is two things. A refusal of "colonoscopy and FIT" is one.
  const parts = (lists ? line.replace(/\s+(?=(?:and|but|then)\s)/g, "\n") : line).split(
    /(?<=[,;])\s+|(?<=[a-z0-9)%][.:])\s+(?=[A-Z])|\s+(?=\band (?:a |an |her |his )?(?:[Pp]ap|HPV|[Mm]ammo|[Cc]olonoscopy|FIT|DE?XA|[Aa]1c)\b)|\n/,
  );
  let mine = true;
  const out: string[] = [];
  for (const part of parts) {
    const isMine = named(key, part);
    const isOther = OTHER_TOPIC.test(part) || RELATIVE.test(part) || otherTests(key).test(part);
    if (isMine && !(isOther && !named(key, part.replace(otherTests(key), " ")))) mine = true;
    else if (isOther) mine = false;
    if (mine) out.push(part);
  }
  return out.join(" ");
}

// ---------- Shorthand, and sentences every report carries ----------

/** "May obscure small masses", "should not delay biopsy of a lump", "call us for bleeding": printed for everybody. */
const FOR_EVERYBODY =
  /\b(?:which |that )?(?:may|can|could|might) (?:obscure|hide|mask)\b(?:(?!\b(?:left|right|known|this|these|his|her)\b|\d)[^.,;]){0,80}(?=[.,;]|$)|\bshould not (?:delay|preclude|defer|prevent)\b(?:(?!\b(?:left|right|known|this|these|the|his|her)\b|\d)[^.,;]){0,80}(?=[.,;]|$)|\b\d+(?:\s*(?:-|to)\s*\d+)?\s*(?:%|percent) of (?:breast )?cancers?\b[^.,;]{0,60}|\bno biops(?:y|ies)(?: (?:was|were))?(?: (?:taken|performed|obtained|done|needed))?\b|(?<=^|[.\n]\s*)(?:the )?risks?\b(?:(?!\bmass|\blesion|\bcancer|\d)[^.]){0,120}\b(?:explained|discussed|reviewed)\b|\b(?:call|contact) (?:us|the office|our office|your doctor)\b[^.]{0,30}\b(?:for|if|with)\b(?:(?!\bmass|\blesion|\bcancer|\bpolyp|\bbiops|\bresult|\d)[^.]){0,100}(?=\.|$)/gi;
/** "nl", "o/w", "rpt", "BR1": the same words, written short. A yearly follow-up is the usual plan only for tests done yearly. */
function spell(key: string, text: string): string {
  let t = text
    .replace(FOR_EVERYBODY, " ")
    .replace(/\bn(?:m)?l\b/gi, "normal")
    .replace(/\bo\/w\b/gi, "otherwise")
    .replace(/\brpt\b(?!\s*:)/gi, "repeat")
    .replace(/\bc-?scope\b/gi, "colonoscopy");
  if (key === "mammogram") t = t.replace(/\bmmg\b/gi, "mammogram").replace(/\bbr[- ]?([0-6][abc]?)\b/gi, "BI-RADS $1");
  if (/^(?:mammogram|ldct|dilated_eye_exam)$/.test(key)) t = t.replace(/\b(?:annual|yearly|routine) (?:f\/u|follow[- ]?up)(?![\w/])/gi, "routine screening");
  if (key === "hcv_antibody") t = t.replace(/\bnr\b/gi, "nonreactive");
  return t;
}

// ---------- Taking out what is known ----------

const MONTH = "(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?";
const DATES = new RegExp(
  `\\b\\d{4}-\\d{2}(?:-\\d{2})?\\b|\\b\\d{1,2}[/-]\\d{1,2}[/-]\\d{2,4}\\b|\\b\\d{1,2}/\\d{2,4}\\b|\\b${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}\\b|\\b${MONTH}\\s+(?:of\\s+)?\\d{4}\\b|\\b(?:19|20)\\d{2}\\b|(?<=\\s)'\\d{2}\\b|\\b(?:at )?aged? \\d{2}\\b|\\bat \\d{2}\\b`,
  "gi",
);
const LENGTHS = /\b(?:\d+(?:\.\d+)?|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve)(?:\s*(?:-|to)\s*\d+)?[\s-]*(?:days?|weeks?|wks?|months?|mos?|years?|yrs?|y)\b/gi;
/**
 * "at Mercy Hospital", "with Dr. Lee", "Mr. Pruitt": a name, not a finding. A capital letter alone proves nothing
 * ("with Ulcer at Ileocecal Valve"), so there has to be a title or the word for a place.
 */
const PLACE =
  "Hospital|Clinic|Center|Centre|Medical|Health|Healthcare|Imaging|Radiology|Associates|Laborator(?:y|ies)|Labs?|LabCorp|Labcorp|Quest|Diagnostics|Endoscopy|Gastroenterology|Ophthalmology|Optometry|Eye|Vision|Women's|GI|OB|OBGYN|Group|Institute|University|VA|Partners|Physicians|Practice|MD|DO|NP|PA|PA-C|OD";
const NAMES = new RegExp(
  `\\b(?:at|by|with|w\\/|from|through|in|per)\\s+(?:the\\s+)?(?:[A-Z][\\w'&-]*\\.?\\s+|of\\s+|and\\s+){0,4}(?:${PLACE})\\b(?:[,\\s]+(?:${PLACE})\\b)*|\\b(?:at|by|with|w\\/|from|per)\\s+Dr\\.?\\s+[A-Z][\\w'-]+(?:\\s+[A-Z][\\w'-]+)?|\\b(?:Dr|Mr|Mrs|Ms)\\.?\\s+[A-Z][\\w'-]+`,
  "g",
);
/** The range a lab prints beside the result: "Reference: Negative", "(ref <5.7)". It says nothing about this patient. */
const PRINTED_RANGE =
  /\b(?:reference|ref)\b\.?(?:\s+(?:range|interval|values?|limits?))?\s*[:=]?(?:(?!\bresults?\b)[^\n;)])*|(?<!within )(?<!outside )\bnormal\s+(?:range|values?|limits?)\s*[:=]?(?:(?!\bresults?\b)[^\n;)])*|\b(?:negative|normal|nonreactive)\s*[:=]\s*(?:<|>|less|under|below|above|over)[^\n;),]*/gi;

/** What a "no ..." can deny. "No change in NPDR" and "no follow-up done" deny nothing, so they are not here. */
const FINDING =
  "polyps?|adenomas?|lesions?|mass(?:es)?|cancers?|carcinoma|malignan\\w*|neoplas\\w*|tumou?rs?|dysplasia|colitis|bleeding|blood|abnormal\\w*|findings?|calcifications?|microcalcifications?|distortion|asymmetr\\w*|cysts?|adenopathy|lymphadenopathy|nodules?|opacit\\w*|infiltrates?|effusions?|aneurysms?|aaa|dilat\\w*|ectasia|dissection|retinopathy|dr|npdr|pdr|bdr|edema|oedema|dme|hemorrhages?|exudates?|neovasculari[sz]ation|osteoporosis|fractures?|intraepithelial|hpv|atypia|antibod\\w*|virus|rna|disease|diabet\\w*|prediabetes|suspicio\\w*|changes?|high[- ]?grade|low[- ]?grade|cells?|sores?|ulcers?|evidence|signs?|stool";
const LINK =
  "(?:mucosal|obvious|gross|of|for|the|any|or|a|an|in|to|is|are|new|high|low|significant|suspicious|concerning|worrisome|focal|acute|abnormal|abdominal|aortic|diabetic|macular|mammographic|radiographic|cytologic|squamous|clinically|occult|visible|definite|discrete|dominant|large|additional|either|eye|eyes|breast|breasts|colon|lung|pulmonary|bone|proliferative|microscopic|architectural|axillary|noted|seen|detected|identified|found|present)";
/** "No polyps, masses or ulcers" denies all three. "No polyps, ulcer" denies one: a comma carries the "no" only when an "or" closes the list. */
const THING = `(?:(?:${LINK}|${FINDING})\\s+)*(?:${FINDING})\\b`;
const DENIED = new RegExp(
  `\\b(?:no|without|negative for|free of|absence of)\\s+(?:${THING}(?:\\s*,\\s*${THING})*\\s*,?\\s*\\b(?:or|nor)\\s+${THING}|${THING})(?:\\s+(?:in|of) (?:either|both|the) (?:eyes?|breasts?|lungs?|colon)|\\s+(?:seen|noted|detected|identified|found|present))?|\\bnone (?:detected|seen|found)\\b|\\b(?:not|non)[- ]?\\s?(?:detected|reactive)\\b|\\bnonreactive\\b`,
  "gi",
);
const NOT_DENIED = /\bno\s+(?:significant |interval |further |longer )*(?:change|progression|improvement)\b(?=\s+(?:in|of)\b)/gi;

/** What each test looks for. "No effusion" on a chest CT says nothing about a nodule, so only these denials make a result normal. */
const ANY = "abnormal\\w*|findings?|malignan\\w*|neoplas\\w*|suspicio\\w*|cancers?|carcinoma";
const LOOKS_FOR: Record<string, string> = {
  colonoscopy: `${ANY}|polyps?|adenomas?|lesions?|mass(?:es)?`,
  ct_colonography: `${ANY}|polyps?|lesions?|mass(?:es)?`,
  flex_sigmoidoscopy: `${ANY}|polyps?|adenomas?|lesions?|mass(?:es)?`,
  fit: `${ANY}|blood`,
  gfobt: `${ANY}|blood`,
  mammogram: `${ANY}|mass(?:es)?`,
  pap: `${ANY}|intraepithelial|dysplasia|atypia`,
  hpv: `${ANY}|hpv|virus`,
  ldct: `${ANY}|nodules?`,
  aorta_ultrasound: `${ANY}|aneurysms?|aaa|dilat\\w*|ectasia`,
  dxa: `${ANY}|osteoporosis`,
  hcv_antibody: `${ANY}|antibod\\w*|virus`,
  hcv_rna: `${ANY}|virus|rna`,
  dilated_eye_exam: `${ANY}|retinopathy|dr|npdr|bdr|diabetic changes?`,
};
/** "No new nodules", "no large polyps", "no proliferative retinopathy": a narrow "no" leaves room for an old, small or early one. */
const NARROW = /\b(?:new|large|larger|big|dominant|proliferative|high[- ]?risk|vision[- ]threatening|advanced|severe)\b/i;
const NARROW_EYE = /\bsignificant\b/i;
function denies(key: string, text: string): boolean {
  const what = new RegExp(`\\b(?:${LOOKS_FOR[key] ?? ANY})\\b`, "i");
  return [...text.matchAll(DENIED)].some((m) => /^(?:none|not|non)/i.test(m[0]) || (what.test(m[0]) && !NARROW.test(m[0]) && !(key === "dilated_eye_exam" && NARROW_EYE.test(m[0]))));
}

const NORMAL = /\bneg(?:ative)?\b|\bclean\b(?! catch)|\(\s*-\s*\)|\bnormal\b|\bwnl\b|\bwithin normal limits\b|\bunremarkable\b|\bbenign\b|\bundetectable\b|\bnilm\b|\bclear\b|\bok(?:ay)?\b|\bfine\b/i;

/** Small words, and words about the visit, the report and the schedule. None of them can hide a finding. */
const COMMON =
  "a an the and or of on in at to for from with w by as per via is was were be been has had have her his their she he they i we you your my it its this that which these both all only also then patient pt mr mrs ms dr done complete completed performed had underwent last most recent latest previous prior first screening screen screened screens routine annual yearly biennial standard regular health maintenance hm result results resulted report reported reports note noted letter showed shows show shown read reads reading as reviewed review received copy date dated about approximately around approx ago year years month months next due again repeat recheck recall interval every until up current utd satisfied met good through today now visit exam examination test tests testing study scan check checked outside records record summary clinic hospital center centre office lab laboratory imaging radiology health medical group department va hospital old home mailed told said impression interpretation conclusion assessment final diagnosis specimen adequate satisfactory evaluation overall total number value ref range reference flag unit units stable compared throughout score comparison continue recommend recommended recommendation average risk schedule guideline guidelines if symptoms otherwise entirely completely very all else findings finding quality x yes single dose thank sending instead collected drawn obtained taken labs file three two one four five six seven eight nine ten see";
const NORMAL_WORDS = "normal negative neg wnl within limits unremarkable benign undetectable nilm clear clean ok okay fine typical expected";
const KNOWN: Record<string, string> = {
  colonoscopy:
    "colonoscopy colonoscopies colo scope colon colorectal cancer crc entire whole except clean rectum rectal sigmoid cecum cecal ascending descending transverse ileum terminal ileal intubated intubation reached bowel prep preparation excellent adequate polyp polyps polypectomy hyperplastic tubular adenoma adenomas adenomatous small tiny diminutive removed resected snare cold pathology showed hemorrhoid hemorrhoids internal external diverticulosis diverticula diverticular mild few scattered left right sided mucosa mm biopsies random size boston bbps withdrawal time minutes min grade i ii healthy",
  fit: "fit ifobt fecal faecal immunochemical stool occult blood card kit hemoglobin colon colorectal cancer",
  gfobt: "gfobt fobt guaiac hemoccult fecal faecal stool occult blood cards card colon colorectal cancer high sensitivity",
  sdna_fit: "cologuard stool dna sdna mt-sdna fit fit-dna multitarget colon colorectal cancer",
  colon_test_unspecified: "colon colorectal cancer crc stool cards card",
  ct_colonography: "ct virtual colonoscopy colonography colon colorectal cancer hemorrhoids diverticulosis mild",
  flex_sigmoidoscopy: "flexible flex sig sigmoidoscopy colon hemorrhoids diverticulosis mild internal",
  mammogram:
    "mammogram mammograms mammography mammo tomosynthesis digital 3d bilateral diagnostic breast breasts cancer tissue dense density scattered heterogeneously extremely fatty fibroglandular bi-rads birads category sign signs your",
  breast_ultrasound: "breast ultrasound us sonogram bilateral right left targeted simple cyst cysts bi-rads birads category",
  breast_mri: "breast mri bilateral contrast bi-rads birads category",
  pap: "hr pap nil papanicolaou smear cytology cervical cervix liquid based thinprep hpv co-test cotest cotesting reactive cellular changes squamous metaplasia metaplastic atrophic endocervical transformation zone component present cells",
  hpv: "hr hpv hrhpv high high-risk risk human papillomavirus dna mrna pap co-test cotest cotesting cervical cancer types type other 16 18 45",
  ldct: "ldct low-dose low ct chest lung cancer lung-rads lungrads category thorax emphysema mild calcified granuloma granulomas",
  chest_ct: "ct chest thorax contrast",
  aorta_ultrasound:
    "renal kidney cyst aorta aortic abdominal aaa ultrasound us duplex sonogram caliber calibre size diameter maximum max maximal measures measuring measured infrarenal suprarenal proximal mid distal cm mm x aneurysm",
  dxa: "dxa dexa bone density densitometry mineral bmd t-score t-scores score scores tscore lumbar spine hip femoral neck left right l1 l2 l3 l4 l1-l4 l1-4 forearm wrist osteopenia osteopenic mild t low mass lowest sd frax below treatment threshold takes taking calcium vitamin d",
  hcv_antibody: "nr hepatitis hep c hcv anti-hcv antibody antibodies ab virus viral s/co ratio blood tested serology",
  hcv_rna: "hepatitis hep c hcv rna pcr viral load virus quantitative qualitative reflex iu/ml copies/ml blood",
  dilated_eye_exam:
    "dilated dilation diabetic eye eyes retinal retina fundus fundoscopic ophthalmology ophthalmologist optometry optometrist ophtho optos photo photos photography retinopathy examined drops used od os ou either doctor pupils saw spring summer fall winter cataract cataracts mild early dry healthy",
};
const sets = new Map<string, Set<string>>();
function vocabulary(key: string): Set<string> {
  let v = sets.get(key);
  if (!v) sets.set(key, (v = new Set(`${COMMON} ${NORMAL_WORDS} ${KNOWN[key] ?? ""}`.split(" "))));
  return v;
}

/** What a graded report can mention and still be a 1 or a 2: the grade has already judged it. */
const GRADED =
  "nodule nodules solid ground-glass subsolid mm calcification calcifications microcalcifications lymph node nodes intramammary cyst cysts fibroadenoma fibroadenomas implants implant scar lumpectomy postsurgical coronary artery atherosclerosis emphysema granuloma granulomas scarring atelectasis small tiny few mild scattered changes unchanged simple appearance behavior asymmetry lung-rads lungrads bi-rads birads breast breasts lung left right both upper lower lobe i ii densities";

/** Why the test was done: "screening for colon cancer" is not a cancer. */
const PURPOSE = /\bscreen\w* for (?:\w+ )?cancer\b|\b(?:breast|lung|colon|colorectal|cervical|crc) cancer screen\w*|\brandom biops\w*/gi;
/** "Follow up in 3 years", "surveillance in 2024": a date for the next one. In months it can mean a finding, so it stays. */
const NEXT_ONE =
  /\b(?:follow[- ]?up|f\/u|fu|surveillance|return|rtc|see)\b(?:\s+(?:with|to|for|gi|colonoscopy|mammogram|surveillance|in|after|at|every)){0,4}\s+(?:(?:\d+|one|two|three|five|seven|ten)(?:\s*(?:-|to)\s*\d+)?\s*(?:years?|yrs?|y)|(?:19|20)\d{2})\b/gi;
/** "No further testing needed" asks for nothing. */
const NO_MORE = /\bno (?:further|additional|other|more) (?:testing|tests?|work-?up|imaging|follow[- ]?up|evaluation|action)(?: (?:is |was )?(?:needed|required|necessary|indicated|recommended))?/gi;
/** A next step in weeks or months: "return in 6 months", "left ultrasound in 3 months". A year, or "3 months ago", is not one. */
const SOON =
  /(?<!\d)(?<!\bevery )(?!(?:12|18|24|36|60)[\s-]*mo)(?:\d{1,2}|one|two|three|four|five|six|nine|few)(?:\s*(?:-|to)\s*\d+)?[\s-]*(?:weeks?|wks?|months?|mos?)\b(?!\s*(?:ago|earlier|prior|old|before|postpartum))/i;
/** An old benign biopsy is history, not a finding of this test. */
const OLD_BIOPSY = /\b(?:prior|previous|remote|history of|h\/o|s\/p)\s+benign\s+(?:\w+\s+)?biops\w*/gi;

/** The words left after everything known is taken out. Empty means plain code understood the whole line. */
export function leftover(key: string, text: string, also = ""): string[] {
  const t = spell(key, text)
    .replace(PRINTED_RANGE, " ")
    .replace(NO_MORE, " ")
    .replace(/\breturned (?:a|the|her|his|their)\b|\bcame back\b|\bw\/|\bx ?[23]\b|\breturn to (?:annual|routine|yearly|regular) (?:screening|mammogra\w*)/gi, " ")
    .replace(PURPOSE, " ")
    .replace(NEXT_ONE, " ")
    .replace(DATES, " ")
    .replace(NAMES, " ")
    .replace(LENGTHS, " ")
    .replace(NOT_DENIED, " unknown-change ")
    .replace(DENIED, " ")
    .replace(OLD_BIOPSY, " ")
    .toLowerCase()
    .replace(/[“”"()[\]{}<>*~=|]/g, " ")
    .replace(/(?:^|\s)[-–—]+(?=\s|$)/g, " ");
  const v = vocabulary(key);
  const extra = new Set(also.split(" "));
  const words = t
    .split(/[\s,;:!]+|\.(?:\s|$)|(?<=[a-z])\/(?=[a-z])(?!co\b|ml\b)/)
    .map((w) => w.replace(/^[.'’-]+|[.'’-]+$/g, "").replace(/['’]s$/, ""))
    .filter((w) => w && !(key === "dxa" && /^\+\d/.test(w)) && !/^\d+(?:\.\d+)?(?:st|nd|rd|th|%)?$/.test(w) && !v.has(w) && !extra.has(w));
  return [...new Set(words)];
}

// ---------- Words that always mean "not finished" or "not fine" ----------

/** A next step, wherever it stands near the test. */
export const NEXT_STEP =
  /\b(?:biops\w*|call(?:ed)?[- ]?back|come back|came back for|additional (?:imaging|views?|evaluation|work-?up|testing)|more (?:pictures|views|images|tests)|further (?:imaging|evaluation|work-?up|testing)|diagnostic (?:mammogram|ultrasound|views?|imaging)|short[- ](?:interval|term)|sent to|referr\w*|surgeon|oncolog\w*|pulmonolog\w*|colpo\w*|pet\b|await\w*|pending|palpable|lump|spot|abn(?:l|ormal)\b|suspicious|concerning|worrisome|high(?:er)? than normal|elevated)\b/i;
const POSITIVE = /\bpos(?:itive)?\b|\(\s*\+\s*\)|[a-z]\+(?=[\s,.;:)]|$)|(?:^|\s)\+(?:ve\b|(?=[\s,.;:)]|$))|\babn(?:ormal|l)?\b|\breactive\b|\bdetected\b|\b[1-4]\+/i;
const CANCER = /carcinoma|malignan|(?<!\bbone )\bmass(?:es)?\b|tumou?r|high[- ]?grade|\bcancer(?:ous)?\b(?! screen)|neoplas/i;
const BAD_WORDS: Record<string, RegExp> = {
  colonoscopy: /cancer(?! screen)|carcinoma|malignan|\bmass(?:es)?\b|tumou?r|high[- ]?grade|dysplasia|colitis|crohn|stricture|\babnormal\b|suspicious/i,
  ct_colonography: /polyps?|adenoma|carcinoma|malignan|\bmass|lesion|filling defect|\babnormal\b/i,
  mammogram: /additional (?:imaging|views?|evaluation|work-?up)|incomplete|suspicious|probably benign|short[- ](?:interval|term)|call(?:ed)?[- ]?back|\brecall(?:ed)? for|\babnormal\b/i,
  pap: /asc-?us|asc-?h\b|\basc\b|\b[lh]g?-?sil\b|\bsil\b|intraepithelial|atypi|\bagc\b|\bagus\b|dysplasia|\bcin\b|epithelial cell abnormal|\babnormal\b|koilocyt/i,
  ldct: /suspicious|\babnormal\b|spiculat/i,
  aorta_ultrasound: /aneurysm|\baaa\b(?! (?:screen|scan|ultrasound|us\b|check|duplex))|ectatic|ectasia|dilat|enlarg/i,
};
BAD_WORDS.flex_sigmoidoscopy = BAD_WORDS.ct_colonography;
BAD_WORDS.breast_ultrasound = BAD_WORDS.breast_mri = BAD_WORDS.mammogram;
BAD_WORDS.chest_ct = BAD_WORDS.ldct;

// ---------- Grades ----------

const ROMAN: Record<string, string> = { i: "1", ii: "2", iii: "3", iv: "4", v: "5", vi: "6" };
/** Every BI-RADS or Lung-RADS number in the text, one per side: "BI-RADS: right 1, left 4" gives 1 and 4. */
function grades(system: "bi" | "lung", text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(new RegExp(`\\b${system}[- ]?\\s?rads?\\b[^.;\\n]{0,70}`, "gi"))) {
    const tail = m[0]
      .slice(system.length + 1)
      .replace(/^\W*rads?/i, " ")
      .replace(DATES, " ")
      .replace(/\b\d+(?:\.\d+)?\s*(?:mm|cm|o'?clock)\b/gi, " ")
      .replace(LENGTHS, " ");
    const found = [...tail.matchAll(/(?<![\w.])(\d[a-z]?|iii|ii|iv|vi|v|i)(?![\w])/gi)].map((x) => ROMAN[x[1].toLowerCase()] ?? x[1].toLowerCase());
    out.push(...found.filter((g) => Number(g[0]) <= 6));
  }
  // "Category 4: suspicious", with no system named, on a breast or lung line.
  for (const m of text.matchAll(/\b(?:category|cat\.?)\s*:?\s*(\d[a-z]?)\b/gi)) out.push(m[1].toLowerCase());
  return out;
}
function graded(system: "bi" | "lung", text: string): Read | null {
  const g = grades(system, text);
  if (!g.length) return null;
  const bad = g
    .filter((x) => !/^[12]$/.test(x))
    .sort()
    .pop();
  const name = system === "bi" ? "BI-RADS" : "Lung-RADS";
  return bad ? { reading: "abnormal", note: `${name} ${bad.toUpperCase()}` } : { reading: "normal" };
}
const systemOf = (key: string) => (key === "mammogram" || key === "breast_ultrasound" || key === "breast_mri" ? "bi" : key === "ldct" ? "lung" : null);

// ---------- Numbers ----------

/** The numbers in a lab line that can be the result: no dates, no "4.8-5.6", no "2-hour", no "75 g". */
export function labNumbers(text: string, min: number, max: number): number[] {
  const t = text
    .replace(DATES, " ")
    .replace(/\d+(?:\.\d+)?\s*(?:-|–|to)\s*\d+(?:\.\d+)?/g, " ")
    .replace(/[<>=]+\s*\d+(?:\.\d+)?/g, " ")
    .replace(/\b(?:hb)?a1c\b/gi, " ")
    .replace(/\b[1-3]\s*-?\s*(?:hours?|hrs?|h)\b(?!\/)|\b(?:50|75|100)\s*-?\s*g(?:rams?)?\b(?!\/)/g, " ");
  return [...t.matchAll(/(?<![\w.])\d+(?:\.\d+)?/g)].map((m) => Number(m[0])).filter((n) => n >= min && n <= max);
}
const RANGES: Record<string, { min: number; max: number; pre: number; high: number }> = {
  a1c: { min: 3, max: 20, pre: 5.7, high: 6.5 },
  fasting_glucose: { min: 40, max: 700, pre: 100, high: 126 },
  ogtt: { min: 40, max: 900, pre: 140, high: 200 },
};
/** A blood sugar value, or null. The highest number wins when a line holds two. */
export function sugar(key: string, result: string | null, words: string): number | null {
  const r = RANGES[key];
  if (!r) return null;
  const list = result ? labNumbers(result, r.min, r.max) : [];
  const all = list.length ? list : labNumbers(words, r.min, r.max);
  return all.length ? Math.max(...all) : null;
}
/** Every T-score, however the minus is written: "-2.9", "−2,9", "minus 2.7", "(2.8)", "-3". */
function tScores(text: string): number[] {
  const t = text
    .replace(/[−–—]/g, "-")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\b(?:minus|negative|neg)\s+(?=\d)/gi, "-")
    .replace(/\(\s*(\d(?:\.\d+)?)\s*\)/g, "-$1")
    .replace(DATES, " ")
    .replace(/\bl\d\s*-\s*l?\d\b/gi, " ");
  return [...t.matchAll(/(?<![\w.])-\s?(\d(?:\.\d+)?)(?![\w/])/g)].map((m) => -Number(m[1]));
}
/** Widths of the aorta in cm: "3.2 x 2.9 cm", "31 mm", "diameter 3.4". A kidney cyst in the same line is not the aorta. */
function widths(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(/[,;]|\.\s/)) {
    if (/\b(?:cyst|kidney|renal (?!arter)|liver|gallbladder|spleen|iliac)/i.test(part) && !/infrarenal|aort/i.test(part)) continue;
    const unit = /\bmm\b/i.test(part) && !/\bcm\b/i.test(part) ? 10 : 1;
    const t = part.replace(DATES, " ").replace(/(\d+(?:\.\d+)?)\s*mm\b/gi, (_, n) => ` ${/\bcm\b/i.test(part) ? Number(n) / 10 : n} `);
    if (!/\b(?:cm|mm|diameter|measur\w*|width|aort\w*|x)\b|\d\s*(?:cm|mm)/i.test(part)) continue;
    for (const m of t.matchAll(/(?<![\w.])(\d+(?:\.\d+)?)/g)) out.push(Number(m[1]) / unit);
  }
  return out.filter((n) => n >= 0.5 && n <= 15);
}

/**
 * Reads one result. `result` is what Text to JSON gave (already found on the page), `quote` its words, and `line`
 * the rest of the sentence they sit in.
 */
export function readResult(key: string, resultGiven: string | null, quoteGiven: string, lineGiven: string): Read {
  const [result, quote, line] = [resultGiven && spell(key, resultGiven), spell(key, quoteGiven), spell(key, lineGiven)];
  const mine = ownWords(key, line.includes(quote) ? line : `${quote}. ${line}`).replace(PRINTED_RANGE, " ");
  const given = (result ?? "").replace(PRINTED_RANGE, " ").trim();
  const text = `${given} . ${mine}`;
  const left = text.replace(NOT_DENIED, " unknown-change ").replace(DENIED, " ").replace(OLD_BIOPSY, " ").replace(PURPOSE, " ").replace(NO_MORE, " ");
  const says = NORMAL.test(given) || NORMAL.test(mine) || denies(key, text) || (key === "mammogram" && /\bstable\b/i.test(text) && /\bno (?:interval |significant )?change\b/i.test(text));
  // "Tiny nodules, benign": the radiologist's word, and nothing 6 mm or more.
  const small = key === "ldct" && /\bbenign\b/i.test(text) && ![...text.matchAll(/(\d+(?:\.\d+)?)\s*(mm|cm)\b/gi)].some((m) => Number(m[1]) * (/cm/i.test(m[2]) ? 10 : 1) >= 6);
  const unknown = leftover(key, text, small ? "nodule nodules tiny small mm" : "");
  /** Bad words first, then anything this file does not know, then the good words. */
  const settle = (bad: RegExp, good = says): Read => {
    if (/\bnot\s+(?:\w+\s+){0,2}normal\b/i.test(left) || bad.test(left) || CANCER.test(left.replace(/\b(?:breast|lung|colon|colorectal|cervical) cancer(?=\s*(?:\(|:|screen))/gi, " ")))
      return { reading: "abnormal" };
    if (unknown.length || NEXT_STEP.test(left) || (IMAGED.has(key) ? SOON.test(text) : AGAIN_SOON.test(text)))
      return { reading: "unclear", note: unknown.length ? `words it does not know: ${unknown.slice(0, 4).join(", ")}` : "asks for more" };
    return { reading: good ? "normal" : /[a-z0-9+]/i.test(given) && !/^(?:done|completed|satisfied|up to date)$/i.test(given) ? "unclear" : "none" };
  };
  const system = systemOf(key);
  // One breast does not answer for two.
  if (key === "mammogram" && /\bunilateral\b|\b(?:left|right) (?:breast )?(?:diagnostic )?mammo/i.test(left) && !/\bbilateral|\bboth\b/i.test(left) && graded("bi", text)?.reading !== "abnormal")
    return { reading: "unclear", note: "one side only" };
  if (system) {
    const g = graded(system, text);
    if (g?.reading === "abnormal") return g;
    // A 1 or a 2 next to "carcinoma" or "distortion" is not a normal report.
    if (g && settle(BAD_WORDS[key], true).reading === "abnormal") return { reading: "unclear", note: "the grade and the words do not agree" };
    // The radiologist's own 1 or 2 stands when every other word is known and nothing asks for more.
    if (g && /\bnot (?:imaged|included|evaluated|seen|visuali[sz]ed|examined)\b/i.test(left)) return { reading: "unclear", note: "one side only" };
    if (g) {
      const more = leftover(key, text, GRADED);
      if (more.length) return { reading: "unclear", note: `words it does not know: ${more.slice(0, 4).join(", ")}` };
      if (ONE_SIDE.test(text)) return { reading: "unclear", note: "one side only" };
      return NEXT_STEP.test(left.replace(/\bdiagnostic mammogram\b/i, " ")) || SOON.test(text) ? { reading: "unclear", note: "asks for more" } : g;
    }
    return settle(BAD_WORDS[key]);
  }
  switch (key) {
    case "colonoscopy":
    case "ct_colonography":
    case "flex_sigmoidoscopy":
      // A scope that stopped early did not see the rest of the colon.
      if (key === "colonoscopy" && STOPPED_AT.test(text) && !/\b(?:cecum|cecal|ileum|ileal|ti)\b/i.test(text)) return { reading: "unclear", note: "it may not have reached the end of the colon" };
      // "Normal left colon" says nothing about the right one. A Boston score under 6 is a poor prep.
      if (key === "colonoscopy" && SEGMENT.test(text) && !/\b(?:cecum|cecal|ileum|ileal|ti|entire|whole|throughout|right)\b/i.test(text)) return { reading: "unclear", note: "part of the colon only" };
      if (poorPrep(text)) return { reading: "unclear", note: "the prep score is low" };
      // Every word this file knows here is a benign one, so a result it fully understands is a benign result.
      return settle(BAD_WORDS[key], says || BENIGN_COLON.test(given));
    case "fit":
    case "gfobt":
    case "sdna_fit":
    case "colon_test_unspecified":
    case "hpv": {
      const cards = text.match(/\b(\d|one|two) (?:of|out of|\/) ?(\d|three)\b/i);
      if (cards && cards[1].toLowerCase() !== cards[2].toLowerCase()) return { reading: "unclear", note: "not every card" };
      if (key === "hpv" && /\b16\s*(?:\/|,|and|&|or)\s*18\b/i.test(text) && !/\b(?:other|pooled|high[- ]?risk|hr-?hpv|all)\b/i.test(text)) return { reading: "unclear", note: "types 16 and 18 only" };
      // "FIT 312": a number with no word for it. The lab's cut-off decides, and it is not ours to guess.
      const r = settle(POSITIVE);
      return numberOnly(key, r, given, mine);
    }
    case "hcv_antibody": {
      const ratio = /s\/co|\b0\.0\s*-\s*0\.9\b/i.test(text) ? labNumbers(result ?? mine, 0, 50)[0] : undefined;
      if ((ratio != null && ratio < 0.8) || (/s\/co|\b0\.0\s*-\s*0\.9\b/i.test(text) && /<\s*0?\.[0-7]/.test(given || mine))) return { reading: "normal" };
      const r = settle(POSITIVE);
      return numberOnly(key, r, given, mine);
    }
    case "hcv_rna": {
      const count = [
        ...left
          .replace(/<\s*[\d,]+/g, " ")
          .replace(DATES, " ")
          .matchAll(/\d[\d,]*(?=\s*(?:iu|copies|million))/gi),
      ].length;
      return count ? { reading: "abnormal" } : settle(POSITIVE, /\b(?:not|none)\s+detected|undetect|\bneg/i.test(text));
    }
    case "pap":
      // These words mean one thing only, wherever they stand in the line.
      if (/\basc-?us\b|\basc-?h\b|\b[lh]g?-?sil\b|\bcin ?[123i]+\b/i.test(line.replace(DENIED, " ")) && !/\b(?:prior|previous|history|hx|in (?:19|20)\d\d)\b/i.test(line))
        return { reading: "abnormal" };
      if (/\bhpv\b[^.;\n]{0,25}(?:\bpos(?:itive)?\b|(?<!not )\bdetected\b|\+)/i.test(line) && !/\bhpv\b[^.;\n]{0,25}\bneg/i.test(line))
        return { reading: "unclear", note: "the HPV test beside it is positive" };
      if (/\bhpv\b[\s,:(]*(?:type\s*)?(?:16|18|45)\b/i.test(line) && !/\bneg|\bnot detected/i.test(line.slice(line.search(/\bhpv\b/i)))) return { reading: "unclear", note: "it names an HPV type" };
      if (/\bnilm?\b|negative for intraepithelial/i.test(text))
        return BAD_WORDS.pap.test(left) || POSITIVE.test(left.replace(/reactive (?:cellular )?changes?/gi, " ")) ? { reading: "abnormal" } : settle(BAD_WORDS.pap, true);
      return settle(new RegExp(`${BAD_WORDS.pap.source}|${POSITIVE.source}`, "i"));
    case "aorta_ultrasound": {
      if (/\d\s*(?:in\b|inch|")/i.test(text)) return { reading: "unclear", note: "in inches" };
      const cm = widths(text);
      if (cm.some((n) => n >= 3)) return { reading: "abnormal", note: `${Math.max(...cm)} cm` };
      if (!/\baort|\baaa\b/i.test(text) || /\bvalve|\broot\b|\becho/i.test(line)) return { reading: "unclear" };
      if (/\b(?:proximal|suprarenal|upper)\b/i.test(text) && !/\b(?:mid|distal|infrarenal|entire|throughout)\b/i.test(text)) return { reading: "unclear", note: "part of the aorta only" };
      return settle(BAD_WORDS.aorta_ultrasound, says || cm.length > 0);
    }
    case "dxa": {
      if (/\bbelow (?:normal|average|the mean)\b/i.test(text)) return { reading: "unclear" };
      const t = [...tScores(text), ...[...text.matchAll(/(?<![\w.])\+\s?(\d(?:\.\d+)?)(?![\w/])/g)].map((m) => Number(m[1]))];
      if (t.some((n) => n <= -2.5)) return { reading: "abnormal", note: `T-score ${Math.min(...t).toFixed(1)}` };
      if (/osteoporo(?:sis|tic)/i.test(left.replace(/osteoporosis screen\w*|screen\w* for osteoporosis/gi, " "))) return { reading: "abnormal" };
      return settle(/\bfracture/i, says || t.length > 0 || /\bosteopeni|low bone/i.test(text));
    }
    case "dilated_eye_exam": {
      const eye = left.replace(/retinopathy (?:screen\w*|exam\w*|check)|(?:screen\w*|exam\w*|check\w*) for (?:diabetic )?retinopathy/gi, " ");
      if (/retinopathy|\b[nb]?pdr\b|\bbdr\b|macular (?:edema|oedema)|\bdme\b|microaneurysm|unknown-change/i.test(eye) || /\+?\bDR\b(?!\.?\s+[A-Z][a-z])/.test(eye)) return { reading: "abnormal" };
      // "No PDR" rules out the late stage only.
      if (/\bno pdr\b/i.test(text) && !/\bno[^.;]{0,30}(?:npdr|retinopathy|\bdr\b)/i.test(text)) return { reading: "unclear", note: "no PDR" };
      // One eye does not answer for two.
      const eyes = [/\b(?:od|right)\b/i, /\b(?:os|left)\b/i].filter((re) => re.test(text)).length;
      if (eyes === 1 && !/\b(?:ou|both|either|bilateral\w*)\b/i.test(text)) return { reading: "unclear", note: "one eye only" };
      return settle(/hemorrhage|exudate|neovascular/i);
    }
    case "a1c":
    case "fasting_glucose":
    case "ogtt": {
      if (/\b(?:unreliable|inaccurate|invalid|falsely|transfus\w*|sickle|hemolytic|hemolysis|thalass\w*|variant)\b/i.test(line)) return { reading: "unclear", note: "the page questions the number" };
      const n = sugar(key, result, mine.replace(/\b(?:goal|target)\b[^\d.;,]{0,12}[<>]?\s*\d+(?:\.\d+)?/gi, " "));
      if (n == null) return /\b(?:high|elevated|abnormal|prediabet\w*|diabet\w* range)\b/i.test(left) ? { reading: "abnormal" } : { reading: "none" };
      if (n >= RANGES[key].high) return { reading: "abnormal", note: "diabetes" };
      return n >= RANGES[key].pre ? { reading: "abnormal", note: "prediabetes" } : { reading: "normal" };
    }
    // A kidney test counts when there is a value: "specimen not received" is not a test.
    case "egfr":
    case "uacr":
      return labNumbers(`${given} `, 0, 100_000).length ||
        /[<>]\s*=?\s*\d/.test(given) ||
        (NORMAL.test(given) && !unknown.length) ||
        (!given && labNumbers(mine.replace(/[^\s]*\/1\.73/g, " "), 0, 100_000).length)
        ? { reading: "normal" }
        : { reading: "none" };
    case "foot_exam":
      // One foot does not answer for two.
      return /\b(?:not examined|in a cast|bandaged|deferred|unable|(?:would|did|could|does)(?: not|n['’]t)|refus\w*|declin\w*|kept (?:his|her|their)? ?(?:shoes|socks)|(?:shoes|socks) on)\b/i.test(
        line,
      ) ||
        (/\b(?:left|right)\b/i.test(line) && !/\b(?:both|bilateral\w*|b\/l)\b/i.test(line) && !(/\bleft\b/i.test(line) && /\bright\b/i.test(line)))
        ? { reading: "unclear", note: "one foot only" }
        : { reading: "normal" };
    default:
      return { reading: "normal" };
  }
}

const AGAIN_SOON = new RegExp(`\\b(?:repeat|recheck)\\w*\\b[^.;]{0,20}${SOON.source}`, "i");
const IMAGED = new Set(["colonoscopy", "ct_colonography", "flex_sigmoidoscopy", "mammogram", "breast_ultrasound", "breast_mri", "pap", "hpv", "ldct", "chest_ct", "aorta_ultrasound", "dxa"]);
const ONE_SIDE = /\b(?:left|right)(?: breast| side)? only\b|\bonly (?:the )?(?:left|right)\b|\bone (?:side|breast)\b|\bdeferred\b/i;
const STOPPED_AT =
  /\b(?:reach\w*|advanced|up to|as far as|extent|seen to|examined to|to|through)\b(?: (?:the|of|mid|distal|proximal|exam|insertion)){0,3}\s*:?\s*(?:transverse|sigmoid|descending|ascending|rectum|rectosigmoid|splenic|hepatic|left colon)\b/i;
const SEGMENT =
  /\bnormal (?:appearing )?(?:(?:left|sigmoid|descending|transverse|rectosigmoid|rectum|rectal)\b[\s,]*(?:and |colon|mucosa)*)+|\b(?:left|sigmoid|descending|transverse|rectosigmoid|rectum)(?: colon)?\s*(?::|is|was|are|were|appears?|looked)?\s*(?:normal|clear|unremarkable)\b/i;
/** "BBPS 3", "Boston score 4": 6 of 9, with 2 in each part, is the usual line. */
function poorPrep(text: string): boolean {
  const m = text.match(/\b(?:bbps|boston)\b[^\d.;]{0,30}(\d)(?:\s*[-+/,]\s*(\d)\s*[-+/,]\s*(\d))?/i);
  if (!m) return false;
  return m[3] ? [m[1], m[2], m[3]].some((n) => Number(n) < 2) : Number(m[1]) < 6;
}
const BENIGN_COLON = /\b(?:hyperplastic|polyps?|adenomas?|adenomatous|hemorrhoids?|diverticul\w*|random biops\w*)\b/i;
const bareNumber = (key: string, given: string) => /\d/.test(given.replace(DATES, " ").replace(key === "hpv" ? /\b(?:16|18|45)\b/g : /$^/g, " "));

/** A yes-or-no test with a number needs the lab's own "negative" beside it. */
const numberOnly = (key: string, r: Read, given: string, mine: string): Read =>
  // "312" as the result, with "Negative" beside it: that can be the lab's range.
  r.reading === "normal" && /^[<>]?\s*\d[\d,.]*$/.test(given) && !(key === "hcv_antibody" && Number(given) < 0.8)
    ? { reading: "unclear", note: "a number with no word for it" }
    : r.reading === "normal" && bareNumber(key, `${given} ${mine}`) && !/\bneg(?:ative)?\b|\bnon-?\s?reactive\b|\bnot detected\b|\bnr\b/i.test(`${given} ${mine}`)
      ? { reading: "unclear", note: "a number with no word for it" }
      : r;

/** Findings in text that nobody denied. Used on the lines around a test whose result did not come back. */
export function findingNear(key: string, page: string, report: boolean): boolean {
  const text = spell(key, page);
  const left = text
    .replace(PRINTED_RANGE, " ")
    .replace(NO_MORE, " ")
    .replace(/\bdiagnostic mammogram\b/gi, " ")
    .replace(PURPOSE, " ")
    .replace(DENIED, " ");
  const system = systemOf(key);
  return (
    graded(system ?? "bi", text)?.reading === "abnormal" ||
    CANCER.test(left) ||
    Boolean(BAD_WORDS[key]?.test(left)) ||
    (report && NEXT_STEP.test(left)) ||
    (!IMAGED.has(key) && POSITIVE.test(left)) ||
    /\bbiopsied\b/i.test(left) ||
    // A report graded 1 or 2 has already judged its own nodule.
    (!(system && graded(system, text)?.reading === "normal") &&
      /\b(?:nodules?|lesions?|ulcer\w*|retinopathy|aneurysm|bleeding|stricture|spiculated|opacit\w*|asymmetr\w*|growth|tattoo\w*|narrow\w*)\b/i.test(left))
  );
}

/**
 * The rest of a report about this test. The grade can sit far from the quote, and so can "recommend diagnostic
 * ultrasound". Lines about an older study, and a printed list of what the grades mean, are skipped.
 */
export function readReport(key: string, page: string): Read | null {
  const lines = page
    .split("\n")
    .filter(
      (l) => /\baddendum\b|\bfinal assessment\b/i.test(l) || !/=.*(?:incomplete|suspicious|benign|negative)|\b(?:prior|previous(?:ly)?|comparison|compared|history|indication|reason)\b/i.test(l),
    );
  const text = lines.join("\n");
  const system = systemOf(key);
  const g = system ? graded(system, text) : null;
  if (g?.reading === "abnormal") return g;
  const left = text.replace(DENIED, " ").replace(/\bdiagnostic mammogram\b/gi, " ");
  return /\b(?:recommend\w*|advis\w*|suggest\w*|need\w*|requires?)\b[^.\n]{0,40}\b(?:biops\w*|ultrasound|mri|diagnostic|additional|further|colpo\w*|pet|surg\w*|short)\b|\b(?:biops\w*|ultrasound|mri|pet(?:\/ct)?|diagnostic mammogram|additional (?:imaging|views?)|further (?:imaging|evaluation)|colposcopy|short[- ](?:interval|term) follow[- ]?up)\b[^.\n]{0,40}\b(?:recommend\w*|advis\w*|suggest\w*|need\w*|required)\b/i.test(
    left,
  )
    ? { reading: "unclear", note: "asks for more" }
    : null;
}
