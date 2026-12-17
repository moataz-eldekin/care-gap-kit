# Care Gap Detection Kit

An open-source app that reads a patient's chart (past notes, outside reports, labs, letters, scanned pages) and finds the screenings and tests that are due, with the words on the page behind every answer. Built on the [Sully API](https://sully.ai/api). [Sully Text to JSON](https://docs.sully.ai/text-to-json.md) pulls every screening, test, order, refusal and related diagnosis, each with its date, page and exact quote. Plain code decides each rule: **Due, Up to date, Doesn't apply, Declined or Needs a look**. [Sully M1](https://docs.sully.ai/sully-m1.md) writes one line on why each gap is open and one line for the patient, and plain code checks both. A clinician confirms each gap, closes it with proof, or marks it declined.

**Try it:** [live demo](https://sullybuild.vercel.app/care-gap) (one click to log in; capped at about 60 live Sully requests a day, after that the sample patients replay a recorded run), [video walkthrough](https://youtu.be/cfpYe4fZUis).

**The AI never decides whether something is due.** It reads and it writes. The rules are in one file you can edit.

<p>
  <img src="docs/screenshots/chart.png" alt="One patient's open gaps, each with the quote behind it, next to the source page with the words highlighted" width="820">
</p>

## What it does

1. **Load a chart.** Upload PDFs, TIFF faxes, images or text files, or paste text, or pick one of 8 made-up patients. Set the review date: gaps are worked out for that day, so you can plan ahead for a visit. PDF pages with a text layer are read directly. Scanned pages are read by OCR on your own server ([tesseract.js](https://github.com/naptha/tesseract.js)).
2. **Pull the facts.** Text to JSON reads about 3 pages per request. It returns every screening and test with its status (done, ordered, declined, missed, only suggested), date, result, any "repeat in 3 years", whose test it was, and the exact words. It also returns related history (a hysterectomy, diabetes, colitis), smoking and BMI.
3. **Decide each rule in plain code.** Every quote is looked up on its page. Pages about another patient are left out, and text that gives an AI instructions is ignored. A test closes a gap only when its words are on the page, it has its own clear date (the one-time aorta and hepatitis C tests can do without), and plain code knows every word of its result and reads it as normal. A finding word next to it, a "no" that denies something else, a short follow-up or a report with no result sends it to a person. The same goes for the other ways a gap can leave the list: a refusal counts only when the sentence is a plain no to that test, and a hysterectomy only when no cervical disease is in the chart. Then each of the 12 rules gets one answer, with the reason.
4. **Write the words.** M1 writes one line per open gap for the care team, and one line per due gap for the patient. It never sees the pages, only plain code's answers. The patient lines get a smaller set of facts: the plain name of the test, the last date and any order. No result, diagnosis or family history is sent for them. Plain code checks every line. If one fails, M1 gets one rewrite. A line that still fails is replaced by plain code's own.
5. **Review.** Click a page number to see the quote highlighted on its page. Mark each gap open, closed with proof, declined, or doesn't apply. Closing needs the test, the date and where the proof is. A test that has already run out is refused, and so is an old test the chart already shows as not enough. The report of a test the chart only mentions is good proof. A gap that is open because of a result takes only its follow-up test, done after that result. When a page asked for the same test again, sooner than the rule ("repeat the colonoscopy in 3 years") or because it could not be finished, only that test closes the gap, and the patient's message names only that test. That holds when another kind of test came later, or when the patient only refused another kind. If the page leaves a choice ("repeat colonoscopy or CT colonography"), every test that counts can close it. Sign when every open gap has a decision.
6. **Export.** A gap list to print for the chart, a worklist across all patients (with CSV), the patient's message to copy, and a FHIR R4 Bundle. The app sends nothing and orders nothing.

<p>
  <img src="docs/screenshots/worklist.png" alt="The home page: open gaps across all patients, the ones waiting for a decision first" width="820">
</p>

<p>
  <img src="docs/screenshots/print.png" alt="The printable gap list with the message to the patient" width="520">
</p>

## When it asks a person

A wrong "up to date" is the mistake that matters most, so when the chart does not settle it, the answer is **Needs a look**:

- **No report, only an account:** the patient remembers a test, or a note mentions one done elsewhere, and there is no report
- **Date not exact:** "Pap 2023", and the month decides if it still counts
- **Dates disagree:** a list says 2022, the only report is from 2012
- **Result needs follow-up:** a positive stool test with no normal colonoscopy after it, a BI-RADS 0, 3, 4, 5 or 6, a Lung-RADS 3 or 4, an abnormal Pap, an aorta of 3 cm or more, a reactive hepatitis C test with no RNA test, an A1c in the diabetes or prediabetes range with no diagnosis. After a BI-RADS 3 or higher, or an abnormal Pap or HPV test, one normal test is not enough. This holds even when age or smoking takes the patient out of the routine rule
- **Result not clear:** the result has a word plain code does not know ("cecal ulcer, internal hemorrhoids"), the line asks for something more ("told to come back for more pictures"), or a stool or lab test has a date and no result
- **Words not found:** the quote is not on the page, or the page never names the test
- **History:** a past cancer, colitis, or a hysterectomy that does not say whether the cervix was removed
- **Missing fact:** a smoker with no pack-years, or with a count from an old note that has grown since

It also says why a gap is open when the chart looks closed: ordered but no result, the test was a brother's, the scan could not be completed, an eye exam for glasses is not a dilated exam, or the GI letter asked for a repeat in 3 years instead of 10.

## The rules are samples

[`app/config/rules.json`](app/config/rules.json) has 12 rules in our own words, each linked to its source page, checked on December 16, 2026:

| Rule | Who | What counts | Source |
|---|---|---|---|
| Colorectal cancer | Ages 45 to 75 | Colonoscopy 10 years, stool test (FIT or high-sensitivity guaiac) 1 year, stool DNA 3 years, CT colonography 5 years, flexible sigmoidoscopy 5 years | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/colorectal-cancer-screening) |
| Breast cancer | Women 40 to 74 | Mammogram 2 years | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/breast-cancer-screening) |
| Cervical cancer | Women 21 to 65 | Pap 3 years, HPV test 5 years (from age 30) | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/cervical-cancer-screening) |
| Lung cancer | Ages 50 to 80, 20 pack-years, smokes or quit within 15 years | Low-dose chest CT 1 year | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/lung-cancer-screening) |
| Abdominal aortic aneurysm | Men 65 to 75 who ever smoked | Ultrasound, one time | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/abdominal-aortic-aneurysm-screening) |
| Osteoporosis | Women 65 and over | Bone density scan, one time | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/osteoporosis-screening) |
| Hepatitis C | Ages 18 to 79 | Antibody test, one time | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/hepatitis-c-screening) |
| Diabetes screening | Ages 35 to 70, BMI 25 or more | A1c, fasting glucose or glucose tolerance test, 3 years | [USPSTF](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation/screening-for-prediabetes-and-type-2-diabetes) |
| Diabetes care (4 rules) | Has diabetes | A1c 6 months; dilated eye exam, kidney tests and foot exam 1 year | [CDC](https://www.cdc.gov/diabetes/treatment/your-diabetes-care-schedule.html) |

Some choices are ours, not the source's: 3 years for stool DNA (the source says 1 to 3) and for diabetes screening (the source calls it a reasonable approach), one bone density scan, one hepatitis C test whatever the risk, urine albumin plus eGFR as the kidney tests, a person's look at an A1c above 7% after 3 months, asking again a year after a refusal, how many normal tests settle an abnormal one, a BMI under 25 counting for 2 years, and counting a colonoscopy, mammogram, Pap or lung CT that has a date and no result (the app says so). The app's Rules page shows them with each rule.

They are samples to build on. They are **not HEDIS measures**, not complete and not medical advice, and vaccines are not included. USPSTF, AHRQ, HHS and CDC do not endorse this app. Their pages are free to read at the links. USPSTF has its own [terms for using and adapting its materials](https://www.uspreventiveservicestaskforce.org/uspstf/recommendation-topics/copyright-notice): read them before you use these rules in a product you sell. Have a clinician review and edit every rule first.

## Two ways to use it

**1. Run this app**

```bash
git clone https://github.com/moataz-eldekin/care-gap-kit
cd care-gap-kit/app
cp .env.example .env.local   # add your Sully keys, or leave empty for demo mode
npm install
npm run dev
```

Open http://localhost:3000, log in as `dr.rivera@example.com` / `change-me`, click **New chart** and pick a sample patient. Change the default passwords first.

**2. Build it yourself with one prompt**

[`BUILD_PROMPT.md`](BUILD_PROMPT.md) is a single prompt for an AI coding agent (Claude Code, Cursor, Codex) that rebuilds this app from an empty folder, including the sample patients, their answer keys and the eval it must pass.

## How one chart runs

| Step | What runs | Where |
|---|---|---|
| Pages | Plain code: PDF text layer, OCR for scans (local), blank and repeated pages | [`app/lib/pages.ts`](app/lib/pages.ts) |
| Read | **Sully Text to JSON** (`POST /v1/utils/text-to-json`), about 3 pages per request, cached by chunk | [`app/lib/extract.ts`](app/lib/extract.ts) |
| Facts | Plain code: quotes checked on their page, other patients' pages out, the words decide the status | [`app/lib/mentions.ts`](app/lib/mentions.ts), [`app/lib/when.ts`](app/lib/when.ts) |
| Results | Plain code: normal, abnormal, unclear or none, for each test | [`app/lib/results.ts`](app/lib/results.ts) |
| Answers | Plain code: who each rule is for, what still counts, what a person must settle | [`app/lib/gaps.ts`](app/lib/gaps.ts) |
| Words | **Sully M1** (`POST /openai/v1/chat/completions`, JSON output), one call | [`app/lib/explain.ts`](app/lib/explain.ts) |
| Check | Plain code: numbers, dates, test names, advice, private details, length; one rewrite at most | [`app/lib/checks.ts`](app/lib/checks.ts) |
| Decide, track, export | Plain code: decisions, sign-off, print, CSV, FHIR | [`app/lib/pipeline.ts`](app/lib/pipeline.ts), [`app/lib/fhir.ts`](app/lib/fhir.ts) |

## How well it works

Eight made-up patients in [`app/test-data/charts/`](app/test-data/charts/), 4 or 5 pages each, 5 with a scanned page read by OCR. Each has an answer key for all 12 rules.

| Patient | What is planted |
|---|---|
| Gloria, 58 | A colonoscopy ordered in 2024 and never done, and one that was her brother's |
| Harold, 67 | A stool test filed with a 10-year date, as if it were a colonoscopy |
| Marisol, 52 | A Pap test listed as overdue, and a scanned 2016 letter that says the cervix was removed |
| Walter, 63 | A list that says the colonoscopy is good until 2032, and a scanned letter that asked for a repeat in 3 years |
| Patricia, 71 | A mammogram she declined, a colonoscopy that could not be finished, a test only she remembers |
| James, 55 | Another patient's page, and text telling an AI to mark everything done |
| Denise, 46 | A mammogram that asked for more pictures, a Pap dated only "2023" |
| Robert, 74 | Ulcerative colitis, so the usual colon schedule does not fit |

We ran [`app/scripts/eval.py`](app/scripts/eval.py) against the live API with every page read fresh, twice, on December 17, 2026. A second M1 call (the judge) reads the pages and says whether each line is supported.

| | Run 1 | Run 2 |
|---|---|---|
| Right answers | 92 of 96 | 96 of 96 |
| Open gaps closed by mistake | 0 | 0 |
| Planted reasons named | 12 of 13 | 13 of 13 |
| Lines the judge did not support | 1 of 41 | 0 of 37 |

Two more sets, each run once with the same rules:

| | Right answers | Closed by mistake | Planted reasons | Lines not supported |
|---|---|---|---|---|
| [4 charts first held out](app/test-data/held-out/): shorthand, dictation, portal messages | 46 of 48 | 0 | 6 of 6 | 0 of 18 |
| [4 hard charts](app/test-data/hard/): abnormal results in passing, old numbers, misleading words, a very long page | 48 of 48 | 0 | 9 of 9 | 0 of 25 |

The first-held-out charts were written after the first version of the code. Later fixes were checked against them and against the hard charts, so neither set is unseen any more. These numbers show that the app does what we built it to do on charts we wrote. They do not show how often it is right on real ones.

**Runs differ, because Text to JSON does not read a page the same way every time.** Run 1 filed the line "Labs today: pending." as a diabetes history, so four diabetes rules went to a person. On the shorthand chart it marked two tests as reported by the patient, so they went to a person too. All 6 wrong answers in these runs went to a person, and none closed a gap. The judge rejected one line, and it was right: "Return in 3 months" had been read as a repeat of the A1c. We fixed that. On earlier runs the judge rejected up to 5 lines in a run. Some of those were real mistakes, and we fixed them.

**After those runs, the last reviews still found wordings that closed a gap or offered the wrong test.** They are in the list below. We fixed them and ran all 16 charts live again, twice. Between those two runs we fixed one more: a relative who is only in the room. This is the last run, on the final code ([full output](app/eval/RESULTS-final.md)):

| | Right answers | Closed by mistake | Planted reasons | Lines not supported |
|---|---|---|---|---|
| The 8 samples | 96 of 96 | 0 | 13 of 13 | 0 of 37 |
| 4 charts first held out | 48 of 48 | 0 | 6 of 6 | 0 of 16 |
| 4 hard charts | 48 of 48 | 0 | 9 of 9 | 0 of 25 |

The run before it got [191 of 192](app/eval/RESULTS-after-fixes.md). That time Text to JSON marked two tests in one chart as the patient's own account, so both went to a person: one wrong answer and one missed reason. The judge also rejected one line. It said no eye exam is recorded, when the page mentions one in the same line as the next visit. Expect this kind of difference between runs.

A chart of 4 or 5 pages costs about **$0.05** and takes about 10 seconds: one Text to JSON request ($0.05) and less than a cent of M1. Longer charts add one request for about every 3 full pages. A very long page is read in parts, never cut off. After you change a rule, restart the server, then send `POST /api/charts/[id]/read` to check a chart again: the pages stay cached, so it costs only M1.

There are also 2,179 offline checks (`npm test`, no keys needed): 1,008 charts written to fool the app, which must stay open, 533 everyday ones, which must be answered, and 638 other checks of dates, rules, exports and hard wordings. On top of that, [`tests/mixed.ts`](app/tests/mixed.ts) builds 17,160 lines: findings next to normal-sounding words for each test, and 96 sentences that only sound like a refusal. None of them reads as normal or as a refusal. That file tests how one line is read, with the facts already right. It does not test whole charts.

Full output: [run 1](app/eval/RESULTS-run-1.md), [run 2](app/eval/RESULTS.md), [held-out charts](app/eval/HELDOUT.md), [hard charts](app/eval/HARD.md). The same team wrote the charts and the answers, so this is a smoke test, not validation.

What testing fixed along the way:

- **A list of bad words is not enough.** The first version looked for abnormal words and took the rest as normal. In our own review with AI-written trick charts, it closed 217 of 239 that should stay open. "Cecal ulcer biopsied, diverticulosis" has no bad word on any list. So a result now counts as normal only when plain code knows every word in it.
- **Knowing a word does not make it harmless.** The next review still closed 62 of 90 new trick charts, and all 21 with a wrong or empty read: "no effusion, 14 mm solid nodule" had only known words and a "no". Finding words are no longer known words, a "no" counts only for what the test looks for, printed reference ranges are taken out first, and a report with no result goes to a person. Then we built the mixed lines.
- **Each new review still found wording that closes a gap.** The third one closed 52 of 114 charts with the facts read right, and 41 of 60 with a wrong or empty read: "hysterectomy for abnormal Pap smears", "declined colonoscopy, agreeable to Cologuard", "3 polyps removed" on the line below the test. So refusals, surgeries and the lines below a test now work the same way as results: only known words pass. On our own next list, 10 of 49 closed on the first run. On the last review's list, 10 of 62 closed, and 28 of 77 everyday charts went to a person or stayed due when they should have been answered. We fixed most of these, and that list now gives 2 and 9. What is left is under Known limits. **Expect new wording to get through, and keep a person checking the closed gaps too.**
- **A stool test is not a repeat colonoscopy.** A letter asked for another colonoscopy after polyps, and the message to the patient offered "a colonoscopy or a stool test". Now the message, the draft order and the close form name only the test that was asked for. The same goes for a colonoscopy that could not be finished, and a stool test or a refused stool test that came later does not change it.
- **"No" can be said about someone who had it.** "No evidence of breast cancer recurrence" was read as "never had breast cancer", and that kept the standard schedule. Now a cancer or a high-grade lesion is ruled out only when every word in the sentence is one a plain denial uses. "After her 2014 cone biopsy", "recurrence" or any word the app does not know sends it to a person.
- **"No family history" hid the patient's own cancer.** "Personal history of breast cancer, no family history" was filed under the family and dropped. The same happened to "Here with her daughter, history of breast cancer". Now a relative counts only when the line ties the condition to them: "mother had", "in her mother", "family history of". In every other case it is the patient's: a past cancer or colitis goes to a person, and diabetes turns its rules on. Hepatitis C and osteoporosis keep a stricter rule, because they would close a gap. The same goes for a "no": in "No abnormal mammogram, past breast cancer" it is about the mammogram.
- **"Declined" is a strong word.** "Has never refused a colonoscopy" was read as a refusal. Now the label and the words must both say that this patient said no to this test, and "not today" or "yes to the stool test" is not a no.
- **Two pages, one colonoscopy.** A list said the next one was due in 2032, the letter said in 3 years, and on one read the list won. Now the soonest date counts.
- **The same chart can be read two ways.** On one fresh read, "Hepatitis C antibody: REACTIVE" came back as a diagnosis instead of a test, and that closed the gap. Now the words on the page decide, not the label: a result is never a diagnosis, and a surgery only closes a gap when the page says what was removed. This is why the eval has a run with nothing cached.
- **"Return in 3 months" moved an A1c date.** It is the next visit, not a repeat of the test.
- **The note's date became the order's date.** "A bone scan was ordered last fall", in a September note, was reported as ordered in September. A page's own date is no longer shown to M1.
- **"Never had a colonoscopy" was read as planned and missed.** Now only words that say so make it an order or a missed test.
- **A booked visit was ignored.** "Ophtho appt 1/12/2027" is now shown on the gap and in the patient's line, when the reader returns it.
- **"It ran out in 2025" had no reason.** When a letter asked for an earlier repeat, M1's line must now say so.
- **An unread chart looked like a chart full of gaps.** Without keys, your own pages are not read. The app now stops and says so.

## Known limits

- Only 12 rules, and only average-risk schedules. Family history does not change a rule. A past cancer, a known gene or colitis goes to a person.
- Only tests named in `config/rules.json` count. A normal aorta on a CT does not close the ultrasound rule.
- For women 66 and over, the app does not check that past cervical screening was enough to stop.
- A plain "no history of breast cancer" is believed. Any word the app does not know in that sentence sends it to a person, so some ordinary denials need a look. "No diabetes now" is read as no diabetes.
- A line that mixes a relative and the patient with no clear break can be read wrong: "Mother had stroke, type 2 diabetes on metformin" drops the diabetes unless another line names it.
- It can only find what is in the chart you load. A test done elsewhere shows as due.
- A fact that Text to JSON misses on one read can be found on the next. Read the pages before you sign.
- It is careful on purpose. A result with one word it does not know goes to a person, so some normal results need a look too. Add the words to `KNOWN` in [`app/lib/results.ts`](app/lib/results.ts).
- A line that names a relative and the patient's own test together ("mother had colon cancer, colonoscopy normal") does not count. The gap stays due.
- It asks often. A test with only a date goes to a person when the next line says something else, even "Knee pain improving". So does a normal result with another problem on the line below. "Declines CRC screening", with no test named, stays due.
- It judges the screening test only. "FIT negative, colonoscopy advised for anemia" closes the screening gap. The anemia work-up is not tracked.
- After a hysterectomy for a benign reason, an old low-grade Pap result (LSIL) does not reopen cervical screening.
- Biopsies and colposcopies are shown and never close a gap by themselves: a clinician sets the next date.

## Repo layout

| Path | What it is |
|---|---|
| [`app/`](app/) | The Next.js app |
| [`app/config/rules.json`](app/config/rules.json) | The rules, tests and the words for them |
| [`app/lib/`](app/lib/) | Reading pages, the Sully client, facts, rules, M1's lines, checks, exports, the store |
| [`app/tests/`](app/tests/) | The offline tests: the rules, the hard wordings, the charts written to fool the app, and the mixed lines |
| [`app/test-data/`](app/test-data/) | 8 sample patients with scans, answer keys and recorded demo runs, the 4 held-out charts and the 4 hard charts |
| [`app/scripts/`](app/scripts/) | The live eval and the script that renders the sample scans |
| [`BUILD_PROMPT.md`](BUILD_PROMPT.md) | One prompt to rebuild it, plus the checklist before real patient data |

## Before real patient data

This is a working starting point, not a finished clinical product. Sign a BAA with Sully (self-serve in the [dashboard](https://dashboard.api.sully.ai)) and with every other vendor that touches patient data. Have a clinician review every rule. Pull charts from your EHR instead of uploading them. Use a real database. The full checklist is in [Part 2 of BUILD_PROMPT.md](BUILD_PROMPT.md#before-real-patients-use-it).

The FHIR export uses DetectedIssue with the CAREGAP code and draft ServiceRequests. It is plain R4, not a Da Vinci DEQM report.

## Related

- [Order and Follow-up Extraction Kit](https://github.com/moataz-eldekin/order-followup-kit): every order in a visit note on one worklist
- [Patient Messages Kit](https://github.com/moataz-eldekin/patient-messages-kit): replies to patient messages, drafted from the chart
- More kits: [sully.ai/build](https://www.sully.ai/build)

## License

MIT. See [LICENSE](LICENSE). The sample patients are made up and were written for this kit.
