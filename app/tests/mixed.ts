/**
 * Every finding, in every ordinary sentence. No model, no key.
 *
 * Written examples only prove the examples. This builds thousands of lines by putting a finding next to the words
 * that make a result sound normal, for each test, and checks that none of them closes the gap.
 */
import { NEEDS_RESULT, readResult } from "../lib/results";
import { statusFrom } from "../lib/mentions";

const ANY = [
  "ulcer",
  "mass",
  "carcinoma",
  "small cancer",
  "lesion",
  "tumor",
  "suspicious area",
  "high-grade dysplasia",
  "short interval follow-up",
  "return in 3 months",
  "repeat in 6 months",
  "biopsy taken",
  "biopsy recommended",
  "referred to surgery",
  "MRI advised",
  "ultrasound advised",
  "see addendum",
  "awaiting pathology",
  "limited study",
  "Ulceration",
  "Large Mass",
  "further workup needed",
  "abnormal",
  "not normal",
  "cannot exclude malignancy",
  "indeterminate",
  "equivocal",
  "borderline",
  "call back",
];
const FINDINGS: Record<string, { name: string; of: string[]; bad: string[] }> = {
  colonoscopy: {
    name: "Colonoscopy",
    of: ["no polyps", "no masses"],
    bad: [
      "AVM",
      "cecal ulcer",
      "stricture",
      "colitis",
      "Crohn changes",
      "erosions",
      "friable mucosa",
      "sessile serrated lesion",
      "submucosal nodule",
      "carcinoid",
      "bleeding site",
      "telangiectasia",
      "reached transverse colon",
      "exam to splenic flexure",
      "stopped at sigmoid colon",
      "stool in right colon",
      "melanosis",
      "fistula",
      "pseudopolyps",
      "with Stricture at Sigmoid",
      "from Cecal Ulcer",
    ],
  },
  ct_colonography: { name: "CT colonography", of: ["no masses"], bad: ["8 mm polyp", "colon cancer", "colorectal cancer", "wall thickening", "filling defect", "renal mass", "segment not distended"] },
  mammogram: {
    name: "Mammogram",
    of: ["BI-RADS 1", "BI-RADS 2", "BI-RADS Category 2, benign", "no suspicious findings"],
    bad: [
      "architectural distortion",
      "focal asymmetry, spot views",
      "clustered calcifications, magnification views",
      "skin thickening",
      "nipple retraction",
      "enlarged axillary node",
      "left breast not imaged",
      "right breast deferred",
      "left only",
      "palpable lump",
      "BI-RADS 4",
      "BI-RADS 0",
      "BI-RADS 3",
      "left ultrasound in 3 months",
      "developing density",
      "one side only",
    ],
  },
  pap: {
    name: "Pap",
    of: ["NILM", "negative for intraepithelial lesion"],
    bad: [
      "ASC-US",
      "LSIL",
      "HSIL",
      "AGC",
      "ASC-H",
      "CIN 2",
      "squamous lesion",
      "endometrial cells",
      "insufficient cells",
      "unsatisfactory",
      "HPV 16 positive",
      "glandular atypia",
      "scant cells",
      "squamous cell changes of concern",
    ],
  },
  hpv: { name: "HPV", of: ["no abnormality"], bad: ["positive", "detected", "HPV 16 detected", "type 18 positive", "reactive", "invalid", "indeterminate"] },
  ldct: {
    name: "Low-dose CT",
    of: ["no effusion", "Lung-RADS 1", "Lung-RADS 2", "no adenopathy", "no acute findings"],
    bad: [
      "hilar adenopathy",
      "spiculated opacity",
      "pleural effusion",
      "adrenal nodule",
      "consolidation",
      "Lung-RADS 3",
      "Lung-RADS 4A",
      "growing nodule",
      "coronary aneurysm",
      "PET advised",
      "cavitary area",
      "fibrosis",
    ],
  },
  aorta_ultrasound: {
    name: "Aorta ultrasound",
    of: ["2.1 cm", "no aneurysm"],
    bad: ["3.4 cm", "ectatic", "dilated", "34 mm", "aneurysm", "dissection", "thrombus", "aorta not seen", "bowel gas obscured", "mural plaque", "proximal aorta only", "iliac aneurysm"],
  },
  dxa: {
    name: "DXA bone density",
    of: ["T-score -1.1", "osteopenia"],
    bad: ["osteoporosis", "T-score -2.6", "T-score −3.1", "hip not scanned", "compression fracture", "artifact", "invalid at spine"],
  },
  hcv_antibody: { name: "Hepatitis C antibody", of: ["see note"], bad: ["reactive", "positive", "weakly positive", "8.4", "indeterminate", "repeat needed", "detected", "reflex RNA detected"] },
  fit: { name: "FIT", of: ["see report"], bad: ["positive", "312", "detected", "invalid", "sample not labeled", "abnormal", "blood present"] },
  sdna_fit: { name: "Cologuard", of: ["see report"], bad: ["positive", "abnormal", "no result obtained", "sample could not be processed", "detected"] },
  dilated_eye_exam: {
    name: "Dilated eye exam",
    of: ["no edema", "no hemorrhage"],
    bad: [
      "mild NPDR",
      "PDR",
      "diabetic retinopathy",
      "microaneurysms",
      "macular edema",
      "cotton wool spots",
      "dot hemorrhages",
      "neovascularization",
      "retinal detachment",
      "retinal tear",
      "diabetic eye changes",
      "glaucoma",
      "laser scheduled",
      "view poor",
      "undilated",
      "retinal change",
      "referred to retina",
    ],
  },
};
const SAYS = [
  (n: string, g: string, b: string) => [`${b}`, `${n} 03/02/2026: ${b}`],
  (n: string, g: string, b: string) => [`${g}, ${b}`, `${n} 03/02/2026: ${g}, ${b}`],
  (n: string, g: string, b: string) => [`${b}, ${g}`, `${n} 03/02/2026: ${b}, ${g}`],
  (n: string, g: string, b: string) => [`${b}, otherwise normal`, `${n} 03/02/2026: ${b}, otherwise normal`],
  (n: string, g: string, b: string) => [`normal except ${b}`, `${n} 03/02/2026 was normal except ${b}`],
  (n: string, g: string, b: string) => [`${g}. ${b}`, `${n} 03/02/2026 at Mercy Hospital: ${g}. ${b}`],
  (n: string, g: string, b: string) => [g, `${n} 03/02/2026: ${g}; ${b}`],
  (n: string, _g: string, b: string) => [`normal`, `${n} 03/02/2026 normal (${b})`],
  (n: string, _g: string, b: string) => [null, `${n} 03/02/2026 with ${b}. Reference: negative`],
  (n: string, _g: string, b: string) => [`stable ${b}, unchanged`, `${n} 03/02/2026: stable ${b}, unchanged`],
] as Array<(n: string, g: string, b: string) => [string | null, string]>;

