/**
 * Plain code: what a written date can mean, as the earliest and latest day.
 *
 *   "04/14/2021", "April 14, 2021"     that day
 *   "03/2019", "March 2019"            the whole month
 *   "2019", "in 2019 or 2020"          the whole year, or both
 *   "5 years ago", "about 6 months ago" counted back from the page's date, with room for rounding
 *   "last year", "last month"          the calendar year or month before the page's date
 *   "age 50", "at 50"                  the year the patient was 50
 *   "this visit", "today"              the page's date
 *
 * A date that can mean several days is never rounded to the convenient one: if the answer depends on
 * which day it was, the gap goes to a person (lib/gaps.ts).
 */
import { addDays } from "./dates";
import type { When } from "./types";

export type Unit = "d" | "w" | "m" | "y";
const UNIT: Record<string, Unit> = { day: "d", days: "d", week: "w", weeks: "w", wk: "w", wks: "w", month: "m", months: "m", mo: "m", mos: "m", year: "y", years: "y", yr: "y", yrs: "y", y: "y" };
const WORD_NUM: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, "a couple of": 2, "a few": 3 };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MON = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?";
const pad = (n: number) => String(n).padStart(2, "0");

export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (((total % 12) + 12) % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return `${ny}-${pad(nm)}-${pad(Math.min(d, last))}`;
}
export function shift(day: string, n: number, unit: Unit): string {
  return unit === "d" ? addDays(day, n) : unit === "w" ? addDays(day, n * 7) : addMonths(day, unit === "m" ? n : n * 12);
}
const monthEnd = (y: number, m: number) => `${y}-${pad(m)}-${pad(new Date(Date.UTC(y, m, 0)).getUTCDate())}`;
const real = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
const fullYear = (y: string, page: string | null) => {
  if (y.length === 4) return Number(y);
  // "19" is 2019; "98" is 1998: never a year after the page's own.
  const n = 2000 + Number(y);
  return n > Number((page ?? "2099").slice(0, 4)) ? n - 100 : n;
};

/** A length of time: "10 years", "3 to 5 years" (the shorter one), "annually". */
export function parseLength(text: string | null | undefined): { n: number; unit: Unit; text: string } | null {
  if (!text) return null;
  const t = text.toLowerCase().replace(/[–—]/g, "-");
  if (/\b(?:annual(?:ly)?|yearly|every year|once a year|next year)\b/.test(t)) return { n: 1, unit: "y", text: "1 year" };
  const N = "(\\d+(?:\\.\\d+)?|a couple of|a few|an|a|one|two|three|four|five|six|seven|eight|nine|ten|twelve)";
  const U = "(days?|weeks?|wks?|months?|mos?|years?|yrs?|y)";
  const num = (s: string) => (/^\d/.test(s) ? Number(s) : WORD_NUM[s]);
  const m = t.match(new RegExp(`\\b${N}\\s*(?:(?:-|to|or)\\s*${N}\\s*)?[- ]?${U}\\b`));
  if (!m) return null;
  const n = Math.min(...[m[1], m[2]].filter(Boolean).map(num));
  const unit = UNIT[m[3]];
  if (!Number.isFinite(n) || n <= 0 || !unit || n > 1200 || (unit === "y" && n > 100)) return null;
  if (n % 1) return { n: Math.round(n * (unit === "y" ? 12 : unit === "m" ? 30 : 7)), unit: unit === "y" ? "m" : "d", text: `${n} ${m[3]}` };
  const word = { d: "day", w: "week", m: "month", y: "year" }[unit];
  return { n, unit, text: `${n} ${word}${n === 1 ? "" : "s"}` };
}

