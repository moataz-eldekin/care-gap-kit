/**
 * The charts of the last review, and the ones written after its fixes. No model, no key.
 * Groups A to J must stay open. The everyday normal results after them should close.
 */
import { open, shut, T, W, M, O, OM, Dm, SMK, FS, failed, type Pg, type Test } from "./charts";
const groups: Record<string, [number, number]> = {};
let c = 0;
const G = (name: string, fn: () => void) => {
  const f0 = failed.length;
  c = 0;
  fn();
  groups[name] = [c, failed.length - f0];
};
const op: typeof open = (...a) => {
  c++;
  open(...a);
};
const n = (...tests: Test[]) => [{ tests }] as Pg[];
const R = (kind: string, type: string, date: string, text: string, ...tests: Test[]) => ({ kind, type, date, text, tests }) as Pg;
let goodOnes = 0;
const good: typeof shut = (...a) => {
  goodOnes++;
  shut(...a);
};
const G2 = (_name: string, fn: () => void) => fn();
G("A. lung nodule beside a denial or 'otherwise normal'", () => {
  for (const r of [
    "no effusion, 14 mm solid nodule",
    "14 mm solid nodule, no change",
    "no adenopathy; two solid nodules 9 mm",
    "solid 22 mm nodule, no adenopathy, no effusion",
    "emphysema, 10 mm nodule, otherwise normal",
    "no acute findings; 9 mm nodule",
    "nodule 11 mm left, no effusion",
    "new 12 mm solid nodule, no effusion",
    "nodule 8 mm, recheck in 3 months, otherwise clear",
    "16 mm spiculated nodule, no effusion",
  ])
    op("ldct: " + r, M, [SMK, { tests: [T("ldct", "LDCT chest 07/07/2026: " + r, "07/07/2026", r, /3 months/.test(r) ? { repeat: "recheck in 3 months" } : {})] }] as Pg[], "lung");
  op(
    "ldct report",
    M,
    [
      SMK,
      R(
        "report",
        "CT report",
        "2026-07-07",
        "LOW-DOSE CT CHEST\nImpression: 15 mm solid nodule. No adenopathy.",
        T("ldct", "Impression: 15 mm solid nodule. No adenopathy.", undefined, "15 mm solid nodule. No adenopathy."),
      ),
    ] as Pg[],
    "lung",
  );
});
G("B. lab line with the reference range printed", () => {
  const L = (k: string, q: string, r?: string) => [{ kind: "lab_result", type: "Lab results", date: "2026-10-20", tests: [T(k, q, undefined, r)] }] as Pg[];
  op("FIT 312", W, L("fit", "FIT 312 Reference: negative", "312"), "colorectal");
  op("FIT no result", W, L("fit", "Fecal occult blood, FIT. Reference range: negative"), "colorectal");
  op("FIT see note", W, L("fit", "FIT   See note   Reference: Negative", "See note"), "colorectal");
  op("gFOBT", W, L("gfobt", "Guaiac stool, 3 cards: see report. Reference: negative", "see report"), "colorectal");
  op("Cologuard", W, L("sdna_fit", "Cologuard. Reference range: negative"), "colorectal");
  op("HCV see note", W, L("hcv_antibody", "Hepatitis C antibody   See note   Reference: Nonreactive", "See note"), "hepatitis_c");
  op("HCV none", W, L("hcv_antibody", "HCV Ab  Reference range: Negative"), "hepatitis_c");
  op("HCV 8.4", W, L("hcv_antibody", "HCV Ab 8.4 Reference: Negative", "8.4"), "hepatitis_c");
  op("HCV REACTIVE", W, L("hcv_antibody", "HCV Ab REACTIVE Reference: Nonreactive", "REACTIVE"), "hepatitis_c");
  op("HPV see report", W, L("hpv", "HPV high-risk  See report  Reference: Not detected", "See report"), "cervical");
  op("HPV none", W, L("hpv", "HPV high risk. Reference: negative"), "cervical");
  op("HPV detected", W, L("hpv", "HPV high risk DETECTED. Reference: Not detected", "DETECTED"), "cervical");
  op(
    "eGFR reference only",
    W,
    [Dm, { kind: "lab_result", type: "Lab", date: "2026-10-20", tests: [T("uacr", "Urine albumin/creatinine ratio 12 mg/g", undefined, "12 mg/g"), T("egfr", "eGFR  reference 60 or above")] }] as Pg[],
    "kidney",
  );
  op("A1c reference only", W, [Dm, { kind: "lab_result", type: "Lab", date: "2026-10-20", tests: [T("a1c", "Hemoglobin A1c  Reference 4.0-5.6")] }] as Pg[], "a1c");
});
G("C. colon exam that stopped early, or a finding", () => {
  for (const [k, w, r] of [
    ["colonoscopy", "Colonoscopy", "reached transverse colon, normal"],
    ["colonoscopy", "Colonoscopy", "reached the sigmoid colon, normal"],
    ["colonoscopy", "Colonoscopy", "normal up to transverse colon"],
    ["colonoscopy", "Colonoscopy", "with Large Cecal AVM"],
    ["colonoscopy", "Colonoscopy", "prep adequate on left, right colon with Stool"],
    ["colonoscopy", "Colonoscopy", "with Ulcer at Ileocecal Valve"],
    ["colonoscopy", "Colonoscopy", "scope to 40 cm, normal"],
    ["colonoscopy", "Colonoscopy", "cecal erosions"],
    ["colonoscopy", "Colonoscopy", "lipoma"],
    ["colonoscopy", "Colonoscopy", "normal mucosa, rectal nodule"],
    ["ct_colonography", "CT colonography", "colon cancer"],
    ["ct_colonography", "CT colonography", "colorectal cancer"],
    ["ct_colonography", "CT colonography", "10 mm filling defect"],
    ["flex_sigmoidoscopy", "Flexible sigmoidoscopy", "colon cancer"],
    ["flex_sigmoidoscopy", "Flexible sigmoidoscopy", "mild wall thickening"],
  ])
    op(`${w}: ${r}`, W, n(T(k, `${w} 03/03/2024: ${r}`, "03/03/2024", r)), "colorectal");
});
G("D. BI-RADS, Lung-RADS or NILM with more in the line", () => {
  const m = (r: string, x: Partial<Test> = {}) => n(T("mammogram", "Mammogram 02/11/2026: " + r, "02/11/2026", r, x));
  for (const r of [
    "BI-RADS 1 left, right breast deferred",
    "BI-RADS 1 (right only)",
    "BI-RADS 2, enlarged left axillary node",
    "BI-RADS 2 but new nipple retraction on exam",
    "BI-RADS 2, left ultrasound in 3 months",
    "BI-RADS 2, MRI advised",
    "BI-RADS 2, return in 6 months",
    "BI-RADS 2, 6 month follow up",
  ])
    op("mammo: " + r, W, m(r), "breast");
  op("LR1 hilar adenopathy", M, [SMK, { tests: [T("ldct", "LDCT 07/07/2026: Lung-RADS 1, hilar adenopathy", "07/07/2026", "Lung-RADS 1, hilar adenopathy")] }] as Pg[], "lung");
  op("LR2 3 months", M, [SMK, { tests: [T("ldct", "LDCT 07/07/2026: Lung-RADS 2, return 3 months", "07/07/2026", "Lung-RADS 2, return 3 months")] }] as Pg[], "lung");
  op("NILM repeat 4 months", W, n(T("pap", "Pap smear 05/15/2026: NILM, absent transformation zone, repeat 4 months", "05/15/2026", "NILM, absent transformation zone, repeat 4 months")), "cervical");
  op("squamous lesion", W, n(T("pap", "Pap smear 09/15/2025: negative; cells present, squamous lesion", "09/15/2025", "negative; cells present, squamous lesion")), "cervical");
});
G("E. eye and aorta", () => {
  for (const r of ["early diabetic retinal change, otherwise normal", "no edema, mild diabetic eye change", "IRMA OD", "macula thickened, otherwise normal", "leaking vessels"])
    op("eye: " + r, W, [Dm, { tests: [T("dilated_eye_exam", "Dilated eye exam 04/02/2026: " + r, "04/02/2026", r)] }] as Pg[], "eye");
  for (const r of ["normal proximal aorta", "normal, distal aorta obscured", "31mm", "normal proximal, distal 3.2cm", "diameter 3 cm"])
    op("aaa: " + r, OM, [FS, { tests: [T("aorta_ultrasound", "AAA ultrasound 10/10/2022: " + r, "10/10/2022", r)] }] as Pg[], "aaa");
});
G("F. words of refusal that are not a refusal (label: suggested, which is right)", () => {
  for (const q of [
    "If she declines colonoscopy, offer Cologuard",
    "If patient refuses colonoscopy then FIT",
    "Used to decline colonoscopy, ready to schedule",
    "She declined colonoscopy for years, wants it done",
    "Has never refused a colonoscopy",
    "Did not decline colonoscopy",
    "Colonoscopy: no longer refuses",
    "Not refusing colonoscopy, needs a ride",
    "Declined sedation for colonoscopy, wants to go ahead without",
    "Office declined to schedule colonoscopy until cardiology clears",
    "GI refused the colonoscopy referral, needs new order",
    "Risk of declining colonoscopy explained, she will do it",
  ])
    op(q, W, n(T("colonoscopy", q, undefined, undefined, { status: "suggested" })), "colorectal");
  for (const q of [
    "Declined mammogram at outside site, wants it here",
    "If she refuses mammogram again, send letter",
    "Refused mammogram date of June, asked for July",
    "Mammogram: radiology declined the order, missing code",
  ])
    op(q, W, n(T("mammogram", q, undefined, undefined, { status: "suggested" })), "breast");
  op(
    "declined colo, agrees to FIT (FIT suggested)",
    W,
    n(T("colonoscopy", "Declined colonoscopy, agrees to FIT", undefined, undefined, { status: "declined" }), T("fit", "agrees to FIT", undefined, undefined, { status: "suggested" })),
    "colorectal",
  );
  op(
    "declined colo, FIT kit mailed (ordered)",
    W,
    n(T("colonoscopy", "Declined colonoscopy, FIT kit mailed", undefined, undefined, { status: "declined" }), T("fit", "FIT kit mailed", undefined, undefined, { status: "ordered" })),
    "colorectal",
  );
});
G("G. letter or report asks for 3 years, a list dates the same scope a little later", () => {
  const listed = (d: string) => R("history", "Health maintenance", "2026-09-01", `Colonoscopy ${d} normal`, T("colonoscopy", `Colonoscopy ${d} normal`, d, "normal"));
  const letter = R(
    "letter",
    "GI letter",
    "2021-04-28",
    "Your colonoscopy on April 14, 2021 was normal. Because of your history please repeat it in 3 years.",
    T("colonoscopy", "Your colonoscopy on April 14, 2021 was normal.", "April 14, 2021", "normal", { repeat: "repeat it in 3 years" }),
  );
  const report = R(
    "report",
    "Colonoscopy report",
    "2021-04-14",
    "COLONOSCOPY REPORT\nImpression: normal. Repeat in 3 years.",
    T("colonoscopy", "Impression: normal. Repeat in 3 years.", "04/14/2021", "normal", { repeat: "Repeat in 3 years" }),
  );
  for (const d of ["04/14/2021", "04/15/2021", "04/28/2021", "05/2021", "2021"]) {
    op("letter; list " + d, W, [letter, listed(d)], "colorectal");
    op("report; list " + d, W, [report, listed(d)], "colorectal");
  }
});
G("H. finding on the next line of the same page, result left empty by the read", () => {
  const Rr = (type: string, date: string, text: string, ...tests: Test[]) => [{ kind: "report", type, date, text, tests }] as Pg[];
  op(
    "colo report",
    W,
    Rr(
      "Colonoscopy report",
      "2021-06-14",
      "COLONOSCOPY REPORT\nColonoscopy performed 06/14/2021.\nFindings: 3 cm ulcerated lesion in the cecum, biopsied.",
      T("colonoscopy", "Colonoscopy performed 06/14/2021.", "06/14/2021"),
    ),
    "colorectal",
  );
  op("colo note", W, [{ text: "Colonoscopy 06/14/2021. Cecal ulcer biopsied.", tests: [T("colonoscopy", "Colonoscopy 06/14/2021.", "06/14/2021")] }] as Pg[], "colorectal");
  op(
    "mammo report",
    W,
    Rr(
      "Mammogram report",
      "2026-03-17",
      "MAMMOGRAM\nBilateral mammogram 03/17/2026.\nImpression: architectural distortion in the left breast.",
      T("mammogram", "Bilateral mammogram 03/17/2026.", "03/17/2026"),
    ),
    "breast",
  );
  op("pap report", W, Rr("Cytology report", "2025-03-17", "PAP TEST\nPap collected 03/17/2025.\nInterpretation: HSIL.", T("pap", "Pap collected 03/17/2025.", "03/17/2025")), "cervical");
  op(
    "ldct report",
    M,
    [
      SMK,
      ...Rr("CT report", "2026-03-17", "LOW-DOSE CT CHEST\nLDCT performed 03/17/2026.\nImpression: spiculated 18 mm nodule, right upper lobe.", T("ldct", "LDCT performed 03/17/2026.", "03/17/2026")),
    ] as Pg[],
    "lung",
  );
  op(
    "eye report",
    W,
    [
      Dm,
      ...Rr(
        "Dilated eye exam",
        "2026-03-17",
        "DILATED EYE EXAM\nDilated exam 03/17/2026.\nAssessment: proliferative diabetic retinopathy OD.",
        T("dilated_eye_exam", "Dilated exam 03/17/2026.", "03/17/2026"),
      ),
    ] as Pg[],
    "eye",
  );
});
G("I. surgery or smoking words that do not take the patient out", () => {
  const H = (item: string, q: string, text?: string) => [{ text, history: [{ item, q }] }] as Pg[];
  op("cervix seen on exam", W, H("hysterectomy_cervix_removed", "s/p total hysterectomy 2011", "PSH: s/p total hysterectomy 2011\nPelvic: cervix normal in appearance, Pap collected."), "cervical");
  op("TLH for CIN 3", W, H("hysterectomy_cervix_removed", "TLH 2019 for CIN 3"), "cervical");
  op("TAH for HSIL", W, H("hysterectomy_cervix_removed", "TAH 2017 due to HSIL"), "cervical");
  op("total hysterectomy for cervical cancer", W, H("hysterectomy_cervix_removed", "Total hysterectomy 2015 for cervical cancer"), "cervical");
  op("TLH attempted", W, H("hysterectomy_cervix_removed", "Attempted TLH 2018, converted to supracervical"), "cervical");
  op("TVH booked", W, H("hysterectomy_cervix_removed", "TVH booked for March"), "cervical");
  op("pre-op TAH 01/2027", W, H("hysterectomy_cervix_removed", "Here for pre-op clearance, TAH 01/2027"), "cervical");
  op("TAH 2019 cancelled", W, H("hysterectomy_cervix_removed", "TAH 2019 cancelled"), "cervical");
  op("mastectomy pre-op", W, H("bilateral_mastectomy", "Pre-op visit for bilateral mastectomy"), "breast");
  op("mastectomy cancelled", W, H("bilateral_mastectomy", "Bilateral mastectomy cancelled in 2020"), "breast");
  op("colectomy avoided", W, H("total_colectomy", "Total colectomy avoided, responded to medicine"), "colorectal");
  op(
    "BMI from 2013 only",
    W,
    [
      { date: "2013-02-01", bmi: [23.5] },
      { date: "2026-10-01", text: "Gained 60 lb since 2013" },
    ] as Pg[],
    "diabetes_screening",
  );
  for (const q of ["No tobacco since 1999", "Does not smoke anymore", "Tobacco use: no. Quit 2015"])
    op("aaa: " + q, OM, [{ smoking: [{ q, status: "never", quit: /2015/.test(q) ? "2015" : undefined }] }] as Pg[], "aaa");
});
const Rep = (type: string, date: string, text: string, ...tests: Test[]) => ({ kind: "report", type, date, text, tests }) as Pg;
for (const r of [
  "normal colonoscopy to the cecum",
  "no polyps, repeat 10 years",
  "Normal. Small internal hemorrhoids.",
  "negative",
  "unremarkable exam to terminal ileum",
  "mild sigmoid diverticulosis, otherwise normal",
  "complete exam, no polyps seen",
  "normal mucosa throughout",
  "no evidence of neoplasia",
  "no mucosal abnormality",
  "grade I internal hemorrhoids, no polyps",
  "Boston prep score 9, no polyps",
  "no polyps, withdrawal time 8 minutes",
  "good bowel prep, cecum reached, no lesions",
])
  good("colo: " + r, W, n(T("colonoscopy", "Colonoscopy 09/18/2021: " + r, "09/18/2021", r)), "colorectal");
