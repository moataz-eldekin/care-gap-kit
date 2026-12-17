/**
 * The whole pipeline for one patient's chart:
 *   1. pages were read at upload (PDF text layer, or OCR for scans); blank and repeated pages are marked
 *   2. Sully Text to JSON reads the pages in chunks: page headers, every mention of a screening test, the
 *      history that changes a rule, smoking and BMI, each with the exact words. Each chunk is cached.
 *   3. plain code cleans the facts (lib/mentions.ts) and applies every rule in config/rules.json (lib/gaps.ts)
 *   4. Sully M1 writes one line per open gap for the care team and one per due gap for the patient;
 *      plain-code checks; one rewrite if a check fails; a line that still fails is replaced by plain code's line
 *   5. a person confirms each gap, closes it with proof, marks it declined or not applicable, and signs
 *
 * Never runs twice at once, and never retries a billable request.
 */
import { runChecks } from "./checks";
import { isDemoMode, PARALLEL_CHUNKS } from "./config";
import { toAppError } from "./errors";
import { callLines, fallbackNote, fallbackPatientLine, linesMessage, linesRequest, rewriteMessage, systemPrompt, validateLines } from "./explain";
import { chartKey, chunkPages, CHART_SCHEMA, extractChunk, hashText, type Chunk } from "./extract";
import { buildGaps } from "./gaps";
import { rewritableIssues } from "./issues";
import { buildMentions } from "./mentions";
import { demoResults } from "./samples";
import { getChart, updateChart } from "./store";
import { demoCall, SullyError, TEXT_TO_JSON_PATH, type ChatMessage } from "./sully";
import type { ApiCall, Chart, Decision, Gap, GapStatus, Issue, Review, Tracking } from "./types";

const STALE_MS = 10 * 60_000;

export type RunHooks = {
  /** Called before each billable call. Return false to stop (for example a daily cap). */
  allowCall?: () => Promise<boolean>;
};

function allower(demo: boolean, hooks: RunHooks) {
  const state = { limited: false };
  const allow = async () => {
    if (demo) return false;
    if (!hooks.allowCall) return true;
    const ok = await hooks.allowCall();
    if (!ok) state.limited = true;
    return ok;
  };
  return { allow, state };
}

/** Marks the run as started. Returns false if one is already in progress. */
export async function claimRead(id: string): Promise<boolean> {
  let claimed = false;
  await updateChart(id, (c) => {
    const running = c.read.status === "running" && c.read.startedAt && Date.now() - new Date(c.read.startedAt).getTime() < STALE_MS;
    if (running) return;
    c.read = { ...c.read, status: "running", startedAt: new Date().toISOString(), finishedAt: undefined, error: undefined, progress: "Reading the pages" };
    claimed = true;
  });
  return claimed;
}

