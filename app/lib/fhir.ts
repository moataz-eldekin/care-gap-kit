/**
 * The open gaps as a FHIR R4 Bundle: one Patient, one DetectedIssue per gap a person confirmed
 * (code CAREGAP, the one HL7's Da Vinci guide uses for gaps in care), and one draft ServiceRequest
 * per confirmed test that is due. This is plain R4, not a Da Vinci DEQM report.
 * Plain code, no Sully call. Nothing is sent anywhere: the file is for your EHR.
 */
import { ruleFor, rules, testName } from "./rules";
import { standing } from "./status";
import type { Chart, Gap } from "./types";

export function toFhirBundle(chart: Chart) {
  const r = chart.review!;
  const byId = new Map(r.mentions.map((m) => [m.id, m]));
  const patientRef = `urn:uuid:${uuid(chart.id, 0)}`;
  const subject = { reference: patientRef, display: chart.patient.name };
  const sex = chart.patient.sex?.toLowerCase();
  let n = 0;
  const open = r.gaps.filter((g) => standing(g) === "open");
  const entry: Array<{ fullUrl: string; resource: Record<string, unknown> }> = [
    { fullUrl: patientRef, resource: { resourceType: "Patient", name: [{ text: chart.patient.name }], birthDate: chart.patient.dob, gender: sex === "female" || sex === "male" ? sex : undefined } },
  ];
  for (const g of open) {
    const rule = ruleFor(g.rule);
    const quotes = g.mentions.map((id) => byId.get(id)).filter((m) => m?.quote && m.found);
    const issueUrl = `urn:uuid:${uuid(chart.id, ++n)}`;
    entry.push({
      fullUrl: issueUrl,
      resource: {
        resourceType: "DetectedIssue",
        status: chart.signed ? "final" : "preliminary",
        code: { coding: [{ system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "CAREGAP", display: "Caregap" }], text: g.name },
        patient: subject,
        identifiedDateTime: chart.reviewDate,
        detail: [g.why, g.decision?.note ? `Note: ${g.decision.note}` : null, ...quotes.map((m) => `Page ${m!.page}: "${m!.quote}"`)].filter(Boolean).join("\n"),
        reference: rule.source.url,
      },
    });
    if (g.status === "look") continue;
    for (const order of ordersFor(g)) {
      entry.push({
        fullUrl: `urn:uuid:${uuid(chart.id, ++n)}`,
        resource: {
          resourceType: "ServiceRequest",
          status: "draft",
          intent: "proposal",
          code: { coding: order.coding ? [order.coding] : undefined, text: order.text },
          subject,
          authoredOn: chart.reviewDate,
          reasonReference: [{ reference: issueUrl, display: g.name }],
        },
      });
    }
  }
  return { resourceType: "Bundle", type: "collection", timestamp: new Date().toISOString(), entry };
}

/** One draft order per test. When the rule leaves a choice (colonoscopy or stool test), the order names the choice and has no code. */
function ordersFor(g: Gap) {
  const rule = ruleFor(g.rule);
  const keys = rule.needsAll ? (g.missing.length ? g.missing : rule.counts.map((c) => c.test)) : g.again ? [g.again] : rule.counts.length === 1 ? [rule.counts[0].test] : null;
  return keys ? keys.map((k) => ({ text: testName(k), coding: rules().tests[k].code })) : [{ text: `${rule.name}: ${rule.offer}`, coding: undefined }];
}

/** A stable UUID per chart and entry, so an export made twice gives the same ids. */
function uuid(id: string, n: number): string {
  return `${id.slice(0, 24)}${((parseInt(id.slice(24), 16) + n) % 2 ** 48).toString(16).padStart(12, "0")}`;
}