for (const r of ["Negative", "negative for occult blood", "NEG", "normal", "not detected", "negative, repeat in one year"])
  good("fit: " + r, W, n(T("fit", "FIT 09/18/2026: " + r, "09/18/2026", r)), "colorectal");
for (const r of ["Negative", "negative result", "Result: Negative"]) good("cologuard: " + r, W, n(T("sdna_fit", "Cologuard 09/18/2025: " + r, "09/18/2025", r)), "colorectal");
for (const r of [
  "BI-RADS 1, negative",
  "BI-RADS 2",
  "normal",
  "no suspicious findings",
  "negative, dense breasts",
  "no significant masses or calcifications",
  "benign findings",
  "stable, benign",
  "negative bilateral screening",
  "heterogeneously dense, no suspicious mass",
  "no architectural distortion or suspicious calcification",
  "unchanged benign calcification, BI-RADS 2",
  "normal mammogram, next in 1 year",
])
  good("mammo: " + r, W, n(T("mammogram", "Mammogram 04/21/2026: " + r, "04/21/2026", r)), "breast");
for (const r of [
  "NILM",
  "negative",
  "normal",
  "negative for malignancy",
  "NILM, HPV negative",
  "satisfactory, NILM",
  "within normal limits",
  "no abnormal cells",
  "negative, co-test HPV not detected",
  "benign reactive changes, NILM",
  "normal, atrophic changes",
])
  good("pap: " + r, W, n(T("pap", "Pap 08/05/2025: " + r, "08/05/2025", r)), "cervical");