export async function runRead(id: string, hooks: RunHooks = {}): Promise<Chart | undefined> {
  const start = await getChart(id);
  if (!start) return undefined;
  const demo = isDemoMode();
  const recorded = await demoResults(start.sample);
  const calls: ApiCall[] = [];
  const { allow, state } = allower(demo, hooks);

  try {
    // Read the pages, chunk by chunk. Cached chunks cost nothing.
    const chunks = chunkPages(start.pages);
    const cache: Record<string, unknown> = { ...(start.review?.chunks ?? {}) };
    const todo = chunks.filter((c) => cache[c.key] === undefined);
    let doneCount = chunks.length - todo.length;
    const progress = async () => updateChart(id, (c) => void (c.read.progress = `Reading the pages: ${doneCount} of ${chunks.length} part${chunks.length === 1 ? "" : "s"} done`));
    if (todo.length) await progress();

    const readOne = async (chunk: Chunk) => {
      const body = { text: chunk.text, schema: CHART_SCHEMA };
      const rec = recorded?.chunks[chunk.key] ?? recorded?.chunks[chunk.pages.join(",")];
      if (await allow()) {
        try {
          const r = await extractChunk(chunk);
          cache[chunk.key] = r.raw;
          calls.push(r.call);
        } catch (err) {
          if (err instanceof SullyError) calls.push(err.call);
          throw err;
        }
      } else if (rec !== undefined) {
        cache[chunk.key] = rec;
        calls.push(recordedCall(chunk.label, body, rec, TEXT_TO_JSON_PATH, demo));
      } else if (state.limited) {
        throw limitError();
      } else {
        // An unread chart looks like a chart with every test missing, so stop here.
        throw new Error("Demo mode only replays the sample patients, so these pages were not read. Add your Sully keys in .env.local to check your own charts.");
      }
      doneCount++;
      await progress();
    };
    let failure: unknown;
    for (let i = 0; i < todo.length; i += PARALLEL_CHUNKS) {
      const results = await Promise.allSettled(todo.slice(i, i + PARALLEL_CHUNKS).map(readOne));
      failure = results.find((r) => r.status === "rejected")?.reason;
      if (failure) break;
    }
    if (todo.length) {
      await updateChart(id, (c) => {
        c.review = { ...(c.review ?? emptyReview()), chunks: { ...cache } };
        c.calls.push(...calls.splice(0));
      });
    }
    if (failure) throw failure;

    // Plain code: pages, documents, facts, then every rule.
    await updateChart(id, (c) => void (c.read.progress = "Checking each rule"));
    const fresh = (await getChart(id))!;
    const built = buildMentions(
      fresh,
      chunks.map((c) => ({ pages: c.pages, raw: cache[c.key] })),
    );
    // The same goes for a chart with no page left to use: "no mammogram in the chart" would be true and useless.
    if (!built.sources.length)
      throw new Error("No page in this chart could be used. Every page is about another patient or could not be read. Check the patient name and date of birth, then try again.");
    const { gaps, flags } = buildGaps(built, fresh);

    // Keep a person's decision only while the answer it was made on still stands.
    const kept = new Map((fresh.review?.gaps ?? []).map((g) => [g.rule, g]));
    let changed = false;
    for (const g of gaps) {
      const old = kept.get(g.rule);
      if (old && (old.status !== g.status || old.why !== g.why)) changed = true;
      if (old?.decision && old.status === g.status && old.why === g.why) {
        g.decision = old.decision;
        g.tracking = old.tracking;
      }
    }

    // M1: one line per open gap for the care team, one per due gap for the patient.
    const team = gaps.filter((g) => g.status === "due" || g.status === "look");
    const patient = gaps.filter((g) => g.status === "due");
    let notes: Review["notes"] = [];
    let messages: Review["messages"] = [];
    const dropped: Review["dropped"] = [];
    let checks: Review["checks"] = [];
    let issues: Issue[] = [];
    let attempts = 0;
    let source: unknown;
    let linesKey: string | undefined;
    if (team.length) {
      await updateChart(id, (c) => void (c.read.progress = `Writing lines for ${team.length} gap${team.length === 1 ? "" : "s"}`));
      const ask: ChatMessage[] = [
        { role: "system", content: systemPrompt() },
        { role: "user", content: linesMessage(fresh, team, patient, flags, built.mentions) },
      ];
      linesKey = hashText(ask.map((m) => m.content).join("\n"));
      const replay = recorded?.lines?.[linesKey];
      const input = { team, patient, flags, mentions: built.mentions, reviewDate: fresh.reviewDate };
      const evaluate = (raw: unknown) => {
        const v = validateLines(raw, team, patient);
        return { ...v, issues: runChecks({ ...v, ...input }).issues };
      };
      let raw: unknown;
      if (await allow()) {
        const first = await callLines(ask, "Write the gap lines");
        calls.push(first.call);
        raw = first.raw;
        attempts = 1;
        const fixable = rewritableIssues(evaluate(raw).issues);
        if (fixable.length && (await allow())) {
          const again = await callLines([...ask, { role: "assistant", content: JSON.stringify(raw) }, { role: "user", content: rewriteMessage(fixable) }], "Rewrite the gap lines");
          calls.push(again.call);
          raw = again.raw;
          attempts = 2;
        }
      } else if (replay !== undefined) {
        raw = replay;
        calls.push(recordedCall("Write the gap lines", linesRequest(ask), { choices: [{ message: { content: JSON.stringify(replay) } }] }, undefined, demo));
      } else if (state.limited) {
        throw limitError();
      }
      const r = raw !== undefined ? evaluate(raw) : { notes: [], messages: [], issues: [] as Issue[] };
      // The last pass: a line that still fails a check is replaced by plain code's own line.
      const bad = (part: "note" | "message", gap: string) => r.issues.filter((i) => i.part === part && i.gap === gap);
      const keep = (part: "note" | "message", list: Review["notes"], g: Gap, own: () => Review["notes"][number]) => {
        const line = list.find((x) => x.gap === g.id);
        const why = bad(part, g.id);
        if (line && !why.length) return line;
        if (line) dropped.push({ text: line.text, why: why.map((i) => i.text).join(" ") });
        return own();
      };
      notes = team.map((g) => keep("note", r.notes, g, () => fallbackNote(g)));
      messages = patient.map((g) => keep("message", r.messages, g, () => fallbackPatientLine(g, flags, built.mentions, fresh.reviewDate)));
      checks = runChecks({ notes, messages, ...input }).checks;
      issues = r.issues;
      source = raw;
    }

    const review: Review = {
      sources: built.sources,
      mentions: built.mentions,
      gaps,
      flags,
      notes,
      messages,
      dropped,
      checks,
      issues,
      attempts,
      source,
      linesKey,
      chunks: pruneCache(cache, chunks),
      key: chartKey(chunks),
      at: new Date().toISOString(),
    };
    const counts = Object.fromEntries((["due", "look", "declined", "up_to_date", "not_applicable"] as GapStatus[]).map((st) => [st, gaps.filter((g) => g.status === st).length])) as Record<
      GapStatus,
      number
    >;
    return await updateChart(id, (c) => {
      c.pages = built.pages;
      c.review = review;
      if (c.signed && (changed || fresh.review?.key !== review.key)) c.signed = undefined;
      c.read = {
        status: "done",
        startedAt: c.read.startedAt,
        finishedAt: new Date().toISOString(),
        result: {
          documents: built.sources.length,
          counts,
          flags: flags.length,
          usable: built.pages.filter((p) => p.status === "ok").length,
          excluded: built.pages.filter((p) => p.status !== "ok").length,
        },
      };
      c.calls.push(...calls.splice(0));
    });
  } catch (err) {
    return await updateChart(id, (c) => {
      c.read = { ...c.read, status: "error", finishedAt: new Date().toISOString(), progress: undefined, error: toAppError(err) };
      c.calls.push(...calls.splice(0));
      if (err instanceof SullyError && !c.calls.some((x) => x.id === err.call.id)) c.calls.push(err.call);
    });
  }
}