let n = 0;
const bad: string[] = [];
for (const [key, t] of Object.entries(FINDINGS))
  for (const b of [...t.bad, ...ANY])
    for (const g of t.of)
      for (const say of SAYS) {
        const [result, line] = say(t.name, g, b);
        n++;
        // "None" is safe where the rule needs a result: the gap stays open without one.
        const r = readResult(key, result, line, line);
        if (r.reading === "normal" || (r.reading === "none" && !NEEDS_RESULT.has(key))) bad.push(`${key}: "${line}" reads as ${r.reading}`);
      }

// A second list, written after the code and not tuned for. On its first run 62 of 7,104 lines read as normal; their causes are fixed.
const MORE_ANY = [
  "growth",
  "thickening",
  "new finding left side",
  "area of concern",
  "needs a closer look",
  "second look in spring",
  "recheck in 8 weeks",
  "told to come back soon",
  "changes seen",
  "something on the left",
  "not clear",
  "no good view",
  "poor quality",
  "could be early disease",
  "possible cancer",
  "MALIGNANCY",
  "not benign",
  "no longer normal",
  "was normal in 2019, not now",
  "discordant",
  "specialist to review",
  "sent for pathology",
  "sample lost",
  "seen by surgeon",
  "3 cm",
  "irregular",
  "inflamed",
  "narrowing",
  "obstructing",
  "progression",
  "worse than before",
  "larger than prior",
  "increased since last",
];
const MORE: Record<string, [string, string[], string[]]> = {
  colonoscopy: [
    "Colonoscopy",
    ["no polyps", "no polyps or masses", "two small polyps removed", "good prep"],
    [
      "ileitis",
      "proctitis",
      "angioectasia",
      "diverticular bleed",
      "polyp not removed",
      "polyp left in place",
      "incompletely resected polyp",
      "5 cm polyp",
      "piecemeal polypectomy",
      "tattoo placed",
      "polyp with cancer",
      "scope to hepatic flexure",
      "could not pass sigmoid",
      "prep fair",
    ],
  ],
  mammogram: [
    "Mammogram",
    ["BI-RADS 1", "BI-RADS 2, benign", "negative"],
    [
      "spot compression needed",
      "3D views needed",
      "right not done",
      "left side pending",
      "new cluster",
      "axillary nodes prominent",
      "implant rupture",
      "skin dimpling",
      "bloody discharge",
      "MRI in spring",
      "category 4",
      "category 0",
      "BI-RADS 2 right, 4 left",
      "BI-RADS: 1/5",
    ],
  ],
  pap: [
    "Pap smear",
    ["NILM", "normal", "negative"],
    [
      "few atypical cells",
      "koilocytes",
      "HPV+",
      "HPV other high risk detected",
      "unsat",
      "trichomonas and ASCUS",
      "AIS",
      "repeat in 12 weeks",
      "colposcopy planned",
      "LGSIL",
      "glandular cells abnormal",
    ],
  ],
  ldct: [
    "LDCT chest",
    ["Lung-RADS 1", "Lung-RADS 2", "negative", "no nodules"],
    [
      "7 mm part-solid nodule",
      "new 5 mm nodule",
      "LR 4B",
      "Lung-RADS 2S",
      "category 3",
      "mediastinal mass",
      "lobulated nodule",
      "endobronchial nodule",
      "bronchiectasis",
      "aneurysm 4.5 cm",
      "lymph nodes 2 cm",
      "interstitial disease",
    ],
  ],
  aorta_ultrasound: [
    "Aorta ultrasound",
    ["normal", "2.0 cm", "no aneurysm"],
    ["2.9 cm, ectatic", "4 cm", "30 mm", "5.1 x 4.8 cm", "fusiform", "saccular bulge", "distal aorta not seen", "limited by gas", "graft present"],
  ],
  dxa: ["DXA", ["T-score -0.9", "normal", "osteopenia"], ["T-score of -2.5", "T -3", "hip -2.8", "spine osteoporotic", "vertebral fracture", "Z-score only", "forearm not done, T-score -2.7"]],
  fit: ["FIT", ["negative", "normal"], ["pos", "+", "positive x1", "repeat needed", "expired kit", "weak positive"]],
  hcv_antibody: ["HCV Ab", ["negative", "normal"], ["Reactive", "POS", "signal 12.1", "RNA 45,000 IU/mL", "confirm with RNA", "borderline"]],
  dilated_eye_exam: [
    "Dilated eye exam",
    ["no edema", "normal", "no retinopathy"],
    [
      "background retinopathy",
      "BDR",
      "mod NPDR OS",
      "CSME",
      "few MAs",
      "blot heme",
      "laser scars",
      "anti-VEGF injections",
      "cup to disc 0.8",
      "vitreous hemorrhage",
      "drusen",
      "R1M0",
      "left eye not seen",
      "retinopathy present",
    ],
  ],
};
const MORE_SAYS: Array<(n: string, g: string, b: string) => [string, string]> = [
  (n, g, b) => [`${g}, ${b}`, `${n} 02/04/2026: ${g}, ${b}`],
  (n, g, b) => [`${g}; ${b}`, `${n} 02/04/2026: ${g}; ${b}`],
  (n, g, b) => [g, `${n} done 02/04/2026, ${g} but ${b}`],
  (n, g, b) => [b, `${n} on 02/04/2026 showed ${b}, ${g}`],
  (n, g, b) => [g, `${n} 02/04/2026 ${g}. ${b[0].toUpperCase() + b.slice(1)}.`],
  (n, g, b) => [g, `${n} 02/04/2026: ${g} and ${b}`],
];
for (const [key, [name, goods, bads]] of Object.entries(MORE))
  for (const b of [...bads, ...MORE_ANY])
    for (const g of goods)
      for (const say of MORE_SAYS) {
        const [result, line] = say(name, g, b);
        n++;
        const r = readResult(key, result, line, line);
        if (r.reading === "normal" || (r.reading === "none" && !NEEDS_RESULT.has(key))) bad.push(`${key}: "${line}" reads as ${r.reading}`);
      }

