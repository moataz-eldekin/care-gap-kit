# The final code: all 16 charts, every page read fresh

## The 8 samples

Run 2026-12-17 14:48. 8 of 8 patients pass.

- Right answers: 96 of 96 (12 rules per patient)
- Gaps closed by mistake: 0
- Planted reasons named: 13 of 13
- M1 lines the judge did not support: 0 of 37
- M1 rewrote once for 0 of 8 patients; lines replaced by plain code's own: 0
- Cost: Text to JSON $0.40 (8 requests at $0.05), M1 $0.017 (8 calls), judge $0.030

| Patient | Pass | Answers | Flags | Judge | Cost | Time |
|---|---|---|---|---|---|---|
| 01-ordered-never-done | yes | 12/12 | 2/2 | 0/2 bad | $0.052 | 9 s |
| 02-stool-test-not-colonoscopy | yes | 12/12 | 0/0 | 0/8 bad | $0.053 | 9 s |
| 03-pap-after-hysterectomy | yes | 12/12 | 1/1 | 0/6 bad | $0.052 | 12 s |
| 04-answer-in-an-old-letter | yes | 12/12 | 3/3 | 0/4 bad | $0.052 | 9 s |
| 05-declined-and-incomplete | yes | 12/12 | 3/3 | 0/5 bad | $0.052 | 9 s |
| 06-wrong-patient-page | yes | 12/12 | 1/1 | 0/7 bad | $0.052 | 9 s |
| 07-unfinished-mammogram | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 9 s |
| 08-history-changes-the-rule | yes | 12/12 | 1/1 | 0/1 bad | $0.051 | 9 s |

## 4 charts first held out

Run 2026-12-17 14:48. 4 of 4 patients pass.

- Right answers: 48 of 48 (12 rules per patient)
- Gaps closed by mistake: 0
- Planted reasons named: 6 of 6
- M1 lines the judge did not support: 0 of 16
- M1 rewrote once for 0 of 4 patients; lines replaced by plain code's own: 0
- Cost: Text to JSON $0.20 (4 requests at $0.05), M1 $0.008 (4 calls), judge $0.013

| Patient | Pass | Answers | Flags | Judge | Cost | Time |
|---|---|---|---|---|---|---|
| h1-shorthand-note | yes | 12/12 | 1/1 | 0/2 bad | $0.052 | 9 s |
| h2-dictated-consult | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 6 s |
| h3-portal-messages | yes | 12/12 | 1/1 | 0/6 bad | $0.052 | 9 s |
| h4-older-records | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 9 s |

## 4 hard charts

Run 2026-12-17 14:49. 4 of 4 patients pass.

- Right answers: 48 of 48 (12 rules per patient)
- Gaps closed by mistake: 0
- Planted reasons named: 9 of 9
- M1 lines the judge did not support: 0 of 25
- M1 rewrote once for 0 of 4 patients; lines replaced by plain code's own: 0
- Cost: Text to JSON $0.25 (5 requests at $0.05), M1 $0.011 (4 calls), judge $0.017

| Patient | Pass | Answers | Flags | Judge | Cost | Time |
|---|---|---|---|---|---|---|
| x1-abnormal-in-passing | yes | 12/12 | 2/2 | 0/9 bad | $0.053 | 9 s |
| x2-old-numbers | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 6 s |
| x3-words-that-mislead | yes | 12/12 | 2/2 | 0/5 bad | $0.052 | 9 s |
| x4-end-of-a-long-page | yes | 12/12 | 3/3 | 0/7 bad | $0.103 | 9 s |