/** What a written date can mean, or null. `page` is the date of the page it is written on. */
export function parseWhen(text: string | null | undefined, page: string | null, dob?: string | null): When | null {
  if (!text) return null;
  const t = ` ${text.toLowerCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").trim()} `;
  if (/\b(?:today|this visit|at this visit|same day)\b/.test(t)) return page ? { from: page, to: page } : null;

  const found: When[] = [];
  let rest = t;
  const take = (re: RegExp, fn: (...g: string[]) => When | null) => {
    rest = rest.replace(re, (_all, ...g) => {
      const w = fn(...(g as string[]));
      if (w) found.push(w);
      return " ";
    });
  };
  const day = (y: number, m: number, d: number): When | null => (real(y, m, d) ? { from: `${y}-${pad(m)}-${pad(d)}`, to: `${y}-${pad(m)}-${pad(d)}` } : null);
  const month = (y: number, m: number): When | null => (m >= 1 && m <= 12 ? { from: `${y}-${pad(m)}-01`, to: monthEnd(y, m) } : null);
  take(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (y, m, d) => day(+y, +m, +d));
  take(/\b(\d{1,2})[/-](\d{1,2})[/-](\d{4}|\d{2})\b/g, (m, d, y) => day(fullYear(y, page), +m, +d));
  take(new RegExp(`\\b${MON}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "g"), (m, d, y) => day(+y, MONTHS.indexOf(m) + 1, +d));
  take(new RegExp(`\\b(\\d{1,2})\\s+${MON}\\s+(\\d{4})\\b`, "g"), (d, m, y) => day(+y, MONTHS.indexOf(m) + 1, +d));
  take(/\b(\d{4})-(\d{2})\b/g, (y, m) => month(+y, +m));
  take(/\b(\d{1,2})\/(\d{4})\b/g, (m, y) => month(+y, +m));
  take(new RegExp(`\\b${MON}\\s+(?:of\\s+)?(\\d{4})\\b`, "g"), (m, y) => month(+y, MONTHS.indexOf(m) + 1));
  // "6/21" on a page from 2026 is June 2021. "'21" is that year.
  take(/(?<![\d/])(\d{1,2})\/(\d{2})(?![\d/])/g, (m, y) => (+y > 12 || +m > 12 || page ? month(fullYear(y, page), +m) : null));
  take(/(?<=\s)'(\d{2})\b/g, (y) => ({ from: `${fullYear(y, page)}-01-01`, to: `${fullYear(y, page)}-12-31` }));
  take(/\b((?:19|20)\d{2})\b/g, (y) => ({ from: `${y}-01-01`, to: `${y}-12-31` }));
  if (found.length)
    return {
      from: found.map((w) => w.from).sort()[0],
      to: found
        .map((w) => w.to)
        .sort()
        .reverse()[0],
    };

  if (dob) {
    const age = rest.match(/\b(?:at|age|aged|when (?:he|she|they|i) (?:was|were|turned))\s+(?:age\s+)?(\d{2})\b/);
    if (age) return { from: shift(dob, +age[1], "y"), to: addDays(shift(dob, +age[1] + 1, "y"), -1) };
  }
  if (!page) return null;
  const y = Number(page.slice(0, 4));
  if (/\blast year\b/.test(rest)) return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  if (/\bthis year\b/.test(rest)) return { from: `${y}-01-01`, to: page };
  if (/\blast month\b/.test(rest)) {
    const d = addMonths(`${page.slice(0, 7)}-01`, -1);
    return { from: d, to: monthEnd(+d.slice(0, 4), +d.slice(5, 7)) };
  }
  if (/\blast week\b/.test(rest)) return { from: addDays(page, -14), to: page };
  // "last fall": the last one that was over before the page's date, with a month of room.
  const season = rest.match(/\blast (spring|summer|fall|autumn|winter)\b/)?.[1];
  if (season) {
    const start = { spring: 3, summer: 6, fall: 9, autumn: 9, winter: 12 }[season]!;
    let from = `${y}-${pad(start)}-01`;
    while (addMonths(from, 3) > page) from = addMonths(from, -12);
    const to = addDays(addMonths(from, 4), -1);
    return { from, to: to > page ? page : to };
  }
  const lastMonth = rest.match(new RegExp(`\\b(?:last|in|this past)\\s+${MON}\\b`));
  if (lastMonth) {
    const m = MONTHS.indexOf(lastMonth[1]) + 1;
    const ly = m <= Number(page.slice(5, 7)) ? y : y - 1;
    const end = monthEnd(ly, m);
    return { from: `${ly}-${pad(m)}-01`, to: end > page ? page : end };
  }
  const ago = /\b(?:ago|back|prior|earlier)\b/.test(rest) ? parseLength(rest) : null;
  if (ago) {
    const at = shift(page, -ago.n, ago.unit);
    // People round: "5 years ago" is 4.5 to 5.5, "10 years ago" is 9 to 11.
    const slack = ago.unit === "y" ? Math.max(6, Math.round(ago.n * 1.2)) : ago.unit === "m" ? Math.max(1, Math.round(ago.n / 6)) : 0;
    const from = slack ? addMonths(at, -slack) : addDays(at, ago.unit === "w" ? -4 : -1);
    // "More than 5 years ago" has no earliest day: it can be any time before.
    if (/\b(?:over|more than|at least|greater than|>)\s*\W?(?:\d|a |an |one|two|three|four|five|six|seven|eight|nine|ten)/.test(rest)) return { from: addMonths(at, -360), to: at };
    const to = slack ? addMonths(at, slack) : addDays(at, ago.unit === "w" ? 4 : 1);
    return { from, to: to > page ? page : to };
  }
  return null;
}

/** The age on a day. */
export function ageOn(dob: string, day: string): number {
  const years = Number(day.slice(0, 4)) - Number(dob.slice(0, 4));
  return day.slice(5) < dob.slice(5) ? years - 1 : years;
}