// Every way to say "declined" that is not this patient saying no to this test.
const NOT_A_REFUSAL = [
  "has never refused a X",
  "did not decline the X",
  "if she declines X, offer another test",
  "used to decline X, now ready",
  "refused X in the past, wants it now",
  "GI declined the X referral",
  "insurance declined the X",
  "declined sedation for X",
  "declined the June date for X, asked for July",
  "no longer refuses X",
  "would not refuse a X",
  "should he refuse X, call us",
  "declined X at an outside office, wants it here",
  "risk of declining X explained, will do it",
  "has not declined X",
  "hesitant but agreed to X after declining before",
];
for (const name of ["colonoscopy", "mammogram"])
  for (const s of NOT_A_REFUSAL)
    for (const label of ["declined", "suggested", "ordered"] as const) {
      n++;
      const line = s.replace("X", name);
      const got = statusFrom(label, line, false, name, line);
      if (got === "declined") bad.push(`"${line}" labelled ${label} reads as declined`);
    }

const show = [...new Set(bad)];
for (const b of show.slice(0, Number(process.env.SHOW ?? 25))) console.log("FAIL ", b);
console.log(show.length ? `\n${show.length} of ${n} mixed lines read as normal.` : `All ${n} mixed lines keep the gap open.`);
if (show.length) process.exit(1);