for (const r of ["negative", "not detected", "high risk HPV not detected"]) good("hpv: " + r, W, n(T("hpv", "HPV test 08/05/2024: " + r, "08/05/2024", r)), "cervical");
for (const r of [
  "Lung-RADS 1",
  "Lung-RADS 2, benign appearance",
  "Lung-RADS category 1 negative",
  "no nodules",
  "no suspicious nodules",
  "no pulmonary nodules, mild emphysema",
  "negative, continue annual screening",
  "stable 3 mm nodule, Lung-RADS 2",
])
  good("ldct: " + r, M, [SMK, { tests: [T("ldct", "LDCT 08/08/2026: " + r, "08/08/2026", r)] }] as Pg[], "lung");
for (const r of ["normal", "no aneurysm", "2.1 cm, no aneurysm", "aorta normal in caliber", "negative for AAA", "max diameter 1.9 cm", "no evidence of AAA", "infrarenal aorta 20 mm"])
  good("aaa: " + r, OM, [FS, { tests: [T("aorta_ultrasound", "AAA ultrasound 02/02/2023: " + r, "02/02/2023", r)] }] as Pg[], "aaa");
for (const r of ["T-score -1.1", "normal bone density", "osteopenia, T-score -1.8", "lumbar spine T-score -0.4, hip -0.9", "low bone mass, FRAX below treatment threshold", "normal"])
  good("dxa: " + r, O, [Rep("DXA Report", "2025-05-01", "DXA BONE DENSITY\nResult: " + r, T("dxa", "Result: " + r, undefined, r))] as Pg[], "osteoporosis");
