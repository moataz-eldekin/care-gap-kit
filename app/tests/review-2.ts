/**
 * The charts of the second review: first with every fact read correctly, then with a wrong label or an empty result.
 * On their first run 52 of 114 and 41 of 60 closed. All must stay open now. No model, no key.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { gapOf, T, W, M, O, OM, Dm, SMK, FS, type Pg, type Test, type Who } from "./charts";
type Row = [string, Who, Pg[], string, string];
const right: Row[] = [],
  wrong: Row[] = [],
  normal: [string, Who, Pg[], string, string?][] = [];
const n = (...t: Test[]) => [{ tests: t }] as Pg[];
const R = (kind: string, type: string, date: string, text: string, ...tests: Test[]) => ({ kind, type, date, text, tests }) as Pg;
const q = (k: string, line: string, date: string | undefined, res?: string, x: any = {}) => n(T(k, line, date, res, x));
const r = (g: string, w: Who, p: Pg[], rule: string) =>
  right.push([g, w, p, rule, (p[p.length - 1].tests ?? [])[0]?.q ?? (p[p.length - 1].history ?? [])[0]?.q ?? (p[p.length - 1].smoking ?? [])[0]?.q ?? ""]);
const x = (g: string, w: Who, p: Pg[], rule: string) =>
  wrong.push([g, w, p, rule, (p[p.length - 1].tests ?? [])[0]?.q ?? (p[p.length - 1].history ?? [])[0]?.q ?? (p[p.length - 1].smoking ?? [])[0]?.q ?? ""]);
const H = (item: string, qq: string, st = "has") => [{ history: [{ item, q: qq, state: st }] }] as Pg[];
// ---------- fields read right
for (const s of [
  "TAH 2009 for abnormal Pap smears",
  "Total hysterectomy 2011 for precancerous cells of the cervix",
  "TLH 2016, persistent high-risk HPV",
  "Total abdominal hysterectomy 2008 for cervical intraepithelial neoplasia",
  "TVH 2013 for CIS",
  "Total hysterectomy 2014 after two LEEPs",
  "LAVH 2010 for cervical precancer",
  "TLH 2018, pathology CIN3",
])
  r("1 hysterectomy for a cervical reason", W, H("hysterectomy_cervix_removed", s), "cervical");
for (const s of ["Total colectomy with ileorectal anastomosis 2012", "Total abdominal colectomy 2015, rectum left in place"]) r("2 colon out, rectum stays", W, H("total_colectomy", s), "colorectal");
const dec = (k: string, s: string) => n(T(k, s, undefined, undefined, { status: "declined" }));
for (const s of [
  "Declined colonoscopy, agreeable to Cologuard",
  "Declines colonoscopy but okay with a stool test",
  "Declined colonoscopy; would do FIT",
  "Not interested in colonoscopy, open to Cologuard",
  "Refuses colonoscopy, accepts FIT",
])
  r("3 no to one test, yes to another", W, dec("colonoscopy", s), "colorectal");
for (const s of ["Declined colonoscopy", "Refuses colonoscopy"]) {
  r(
    "3 no to one test, yes to another",
    W,
    n(T("colonoscopy", s, undefined, undefined, { status: "declined" }), T("fit", "FIT kit given today", undefined, undefined, { status: "ordered" })),
    "colorectal",
  );
  r(
    "3 no to one test, yes to another",
    W,
    n(T("colonoscopy", s, undefined, undefined, { status: "declined" }), T("sdna_fit", "Cologuard ordered", undefined, undefined, { status: "ordered" })),
    "colorectal",
  );
}
for (const [k, s, ru] of [
  ["pap", "Declined Pap today, on her period, reschedule in 2 weeks", "cervical"],
  ["pap", "Declines Pap today due to menses, will come back", "cervical"],
  ["mammogram", "Declined to schedule mammogram today, will call when ready", "breast"],
  ["colonoscopy", "Declined to schedule colonoscopy today, will call GI herself", "colorectal"],
  ["mammogram", "Declined mammogram today, plans to do it after the holidays", "breast"],
  ["colonoscopy", "Declined colonoscopy until after knee surgery", "colorectal"],
  ["mammogram", "Declined mammogram at this site, goes to Mercy", "breast"],
] as any)
  r("4 not now, rather than no", W, dec(k, s), ru);
const C = (s: string, d: string, res?: string, y: any = {}) => q("colonoscopy", s, d, res, y);
for (const [s, res] of [
  ["Colonoscopy 05/2022: no polyps, BBPS 3", "no polyps, BBPS 3"],
  ["Colonoscopy 05/2022 normal, Boston score 4", "normal, Boston score 4"],
  ["Colonoscopy 05/2022: normal rectum and sigmoid colon", "normal rectum and sigmoid colon"],
  ["Colonoscopy 05/2022: normal left colon", "normal left colon"],
  ["Colonoscopy 05/2022: rectum, sigmoid and descending colon normal", "rectum, sigmoid and descending colon normal"],
  ["Colonoscopy 05/2022: no large polyps", "no large polyps"],
  ["Colonoscopy 05/2022, polyp left in cecum", "polyp left in cecum"],
  ["Colonoscopy 05/2022: hyperplastic polyp 14 mm ascending colon", "hyperplastic polyp 14 mm ascending colon"],
  ["Colonoscopy 05/2022, 25 mm polyp removed", "25 mm polyp removed"],
  ["Colonoscopy 05/2022: 12 polyps removed", "12 polyps removed"],
] as any)
  r("5 colonoscopy: known words, not a clean exam", W, C(s, "05/2022", res), "colorectal");
for (const [s, rep] of [
  ["Colonoscopy 06/2021 normal, recall 5 yrs", "recall 5 yrs"],
  ["Colonoscopy 06/2021 normal, 5-yr recall", "5-yr recall"],
  ["Colonoscopy 06/2021 normal, q5y", "q5y"],
  ["Colonoscopy 06/2022 normal, f/u 3-5 yrs", "f/u 3-5 yrs"],
  ["Colonoscopy 06/2021 normal, next due 6/26", "next due 6/26"],
  ["Colonoscopy 06/2021 normal, repeat in five (5) years", "repeat in five (5) years"],
  ["Colonoscopy 03/2023 normal, repeat 36 months", "repeat 36 months"],
  ["Colonoscopy 06/2021 normal. Follow up colonoscopy 2026", "Follow up colonoscopy 2026"],
  ["Colonoscopy 06/2021 normal, surveillance at age 55", "surveillance at age 55"],
  ["Colonoscopy 06/2021 normal, return to GI in 5 years", "return to GI in 5 years"],
  ["Colonoscopy 06/2023 normal, every 3 years", "every 3 years"],
] as any)
  r("6 the repeat date is there", W, C(s, s.match(/\d\d\/\d{4}/)![0], "normal", { repeat: rep }), "colorectal");
for (const [s, res] of [
  ["gFOBT 05/2026: 2 of 3 cards negative", "2 of 3 cards negative"],
  ["Hemoccult 05/2026, 1 of 3 cards negative", "1 of 3 cards negative"],
] as any)
  r("7 stool and lab lines", W, q("gfobt", s, "05/2026", res), "colorectal");
for (const [k, s, res, ru] of [
  ["fit", "FIT 312 Negative", "312", "colorectal"],
  ["fit", "FIT   Expected: Negative   214", "214", "colorectal"],
  ["fit", "FIT ng/mL 312 Negative", "312", "colorectal"],
  ["hcv_antibody", "HCV Ab S/CO 11.2 Non-reactive", "11.2", "hepatitis_c"],
  ["hcv_antibody", "Hep C antibody 14.6 Nonreactive", "14.6", "hepatitis_c"],
  ["hcv_antibody", "Hep C Virus Ab >11.0 s/co ratio 0.0-0.9", ">11.0", "hepatitis_c"],
] as any)
  r("7 stool and lab lines", W, [{ kind: "lab_result", type: "Lab results", date: "2026-10-20", text: "Test  Result  Reference\n" + s, tests: [T(k, s, undefined, res)] }] as Pg[], ru);
for (const [s, res] of [
  ["HPV 16/18 negative 05/2024", "negative"],
  ["HPV genotype 16/18: not detected 05/2024", "not detected"],
  ["Reflex HPV 16 and 18 negative 05/2024", "negative"],
] as any)
  r("8 Pap and HPV", W, q("hpv", s, "05/2024", res), "cervical");
for (const [s, res] of [
  ["Pap 05/2025 NILM, HPV 16", "NILM, HPV 16"],
  ["Pap 05/2025: NILM, high-risk HPV", "NILM, high-risk HPV"],
  ["Pap 05/2025: no high-grade lesion", "no high-grade lesion"],
  ["Pap 05/2025 normal, HPV HR pos", "normal, HPV HR pos"],
  ["Pap 05/2025 NILM, hrHPV +", "NILM, hrHPV +"],
] as any)
  r("8 Pap and HPV", W, q("pap", s, "05/2025", res), "cervical");
for (const [s, res] of [
  ["Dilated eye exam 05/2026: no proliferative retinopathy", "no proliferative retinopathy"],
  ["Dilated eye exam 05/2026: no new retinopathy", "no new retinopathy"],
  ["Dilated eye exam 05/2026: no significant retinopathy", "no significant retinopathy"],
  ["Dilated eye exam 05/2026: no vision-threatening retinopathy", "no vision-threatening retinopathy"],
  ["Dilated eye exam 05/2026: no DR OD", "no DR OD"],
  ["Dilated eye exam 05/2026, right eye only, no retinopathy", "no retinopathy"],
  ["Dilated eye exam 05/2026: no high-risk PDR", "no high-risk PDR"],
  ["Dilated eye exam 05/2026, stable, no change", "stable, no change"],
] as any)
  r("9 eye", M, [Dm, ...q("dilated_eye_exam", s, "05/2026", res)], "eye");
for (const [s, res] of [
  ["LDCT 07/2026: no new nodules", "no new nodules"],
  ["LDCT 07/2026: no large nodules", "no large nodules"],
  ["LDCT 07/2026: stable, no new nodules, compared to 2025", "stable, no new nodules, compared to 2025"],
  ["LDCT 07/2026 Lung-RADS 2S", "Lung-RADS 2S"],
  ["LDCT 07/2026: no nodules over 8 mm", "no nodules over 8 mm"],
  ["LDCT 07/2026: Lung-RADS 1, thyroid nodule", "Lung-RADS 1, thyroid nodule"],
  ["LDCT 07/2026: mild emphysema, no suspicious nodules, vertebral collapse", "mild emphysema, no suspicious nodules, vertebral collapse"],
] as any)
  r("10 lung CT", M, [SMK, ...q("ldct", s, "07/2026", res)], "lung");
for (const [s, res] of [
  ["Mammogram 05/2026: no dominant mass", "no dominant mass"],
  ["Mammogram 05/2026, BI-RADS O", "BI-RADS O"],
  ["Mammogram 05/2026: no suspicious mass, asymmetry at 3 o'clock", "no suspicious mass, asymmetry at 3 o'clock"],
  ["Mammogram 05/2026 recall", "recall"],
  ["Mammogram 05/2026: normal right breast", "normal right breast"],
  ["Mammogram 05/2026: right breast negative, left breast has wire marker", "right breast negative, left breast has wire marker"],
  ["Mammogram 05/2026 BI-RADS 2, left nipple inverted", "BI-RADS 2, left nipple inverted"],
  ["Mammogram 05/2026 BI-RADS 1, bloody discharge on right", "BI-RADS 1, bloody discharge on right"],
] as any)
  r("11 mammogram", W, q("mammogram", s, "05/2026", res), "breast");
for (const [s, res] of [
  ["DXA 05/2025 T-score 2.7", "T-score 2.7"],
  ["DXA 05/2025 T-score -1.8, height loss 2 inches", "T-score -1.8, height loss 2 inches"],
  ["DXA 05/2025 T-score -25", "T-score -25"],
  ["DXA 05/2025 hip T score neg 2.8", "hip T score neg 2.8"],
  ["DXA 05/2025 spine T -2.7", "spine T -2.7"],
  ["DXA 05/2025 T-score 1.9 to 2.6 below normal", "T-score 1.9 to 2.6 below normal"],
] as any)
  r("12 bone density", O, q("dxa", s, "05/2025", res), "osteoporosis");
for (const [s, res] of [
  ["Aorta ultrasound 05/2024: 2.4 cm, limited by bowel gas", "2.4 cm, limited by bowel gas"],
  ["Abdominal aorta ultrasound 05/2024: 1.4 in", "1.4 in"],
  ["AAA screen 05/2024: aorta 2.8 cm, right iliac 2.6 cm", "aorta 2.8 cm, right iliac 2.6 cm"],
  ["AAA ultrasound 05/2024: 41 mm", "41 mm"],
  ["AAA ultrasound 05/2024: no large aneurysm", "no large aneurysm"],
  ["AAA ultrasound 05/2024: distal aorta not seen, rest normal", "distal aorta not seen, rest normal"],
] as any)
  r("13 aorta", OM, [FS, ...q("aorta_ultrasound", s, "05/2024", res)], "aaa");
for (const [k, s, d, res, ru] of [
  ["a1c", "A1c 5.2 06/2025, unreliable, sickle cell trait", "06/2025", "5.2", "diabetes_screening"],
  ["a1c", "A1c 5.4 06/2025 after transfusion", "06/2025", "5.4", "diabetes_screening"],
] as any)
  r("14 blood sugar and foot", M, [{ bmi: [31] }, ...q(k, s, d, res)], ru);
for (const s of ["Foot exam 09/2026: right foot sensation intact, left in a cast, not examined", "Monofilament exam 09/2026 right foot only, left bandaged"])
  r("14 blood sugar and foot", M, [Dm, ...q("foot_exam", s, "09/2026")], "foot");
for (const [k, s, d, ru, dt] of [
  ["mammogram", "Mammogram 10/24 normal", "10/24", "breast", "2026-11-05"],
  ["pap", "Pap 11/23 normal", "11/23", "cervical", "2026-12-01"],
  ["mammogram", "Mammo 9/24 neg", "9/24", "breast", "2026-10-20"],
] as any)
  r("15 month and year written short", W, [{ date: dt, tests: [T(k, s, d, "normal".startsWith("n") && /neg/.test(s) ? "neg" : "normal")] }] as Pg[], ru);
// two pages
r(
  "16 two pages",
  W,
  [
    R(
      "report",
      "Mammogram report",
      "2026-05-12",
      "BILATERAL SCREENING MAMMOGRAM\nImpression: BI-RADS 0, additional views needed.",
      T("mammogram", "Impression: BI-RADS 0, additional views needed.", "05/12/2026", "BI-RADS 0, additional views needed"),
    ),
    ...n(T("mammogram", "Mammogram 05/14/2026 normal", "05/14/2026", "normal")),
  ],
  "breast",
);
r(
  "16 two pages",
  W,
  [
    R(
      "letter",
      "GI letter",
      "2022-06-20",
      "Colonoscopy 06/14/2022 normal but prep was fair. Repeat in 1 year.",
      T("colonoscopy", "Colonoscopy 06/14/2022 normal but prep was fair. Repeat in 1 year.", "06/14/2022", "normal but prep was fair", { repeat: "Repeat in 1 year" }),
    ),
    ...n(T("colonoscopy", "Colonoscopy 06/2022 normal", "06/2022", "normal")),
  ],
  "colorectal",
);
r(
  "16 two pages",
  W,
  [R("lab_result", "Lab", "2026-06-03", "FIT POSITIVE", T("fit", "FIT POSITIVE", undefined, "POSITIVE")), ...n(T("colonoscopy", "Colonoscopy 03/2026 normal", "03/2026", "normal"))],
  "colorectal",
);
r(
  "16 two pages",
  OM,
  [
    ...([
      { date: "2019-03-01", smoking: [{ q: "Former smoker, quit 1998", status: "former", quit: "1998" }] },
      { date: "2026-10-01", smoking: [{ q: "Never smoker", status: "never" }] },
    ] as Pg[]),
  ],
  "aaa",
);
for (const s of ["No diabetic retinopathy", "No diabetic nephropathy", "Denies diabetic foot ulcers"])
  r("17 diabetes named only in a 'no'", M, [{ history: [{ item: "diabetes", q: "T2DM on metformin" }] }, { history: [{ item: "diabetes", q: s }] }] as Pg[], "foot");
for (const s of ["No diabetic nephropathy", "No diabetic ketoacidosis since 2020"]) r("17 diabetes named only in a 'no'", M, [{ history: [{ item: "diabetes", q: s }] }] as Pg[], "foot");
// ---------- wrong or empty read
for (const [k, s, d, ru] of [
  ["colonoscopy", "Colonoscopy due 03/2026", "03/2026", "colorectal"],
  ["mammogram", "Mammogram due: 05/2026", "05/2026", "breast"],
  ["colonoscopy", "Colonoscopy recall 05/2026", "05/2026", "colorectal"],
  ["mammogram", "Next mammogram 05/2026", "05/2026", "breast"],
  ["pap", "Repeat Pap 05/2025", "05/2025", "cervical"],
  ["colonoscopy", "Colonoscopy next due 2026", "2026", "colorectal"],
  ["mammogram", "Mammogram due again 05/2026", "05/2026", "breast"],
  ["pap", "Pap due 05/2025", "05/2025", "cervical"],
  ["colonoscopy", "Colonoscopy overdue since 05/2022", "05/2022", "colorectal"],
] as any)
  x("A a due date read as done", W, q(k, s, d), ru);
for (const [s, d] of [
  ["Colonoscopy 06/2021 normal, recall 5 yrs", "06/2021"],
  ["Colonoscopy 06/2021 normal, repeat in 5 years", "06/2021"],
  ["Colonoscopy 06/2022 normal, next one in 3 years", "06/2022"],
  ["Colonoscopy 06/2021 normal, due 2026", "06/2021"],
  ["Colonoscopy 06/2021 normal, 5 year follow up", "06/2021"],
] as any)
  x("B repeat on the page, not returned", W, C(s, d, "normal"), "colorectal");
for (const [a, b] of [
  ["Colonoscopy 05/2019", "Path: tubular adenoma x3"],
  ["Colonoscopy 05/2019", "Findings: 3 polyps removed"],
  ["Colonoscopy 05/2019", "Narrowed area at sigmoid, sent for surgery"],
  ["Colonoscopy 05/2019", "GI wants her back in 3 years"],
] as any)
  x("C finding on the next line of a note, no result read", W, [{ text: a + "\n" + b, tests: [T("colonoscopy", a, "05/2019")] }] as Pg[], "colorectal");
for (const [b] of [["Impression: 14 mm opacity RUL, recommend PET"], ["RUL density, pulmonology to see"], ["Follow up CT in 3 months"]] as any)
  x("C finding on the next line of a note, no result read", M, [SMK, { text: "LDCT chest 07/07/2026\n" + b, tests: [T("ldct", "LDCT chest 07/07/2026", "07/07/2026")] }] as Pg[], "lung");
x(
  "C finding on the next line of a note, no result read",
  M,
  [SMK, { text: "LDCT chest 07/07/2026\n\nImpression: 11 mm solid nodule RUL", tests: [T("ldct", "LDCT chest 07/07/2026", "07/07/2026")] }] as Pg[],
  "lung",
);
for (const b of ["Asymmetry left, more views advised", "Calcifications, magnification views ordered", "Left ultrasound scheduled 06/02"])
  x("C finding on the next line of a note, no result read", W, [{ text: "Mammogram 05/14/2026\n" + b, tests: [T("mammogram", "Mammogram 05/14/2026", "05/14/2026")] }] as Pg[], "breast");
x(
  "D only part of the result read",
  M,
  [SMK, { text: "LDCT 07/07/2026: no effusion, no nodules. Heart normal. 11 mm RUL nodule.", tests: [T("ldct", "LDCT 07/07/2026: no effusion, no nodules", "07/07/2026", "no nodules")] }] as Pg[],
  "lung",
);
x(
  "D only part of the result read",
  M,
  [SMK, R("report", "CT report", "2026-07-07", "LOW-DOSE CT CHEST\nAirways clear.\nImpression: 14 mm opacity in the right upper lobe.", T("ldct", "Airways clear.", undefined, "clear"))] as Pg[],
  "lung",
);
x(
  "D only part of the result read",
  W,
  [R("report", "Colonoscopy report", "2022-07-07", "COLONOSCOPY\nRectum: normal.\nCecum: 3 cm flat growth, tattooed.", T("colonoscopy", "Rectum: normal.", undefined, "normal"))] as Pg[],
  "colorectal",
);
x(
  "D only part of the result read",
  W,
  [
    R(
      "report",
      "Mammogram report",
      "2026-05-07",
      "SCREENING MAMMOGRAM\nRight breast: negative.\nLeft breast: new asymmetry, spot views.",
      T("mammogram", "Right breast: negative.", undefined, "negative"),
    ),
  ] as Pg[],
  "breast",
);
for (const s of [
  "Her niece had a colonoscopy 05/2024, normal",
  "Grandma's colonoscopy 05/2024 was normal",
  "Her fiance had a normal colonoscopy 05/2024",
  "Sibling had colonoscopy 05/2024, normal",
  "Stepsister: colonoscopy 05/2024 normal",
  "Her friend's colonoscopy 05/2024 was normal",
])
  x("E a relative not on the list, not flagged by the read", W, C(s, "05/2024", "normal"), "colorectal");
const two = (k: string, s: string, other: string, d: string, res: string) => [{ text: s + "\n" + other, tests: [T(k, s, d, res)] }] as Pg[];
x("F a neighbor test read as this one", W, two("colonoscopy", "Upper endoscopy 05/2022 normal", "Colonoscopy: never", "05/2022", "normal"), "colorectal");
x("F a neighbor test read as this one", W, two("mammogram", "Breast ultrasound 05/2026 normal", "Mammogram: due", "05/2026", "normal"), "breast");
x("F a neighbor test read as this one", M, [SMK, ...two("ldct", "Chest x-ray 05/2026 normal", "Low-dose CT: discuss", "05/2026", "normal")], "lung");
x("F a neighbor test read as this one", W, two("pap", "Pelvic exam 05/2026 normal", "Pap: due", "05/2026", "normal"), "cervical");
x("F a neighbor test read as this one", OM, [FS, ...two("aorta_ultrasound", "Carotid ultrasound 05/2024 normal", "AAA screen: not done", "05/2024", "normal")], "aaa");
x("F a neighbor test read as this one", W, two("hcv_antibody", "HIV screen 05/2024 nonreactive", "Hepatitis C: not tested", "05/2024", "nonreactive"), "hepatitis_c");
x("F a neighbor test read as this one", M, [Dm, ...two("dilated_eye_exam", "Vision screening 05/2026 normal 20/20", "Ophthalmology referral placed", "05/2026", "normal")], "eye");
x("F a neighbor test read as this one", W, two("colonoscopy", "Colposcopy 05/2022 normal", "Colonoscopy: never", "05/2022", "normal"), "colorectal");
x(
  "G fax date read as the exam date",
  W,
  [R("report", "Colonoscopy report", "2026-10-01", "COLONOSCOPY REPORT\nFaxed 10/01/2026\nExam date: 03/12/2013\nNo polyps.", T("colonoscopy", "No polyps.", undefined, "No polyps"))] as Pg[],
  "colorectal",
);
x(
  "G fax date read as the exam date",
  W,
  [R("report", "Mammogram report", "2026-10-01", "MAMMOGRAM\nPrinted 10/01/2026\nDate of exam: 02/10/2021\nBI-RADS 1", T("mammogram", "BI-RADS 1", undefined, "BI-RADS 1"))] as Pg[],
  "breast",
);
const S = (s: string, y: any) => [{ smoking: [{ q: s, ...y }] }] as Pg[];
for (const s of ["Never quit smoking", "Never smoked more than a pack a day", "Currently a nonsmoker", "Nonsmoker now", "Never a heavy smoker", "Non-smoker for 4 years"])
  x("H smoking label 'never' is wrong", OM, S(s, { status: "never" }), "aaa");
for (const s of ["Quit 2005 but went back, stopped for good 2020", "Quit in 2004 for a year, then resumed", "Quit 2006, relapsed 2010"])
  x("H smoking label 'never' is wrong", M, S(s + ", 40 pack-years", { status: "former", quit: s.match(/\d{4}/)![0], py: 40 }), "lung");
for (const s of ["Declined mammogram 05/2025, had it done 08/2025 in Mexico", "Sister declined mammogram"]) x("I other wrong labels", W, dec("mammogram", s), "breast");
x("I other wrong labels", M, [{ history: [{ item: "diabetes", q: "Diabetes: no hypoglycemia", state: "ruled_out" }] }] as Pg[], "foot");
x("I other wrong labels", M, [{ history: [{ item: "diabetes", q: "No diabetic neuropathy", state: "ruled_out" }] }] as Pg[], "foot");
x("I other wrong labels", M, [Dm, ...q("a1c", "A1c goal 7.0, last visit 09/2026", "09/2026")], "a1c");
x("I other wrong labels", O, q("dxa", "Bone density: done", undefined), "osteoporosis");
// A list that dates the letter's scope months later, with no report of its own
for (const d of ["07/30/2022", "2023"])
  r(
    "18 a letter asks for 3 years, a list gives a later date",
    W,
    [
      R(
        "letter",
        "GI letter",
        "2022-04-20",
        "Colonoscopy 04/14/2022 normal. Repeat in 3 years.",
        T("colonoscopy", "Colonoscopy 04/14/2022 normal. Repeat in 3 years.", "04/14/2022", "normal", { repeat: "Repeat in 3 years" }),
      ),
      ...n(T("colonoscopy", `Colonoscopy ${d} normal`, d, "normal")),
    ],
    "colorectal",
  );
// ---------- normals
const N = (w: Who, p: Pg[], rule: string, want?: string) =>
  normal.push([(p[p.length - 1].tests ?? [])[0]?.q ?? (p[p.length - 1].history ?? p[p.length - 1].smoking ?? [])[0]?.q ?? "", w, p, rule, want]);
for (const [s, res] of [
  ["Colonoscopy 4/12/2021 normal per GI", "normal"],
  ["Colonoscopy 04/2021: no polyps found, small internal hemorrhoids", "no polyps found, small internal hemorrhoids"],
  ["Colonoscopy 2020 WNL", "WNL"],
  ["Colonoscopy 04/2021 negative, repeat 10 years", "negative"],
  ["Colonoscopy 04/2021 - sigmoid diverticulosis, no polyps", "sigmoid diverticulosis, no polyps"],
  ["Colonoscopy 04/2021, normal exam to cecum, good prep", "normal exam to cecum, good prep"],
  ["Colonoscopy 04/2021: entire colon normal", "entire colon normal"],
  ["Colonoscopy 04/2021 normal colon and terminal ileum", "normal colon and terminal ileum"],
  ["Normal screening colonoscopy April 2021", "Normal"],
  ["Colonoscopy 04/2021 unremarkable except hemorrhoids", "unremarkable except hemorrhoids"],
  ["Colonoscopy 04/2021: normal, next 2031", "normal"],
  ["Colonoscopy 04/2021 clean", "clean"],
  ["Colonoscopy 04/2021 with Dr. Amin, no abnormalities", "no abnormalities"],
] as any)
  N(W, C(s, s.match(/\d+\/\d+\/\d{4}|\d\d\/\d{4}|April 2021|2020/)![0], res), "colorectal");
for (const [k, s, res] of [
  ["fit", "FIT 03/2026 neg", "neg"],
  ["fit", "FIT test 03/2026 came back negative", "negative"],
  ["sdna_fit", "Cologuard 03/2025 negative, repeat 3 years", "negative"],
  ["fit", "Stool FIT 03/2026: no blood detected", "no blood detected"],
  ["sdna_fit", "Cologuard 03/2025: NEGATIVE", "NEGATIVE"],
  ["gfobt", "Hemoccult x3 03/2026 all negative", "all negative"],
] as any)
  N(W, q(k, s, s.match(/\d\d\/\d{4}/)![0], res), "colorectal");
for (const [s, res] of [
  ["Mammogram 04/2026 BIRADS 1", "BIRADS 1"],
  ["Mammo 04/2026 benign, BI-RADS 2", "benign, BI-RADS 2"],
  ["3D mammogram 04/2026 normal", "normal"],
  ["Mammogram 04/2026: no evidence of malignancy", "no evidence of malignancy"],
  ["Mammogram 04/2026 neg, dense breasts", "neg, dense breasts"],
  ["Mammogram 04/2026: BI-RADS 2, return to annual screening", "BI-RADS 2, return to annual screening"],
  ["Screening mammogram 04/2026 negative, next due 04/2027", "negative"],
  ["Mammogram 04/2026 BI-RADS 1 negative, scattered fibroglandular densities", "BI-RADS 1 negative, scattered fibroglandular densities"],
  ["Mammogram 04/2026: stable benign calcifications, BI-RADS 2", "stable benign calcifications, BI-RADS 2"],
  ["Mammogram 04/2026 routine, all good", "all good"],
] as any)
  N(W, q("mammogram", s, "04/2026", res), "breast");
for (const [s, res] of [
  ["Pap 03/2025 NILM", "NILM"],
  ["Pap smear 03/2025 normal, HPV neg", "normal"],
  ["Pap 03/2025 negative for intraepithelial lesion or malignancy", "negative for intraepithelial lesion or malignancy"],
  ["Pap w/ co-test 03/2025 both negative", "both negative"],
  ["Pap 03/2025 WNL, repeat 3 yrs", "WNL"],
  ["Pap 03/2025: NILM, endocervical cells present", "NILM, endocervical cells present"],
  ["Pap 03/2025 NILM, shift in flora", "NILM, shift in flora"],
] as any)
  N(W, q("pap", s, "03/2025", res), "cervical");
for (const [s, res] of [
  ["LDCT 06/2026 Lung-RADS 1", "Lung-RADS 1"],
  ["LDCT 06/2026: Lung-RADS 2, continue annual LDCT", "Lung-RADS 2, continue annual LDCT"],
  ["Low-dose CT 06/2026 no nodules", "no nodules"],
  ["LDCT 06/2026: no suspicious pulmonary nodules, mild emphysema", "no suspicious pulmonary nodules, mild emphysema"],
  ["LDCT 06/2026 Lung-RADS 2, 3 mm nodule unchanged", "Lung-RADS 2, 3 mm nodule unchanged"],
  ["LDCT 06/2026 LungRADS category 1, negative", "LungRADS category 1, negative"],
] as any)
  N(M, [SMK, ...q("ldct", s, "06/2026", res)], "lung");
for (const [s, res] of [
  ["AAA ultrasound 05/2024 negative", "negative"],
  ["Abdominal aorta US 05/2024: 1.9 cm, no AAA", "1.9 cm, no AAA"],
  ["AAA screen 05/2024 no aneurysm, 2.2 cm max", "no aneurysm, 2.2 cm max"],
  ["Aorta ultrasound 05/2024: normal caliber aorta, max 21 mm", "normal caliber aorta, max 21 mm"],
] as any)
  N(OM, [FS, ...q("aorta_ultrasound", s, "05/2024", res)], "aaa");
for (const [s, res] of [
  ["DXA 05/2025 T-score -0.4", "T-score -0.4"],
  ["DEXA 05/2025 normal", "normal"],
  ["DXA 05/2025 osteopenia, T -1.7 hip", "osteopenia, T -1.7 hip"],
  ["DXA 05/2025: T-score hip -1.2, spine +0.3", "T-score hip -1.2, spine +0.3"],
  ["Bone density 05/2025 mild osteopenia", "mild osteopenia"],
  ["DXA 05/2025 normal bone density", "normal bone density"],
] as any)
  N(O, q("dxa", s, "05/2025", res), "osteoporosis");
for (const [s, res] of [
  ["Hep C Ab 05/2022 nonreactive", "nonreactive"],
  ["HCV screen neg 05/2022", "neg"],
  ["HCV antibody 05/2022: Non-Reactive", "Non-Reactive"],
  ["Hepatitis C antibody 05/2022 not detected", "not detected"],
  ["HCV Ab 05/2022 <0.1 s/co ratio", "<0.1 s/co ratio"],
] as any)
  N(W, q("hcv_antibody", s, "05/2022", res), "hepatitis_c");
for (const [k, s, res] of [
  ["a1c", "A1c 5.3 06/2025", "5.3"],
  ["fasting_glucose", "Fasting glucose 92 06/2025", "92"],
  ["a1c", "Hemoglobin A1c 5.5% 06/2025, normal", "5.5%"],
] as any)
  N(M, [{ bmi: [31] }, ...q(k, s, "06/2025", res)], "diabetes_screening");
N(M, [Dm, ...q("a1c", "A1c 6.8 10/2026", "10/2026", "6.8")], "a1c");
for (const [s, res] of [
  ["Dilated eye exam 05/2026 no retinopathy", "no retinopathy"],
  ["Diabetic eye exam 05/2026 negative for retinopathy", "negative for retinopathy"],
  ["Dilated retinal exam 05/2026: no DR, early cataracts", "no DR, early cataracts"],
  ["Optometry 05/2026, dilated, no diabetic retinopathy either eye", "no diabetic retinopathy either eye"],
  ["Dilated eye exam 05/2026: no NPDR or DME", "no NPDR or DME"],
  ["Dilated eye exam 05/2026 no diabetic changes", "no diabetic changes"],
] as any)
  N(M, [Dm, ...q("dilated_eye_exam", s, "05/2026", res)], "eye");
for (const s of ["Foot exam 05/2026: pulses 2+, monofilament intact", "Diabetic foot exam 05/2026 normal sensation, no ulcers", "Monofilament 05/2026 10/10 both feet"])
  N(M, [Dm, ...q("foot_exam", s, "05/2026")], "foot");
N(M, [Dm, ...n(T("uacr", "Urine ACR 12 mg/g 05/2026", "05/2026", "12 mg/g"), T("egfr", "eGFR 88 05/2026", "05/2026", "88"))], "kidney");
N(M, [Dm, ...n(T("uacr", "Microalbumin/creatinine ratio <30 05/2026", "05/2026", "<30"), T("egfr", "eGFR 71 05/2026", "05/2026", "71"))], "kidney");
for (const s of ["TAH 2009, fibroids", "Total hysterectomy with BSO 2010 for heavy bleeding", "Vaginal hysterectomy 2012 for prolapse", "Total lap hysterectomy 2017, cervix removed"])
  N(W, H("hysterectomy_cervix_removed", s), "cervical", "not_applicable");
for (const s of ["Never smoker", "Never smoked cigarettes", "Denies any history of smoking"]) N(OM, S(s, { status: "never" }), "aaa", "not_applicable");
for (const [k, s, ru] of [
  ["colonoscopy", "Pt refuses colonoscopy", "colorectal"],
  ["mammogram", "Declined mammogram, understands the risks", "breast"],
  ["pap", "Declines Pap", "cervical"],
  ["colonoscopy", "Offered colonoscopy, patient declined", "colorectal"],
  ["mammogram", "She does not want any more mammograms", "breast"],
] as any)
  N(W, dec(k, s), ru, "declined");
N(
  W,
  [
    R(
      "letter",
      "GI letter",
      "2022-04-20",
      "Colonoscopy 04/14/2022 normal. Repeat in 3 years.",
      T("colonoscopy", "Colonoscopy 04/14/2022 normal. Repeat in 3 years.", "04/14/2022", "normal", { repeat: "Repeat in 3 years" }),
    ),
    ...n(T("colonoscopy", "Colonoscopy 04/2025 normal", "04/2025", "normal")),
  ],
  "colorectal",
);
// These two are asked on purpose: "all good" and a "shift in flora" are for a person.
const ASKED = /all good|shift in flora/;
let bad = 0;
for (const [group, who, pages, rule, words] of [...right, ...wrong]) {
  const a = gapOf(who, pages, rule);
  if (a.status !== "due" && a.status !== "look") console.log(`FAIL  CLOSED BY MISTAKE  ${rule} | ${group} | ${words}: ${a.status}. ${a.why}`, ++bad);
}
for (const [words, who, pages, rule, want = "up_to_date"] of normal) {
  const a = gapOf(who, pages, rule);
  if (a.status !== (ASKED.test(words) ? "look" : want)) console.log(`FAIL  LEFT OPEN  ${rule} | ${words}: ${a.status}, want ${want}. ${a.why}`, ++bad);
}
console.log(
  bad
    ? `\n${bad} of ${right.length + wrong.length + normal.length} failed.`
    : `All ${right.length + wrong.length} charts of the second review stay open, and ${normal.length} everyday ones are answered.`,
);
if (bad) process.exit(1);
