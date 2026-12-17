# Notes for coding agents

- Read `../README.md` and `README.md` first. The Sully docs this app follows are in `docs-sully/`.
- Every Sully request is billable. Never retry one automatically. Text to JSON results are cached per chunk of pages, by the hash of the schema and the chunk's text (`lib/extract.ts`, `lib/pipeline.ts`).
- Keep each Text to JSON chunk small (`CHUNK_CHARS` in `lib/config.ts`). A long chunk with many entries runs past the gateway's time limit (a 524 after about 125 seconds).
- The model never decides whether something is due. Every answer comes from `lib/gaps.ts` and `config/rules.json`.
- A wrong "up to date" or "doesn't apply" is the worst mistake here. When the chart does not settle it, answer `look`.
- Do not trust a label that closes a gap. The same line can come back with a different label on the next read, so `lib/mentions.ts` checks the words. When you add a condition that closes a gap, add the words that must be there.
- M1 never sees the pages. It gets plain code's answers, without page dates. The patient block must never hold a result, a diagnosis, smoking, weight or family history.
- Never copy text from USPSTF or CDC pages, and never add HEDIS measures. Write rules in your own words with a link, and keep the "samples, not endorsed" line on screen and in print.
- For every rule change add two tests to `tests/rules.ts`: one where it applies and one where it must not. Then run the live eval with `--fresh`: cached pages hide reading differences.
- An unread or fully excluded chart must stop with an error, never show a list of gaps.
- The app never places an order and never sends a message.
- Code the browser imports (`lib/labels.ts`, `lib/format.ts`, `lib/status.ts`) must not import Node modules. `lib/rules.ts` reads a file, so pass what the browser needs as props.
- In development, restart the dev server after editing files under `lib/` or `config/`.