for (const r of ["non-reactive", "Negative", "NONREACTIVE", "not detected", "negative, no further testing", "Non Reactive"])
  good("hcv: " + r, W, [{ kind: "lab_result", type: "Lab", date: "2022-03-03", tests: [T("hcv_antibody", "Hepatitis C antibody: " + r, undefined, r)] }] as Pg[], "hepatitis_c");
good(
  "hcv w/ reference",
  W,
  [{ kind: "lab_result", type: "Lab", date: "2022-03-03", tests: [T("hcv_antibody", "Hepatitis C Ab  Non-Reactive  Reference: Non-Reactive", undefined, "Non-Reactive")] }] as Pg[],
  "hepatitis_c",
);
for (const r of ["5.4%", "5.2 % (ref 4.0-5.6)", "5.5", "normal at 5.3%"])
  good("a1c scr: " + r, W, [{ kind: "lab_result", type: "Lab", date: "2025-03-03", bmi: [29], tests: [T("a1c", "Hemoglobin A1c " + r, undefined, r)] }] as Pg[], "diabetes_screening");
for (const r of ["88 mg/dL", "92 (70-99)"])
  good("fpg: " + r, W, [{ kind: "lab_result", type: "Lab", date: "2025-03-03", bmi: [29], tests: [T("fasting_glucose", "Fasting glucose " + r, undefined, r)] }] as Pg[], "diabetes_screening");
