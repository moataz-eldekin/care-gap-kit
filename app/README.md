# Care gap detection app

The Next.js app for the [Care Gap Detection Kit](../README.md).

## Setup

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Without a Sully key the app runs in **demo mode**: the 8 sample patients replay a recorded live run, and no Sully request is sent. OCR still runs, locally. Your own charts need keys.

| Variable | What it does |
|---|---|
| `SULLY_ACCOUNT_ID`, `SULLY_API_KEY` | Your Sully API credentials from [dashboard.api.sully.ai](https://dashboard.api.sully.ai). Leave the key empty for demo mode. |
| `SULLY_API_BASE_URL` | `https://api.sully.ai` |
| `SESSION_SECRET` | Signs the session cookie. Use `openssl rand -hex 32`. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The admin account created on first run. |

The rules are in [`config/rules.json`](config/rules.json), and the app shows them at `/rules`. The clinic name and phone in the patient's message are in [`config/clinic.json`](config/clinic.json).

## Logins

| Role | Default login | Can do |
|---|---|---|
| Admin | `admin@example.com` / `change-me` | Manage provider accounts, view every chart (read only) |
| Provider | `dr.rivera@example.com` / `change-me` | Add charts, check them, decide each gap, sign, track, print, export |

Change both passwords before anyone else can reach the app.

## Test it

```bash
npm test
```

2,179 offline checks: the dates, rules and exports (`tests/rules.ts`), hard wordings (`tests/hard.ts`), and charts written to fool the app, with everyday normal ones beside them (`tests/stay-open.ts`, `tests/review.ts`, `tests/review-2.ts`, `tests/review-3.ts`, `tests/review-4.ts`). Then 17,160 lines that mix findings with normal-sounding words (`tests/mixed.ts`). No keys, no cost.

```bash
python3 scripts/eval.py --fresh
```

The live eval on the 8 sample patients. It needs the app running with keys and costs about $0.45.

## Change a rule

Each rule in `config/rules.json` has:

| Field | What it means |
|---|---|
| `who` | Sex, ages, a condition, BMI, smoking |
| `counts` | The tests that close the gap and for how long ("10 years", "once"). `needsAll` means every one is needed. |
| `notEnough` | Look-alikes that do not count, with the reason |
| `doesNotApply`, `clinicianDecides` | History that takes the patient out of the rule, or hands it to a person |
| `followUp` | The results that keep a gap open (`tests`), the later tests that settle them (`clears`), and what a person may close it with (`needs`). `twice` asks for two normal tests on different days; `sameDay` lists tests that count from the same sample. What counts as normal or abnormal is in `lib/results.ts`. |
| `repeatNeeded`, `sooner` | Polyps with no repeat date; a shorter interval above a value |
| `ours` | Where this sample makes a choice the source does not. Shown with the rule. |
| `source` | The public page the rule came from |

A new test also needs an entry in `tests` (its name, plain words for the patient, and the words that find it). Restart the dev server after a change, and add tests for both directions: one chart where the rule closes the gap (`tests/rules.ts`), and several wordings where it must not (`tests/stay-open.ts`).

## Where things are

| Path | What it is |
|---|---|
| `lib/pages.ts` | PDF text layer, OCR for scans, TIFF and image pages, pasted text, blank and repeated pages |
| `lib/extract.ts` | The Text to JSON schema and the chunks of pages |
| `lib/mentions.ts` | Raw replies to facts: quotes checked, other patients' pages out, the words decide the status |
| `lib/when.ts` | Dates as written ("03/2019", "5 years ago", "last fall") to a first and last possible day |
| `lib/gaps.ts` | Each rule's answer, reason and flags |
| `lib/explain.ts`, `lib/checks.ts` | M1's lines and the plain-code checks on them |
| `lib/pipeline.ts` | The run, decisions, tracking and sign-off |
| `lib/status.ts` | What counts as open after a person's decision; the patient's message |
| `lib/fhir.ts`, `lib/csv.ts` | The exports |
| `scripts/eval.py` | The live eval against `test-data/charts/*/expected.json` |
| `scripts/make-scans.mjs` | Renders each sample's scanned page as an image |

Records are stored as JSON under `data/` (gitignored). Use a real database before real patient data.
