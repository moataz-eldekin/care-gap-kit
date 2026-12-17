# Eval results

Run 2026-12-17 13:53. 6 of 8 patients pass.

- Right answers: 92 of 96 (12 rules per patient)
- Gaps closed by mistake: 0
- Planted reasons named: 12 of 13
- M1 lines the judge did not support: 1 of 41
- M1 rewrote once for 0 of 8 patients; lines replaced by plain code's own: 0
- Cost: Text to JSON $0.40 (8 requests at $0.05), M1 $0.018 (8 calls), judge $0.031

| Patient | Pass | Answers | Flags | Judge | Cost | Time |
|---|---|---|---|---|---|---|
| 01-ordered-never-done | yes | 12/12 | 2/2 | 0/2 bad | $0.052 | 9 s |
| 02-stool-test-not-colonoscopy | yes | 12/12 | 0/0 | 0/8 bad | $0.053 | 9 s |
| 03-pap-after-hysterectomy | yes | 12/12 | 1/1 | 0/6 bad | $0.052 | 9 s |
| 04-answer-in-an-old-letter | no | 8/12 | 2/3 | 0/8 bad | $0.053 | 9 s |
| 05-declined-and-incomplete | yes | 12/12 | 3/3 | 0/5 bad | $0.052 | 6 s |
| 06-wrong-patient-page | no | 12/12 | 1/1 | 1/7 bad | $0.053 | 9 s |
| 07-unfinished-mammogram | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 9 s |
| 08-history-changes-the-rule | yes | 12/12 | 1/1 | 0/1 bad | $0.051 | 9 s |

### 04-answer-in-an-old-letter

- answers: a1c: look, expected not_applicable. The words do not settle whether the patient has diabetes: "Labs today: pending." (the visit note of Jan 27, 2026, page 2).
- answers: eye: look, expected not_applicable. The words do not settle whether the patient has diabetes: "Labs today: pending." (the visit note of Jan 27, 2026, page 2).
- answers: kidney: look, expected not_applicable. The words do not settle whether the patient has diabetes: "Labs today: pending." (the visit note of Jan 27, 2026, page 2).
- answers: foot: look, expected not_applicable. The words do not settle whether the patient has diabetes: "Labs today: pending." (the visit note of Jan 27, 2026, page 2).
- flags: diabetes_screening has no abnormal flag (history)

### 06-wrong-patient-page

- judge: The last hemoglobin A1c was March 2, 2026 and expired June 2, 2026. The page asked for a repeat in 3 months, sooner than the rule's 6 months. (A1c was 8.1% on 03/02/2026 (Page 2). The 6-month rule expires 09/02/2026, not 06/02/2026. The 3-month return visit is a follow-up appointment, not a lab repeat order, so it does not override the 6-month interval.)