/** Saves a person's decision on one gap. Any change needs a new signature. */
export async function setDecision(id: string, gapId: string, decision: Omit<Decision, "at"> | null): Promise<Chart | undefined> {
  return updateChart(id, (c) => {
    const g = c.review?.gaps.find((x) => x.id === gapId);
    if (!g) return;
    if (decision) g.decision = { ...decision, at: new Date().toISOString() };
    else delete g.decision;
    if (decision?.action !== "confirm") delete g.tracking;
    else g.tracking ??= { state: "to_do", at: new Date().toISOString(), by: decision.by };
    c.signed = undefined;
  });
}

/** Moves a confirmed gap along: to do, contacted, scheduled, done. Does not need a new signature. */
export async function setTracking(id: string, gapId: string, state: Tracking, by: string): Promise<Chart | undefined> {
  return updateChart(id, (c) => {
    const g = c.review?.gaps.find((x) => x.id === gapId);
    if (g?.decision?.action === "confirm") g.tracking = { state, at: new Date().toISOString(), by };
  });
}

export async function signReview(id: string, by: string): Promise<Chart | undefined> {
  return updateChart(id, (c) => {
    if (c.review) c.signed = { by, at: new Date().toISOString() };
  });
}

function emptyReview(): Review {
  return { sources: [], mentions: [], gaps: [], flags: [], notes: [], messages: [], dropped: [], checks: [], issues: [], attempts: 0, chunks: {}, key: "", at: "" };
}

function recordedCall(label: string, body: unknown, response: unknown, path: string | undefined, demo: boolean): ApiCall {
  const call = demoCall(`${label}${demo ? "" : " (recorded)"}`, body, response, path);
  call.note = demo ? "Demo mode: this request was not sent. The response is a recorded live run." : "Today's live limit is used up, so this is a recorded live run. The request was not sent.";
  return call;
}
function limitError() {
  return new Error("Today's live limit for this demo is used up. Try a sample patient, which replays a recorded run, or come back tomorrow.");
}
function pruneCache(cache: Record<string, unknown>, chunks: Chunk[]): Record<string, unknown> {
  return Object.fromEntries(chunks.filter((c) => cache[c.key] !== undefined).map((c) => [c.key, cache[c.key]]));
}