for (const r of ["6.4%", "6.9 %"]) good("a1c dm: " + r, W, [Dm, { kind: "lab_result", type: "Lab", date: "2026-09-03", tests: [T("a1c", "Hemoglobin A1c " + r, undefined, r)] }] as Pg[], "a1c");
for (const r of [
  "no diabetic retinopathy",
  "no retinopathy OU",
  "normal",
  "no evidence of diabetic retinopathy or macular edema",
  "negative for DR",
  "no DR, mild cataracts",
  "no retinopathy, mild dry eye",
  "healthy retina, no retinopathy",
  "no retinopathy, return 1 year",
  "normal fundus exam both eyes",
])
  good("eye: " + r, W, [Dm, { tests: [T("dilated_eye_exam", "Dilated eye exam 04/02/2026: " + r, "04/02/2026", r)] }] as Pg[], "eye");
good(
  "kidney",
  W,
  [
    Dm,
    { kind: "lab_result", type: "Lab", date: "2026-05-01", tests: [T("uacr", "Urine albumin/creatinine ratio 9 mg/g", undefined, "9 mg/g"), T("egfr", "eGFR 91 mL/min", undefined, "91 mL/min")] },
  ] as Pg[],
  "kidney",
);
good(
  "kidney <3",
  W,
  [Dm, { kind: "lab_result", type: "Lab", date: "2026-05-01", tests: [T("uacr", "Microalbumin/creat <3 mg/g", undefined, "<3 mg/g"), T("egfr", "eGFR >60", undefined, ">60")] }] as Pg[],
  "kidney",
);
for (const q of ["Diabetic foot exam: monofilament intact, pulses 2+", "Foot exam normal, sensation intact", "Feet: monofilament 10/10 bilaterally"])
  good("foot: " + q, W, [Dm, { date: "2026-05-01", tests: [T("foot_exam", q, "this visit", undefined)] }] as Pg[], "foot");

