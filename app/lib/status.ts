/** Where a gap stands after a person's decision. No Node imports, so the browser can use it. */
import type { Chart, Gap } from "./types";

/** open = act on it; undecided = waiting for a person; closed, declined, not_applicable, fine = nothing to do now. */
export type Standing = "open" | "undecided" | "closed" | "declined" | "not_applicable" | "fine";

export function standing(g: Gap): Standing {
  switch (g.decision?.action) {
    case "confirm":
      return "open";
    case "close":
      return "closed";
    case "declined":
      return "declined";
    case "not_applicable":
      return "not_applicable";
  }
  if (g.status === "due" || g.status === "look") return "undecided";
  return g.status === "up_to_date" ? "fine" : g.status;
}
export const undecided = (c: Pick<Chart, "review">): Gap[] => (c.review?.gaps ?? []).filter((g) => standing(g) === "undecided");

/**
 * The message to the patient. The greeting and the closing are fixed app text; only the lines between
 * are M1's, checked by plain code. Gaps a person closed, marked declined or marked not applicable are
 * left out, and so is every gap that needed a look: a result that needs follow-up is a phone call,
 * not a reminder. Returns null when nothing is left to say.
 */
export function outreach(c: Pick<Chart, "review" | "patient">, clinic: { name: string; phone?: string }): string | null {
  const lines = (c.review?.messages ?? []).filter((m) => {
    const g = c.review!.gaps.find((x) => x.id === m.gap);
    return g && g.status === "due" && ["open", "undecided"].includes(standing(g)) && (g.tracking?.state ?? "to_do") !== "done";
  });
  if (!lines.length) return null;
  const call = clinic.phone ? `call ${clinic.phone}` : "call us";
  return [
    `Hello ${c.patient.name.split(" ")[0]}, this is ${clinic.name}. We looked over your chart.`,
    lines.map((l) => `- ${l.text}`).join("\n"),
    `Already had one of these somewhere else? Tell us where and when, so we can ask for the report. To book, to ask a question, or if you would rather not have one of these, ${call}.`,
  ].join("\n\n");
}
