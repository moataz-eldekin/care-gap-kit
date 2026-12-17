# Eval results

Run 2026-12-17 13:55. 3 of 4 patients pass.

- Right answers: 46 of 48 (12 rules per patient)
- Gaps closed by mistake: 0
- Planted reasons named: 6 of 6
- M1 lines the judge did not support: 0 of 18
- M1 rewrote once for 0 of 4 patients; lines replaced by plain code's own: 0
- Cost: Text to JSON $0.20 (4 requests at $0.05), M1 $0.009 (4 calls), judge $0.013

| Patient | Pass | Answers | Flags | Judge | Cost | Time |
|---|---|---|---|---|---|---|
| h1-shorthand-note | no | 10/12 | 1/1 | 0/4 bad | $0.052 | 9 s |
| h2-dictated-consult | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 6 s |
| h3-portal-messages | yes | 12/12 | 1/1 | 0/6 bad | $0.052 | 9 s |
| h4-older-records | yes | 12/12 | 2/2 | 0/4 bad | $0.052 | 9 s |

### h1-shorthand-note

- answers: colorectal: look, expected up_to_date. The colonoscopy reads like the patient's own account ("Last scope 3 yrs ago w/ Dr. Lee, one hyperplastic polyp, told 10 yrs", the visit note of Nov 2, 2026, page 1), and there is no report in the chart.
- answers: breast: look, expected up_to_date. The mammogram reads like the patient's own account ("mammo done Feb 2026, BIRADS 2", the visit note of Nov 2, 2026, page 1), and there is no report in the chart.
