/** The worklist across patients as CSV. A cell that starts with = + - @ gets a quote mark in front, so a spreadsheet never runs it. */
import { DECISION_LABELS, STATUS_WORDS, TRACKING_LABELS } from "./labels";
import { standing } from "./status";
import type { Chart } from "./types";

const cell = (v: string) => `"${(/^[=+\-@\t\r]/.test(v) ? `'${v}` : v).replace(/"/g, '""')}"`;

export function worklistCsv(charts: Chart[]): string {
  const rows = [["Patient", "Date of birth", "Gap", "App's answer", "Why", "Decision", "Where it is", "Reviewed for", "Signed"]];
  for (const c of charts) {
    for (const g of c.review?.gaps ?? []) {
      if (!["open", "undecided"].includes(standing(g))) continue;
      rows.push([
        c.patient.name,
        c.patient.dob ?? "",
        g.name,
        STATUS_WORDS[g.status],
        g.why,
        g.decision ? DECISION_LABELS[g.decision.action] : "Not decided",
        g.tracking ? TRACKING_LABELS[g.tracking.state] : "",
        c.reviewDate,
        c.signed ? c.signed.by : "No",
      ]);
    }
  }
  return rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
