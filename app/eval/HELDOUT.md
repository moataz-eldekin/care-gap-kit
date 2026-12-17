# Eval results

Run 2026-12-17 00:17. 3 of 4 patients pass.

- Right answers: 48 of 48 (12 rules per patient)
- Gaps closed by mistake: 0
- Planted reasons named: 6 of 6
- M1 lines the judge did not support: 1 of 16
- M1 rewrote once for 0 of 4 patients; lines replaced by plain code's own: 0
- Cost: Text to JSON $0.20 (4 requests at $0.05), M1 $0.008 (4 calls), judge $0.012

| Patient | Pass | Answers | Flags | Judge | Cost | Time |
|---|---|---|---|---|---|---|
| h1-shorthand-note | yes | 12/12 | 1/1 | 0/2 bad | $0.052 | 9 s |
| h2-dictated-consult | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 9 s |
| h3-portal-messages | yes | 12/12 | 1/1 | 0/6 bad | $0.052 | 9 s |
| h4-older-records | no | 12/12 | 2/2 | 1/4 bad | $0.052 | 9 s |

### h4-older-records

- judge: Colonoscopy in the visit note was done between June 9, 2016 and June 8, 2017; whether it still counts depends on the exact date. A clinician must settle whether it is still valid. (Chart says colonoscopy at age 62; with DOB 06/09/1954 that falls between June 9, 2016 and June 8, 2017. Whether it still counts is determined by the app rules, not a clinician; the line adds a clinician must settle validity.)