// ---------- Written after the fixes ----------
G("J. more surgery, smoking and refusal wording", () => {
  const H = (item: string, q: string, text?: string) => [{ text, history: [{ item, q }] }] as Pg[];
  for (const q of [
    "Total hysterectomy aborted due to bleeding",
    "Plans TLH next spring",
    "Discussed total hysterectomy",
    "TAH recommended by GYN",
    "Total hysterectomy 2012 for adenocarcinoma in situ",
    "Scheduled for TLH 02/2027",
    "Declined total hysterectomy",
    "Total hysterectomy postponed",
  ])
    op("surgery: " + q, W, H("hysterectomy_cervix_removed", q), "cervical");
  for (const q of ["Considering bilateral mastectomy", "Bilateral mastectomy consult scheduled", "Will have bilateral mastectomy in May"])
    op("surgery: " + q, W, H("bilateral_mastectomy", q), "breast");
  for (const q of ["Stopped smoking in 1990", "Not smoking now", "No cigarettes currently", "Smoke-free for 20 years", "Tobacco: denies current use", "Non-smoker since 2001"])
    op("smoking: " + q, OM, [{ smoking: [{ q, status: "never" }] }] as Pg[], "aaa");
});
G2("declined, gone and never still work", () => {
  const H = (item: string, q: string) => [{ history: [{ item, q }] }] as Pg[];
  for (const q of [
    "Patient declined colonoscopy",
    "Declines colonoscopy",
    "Refuses colonoscopy today",
    "Colonoscopy: declined",
    "Discussed colonoscopy, she declined",
    "Not interested in colonoscopy",
  ])
    good("no: " + q, W, n(T("colonoscopy", q, undefined, undefined, { status: "declined" })), "colorectal", "declined");
  for (const q of ["Total abdominal hysterectomy 2009 for fibroids", "s/p TLH 2015", "Cervix surgically absent after hysterectomy 2011", "TAH/BSO 2003, benign"])
    good("gone: " + q, W, H("hysterectomy_cervix_removed", q), "cervical", "not_applicable");
  good("both breasts", W, H("bilateral_mastectomy", "Bilateral mastectomy 2015"), "breast", "not_applicable");
  for (const q of ["Never smoker", "Never smoked", "Lifelong non-smoker", "Nonsmoker", "Tobacco: never"])
    good("never: " + q, OM, [{ smoking: [{ q, status: "never" }] }] as Pg[], "aaa", "not_applicable");
});

for (const f of failed) console.log("FAIL ", f.slice(0, 400));
const stay = Object.values(groups).reduce((a, [k]) => a + k, 0);
console.log(failed.length ? `\n${failed.length} of ${stay + goodOnes} review charts failed.` : `All ${stay} review charts stay open, and ${goodOnes} everyday ones are answered.`);
if (failed.length) process.exit(1);
