import { addDays, parseDate } from "../core/dates.ts";
import { hours, money, prettyDate, weekdayName } from "../core/format.ts";
import type { Plan } from "../core/plan.ts";
import type { Day } from "../core/schedule.ts";
import type { Issue, Stop } from "../core/types.ts";
import { h } from "./dom.ts";

const STOP_COLORS = ["--sage", "--lime", "--cyan", "--stop-4", "--stop-5", "--stop-6"];

export const stopColor = (stopIndex: number) =>
  `var(${STOP_COLORS[stopIndex % STOP_COLORS.length]})`;

function issueRow(issue: Issue): HTMLElement {
  return h(
    "li",
    { class: `issue ${issue.level}`, "data-testid": `issue-${issue.level}` },
    h("span", { class: "tag" }, issue.level),
    issue.message,
  );
}

export function renderIssues(issues: Issue[]): HTMLElement {
  return h("ul", { class: "issues", "data-testid": "issues" }, issues.map(issueRow));
}

const sameLeg = (a: Day | undefined, b: Day) =>
  a?.kind === "drive" &&
  a.drives[0]?.from === b.drives[0]?.from &&
  a.drives[0]?.to === b.drives[0]?.to;

function drivePart(days: Day[], i: number): [number, number] {
  const day = days[i];
  if (!day) return [1, 1];
  let first = i;
  let last = i;
  while (sameLeg(days[first - 1], day)) first--;
  while (sameLeg(days[last + 1], day)) last++;
  return [i - first + 1, last - first + 1];
}

function dayTitle(days: Day[], i: number, stops: Stop[]): string {
  const day = days[i];
  if (!day) return "";
  if (day.kind === "drive") {
    const d = day.drives[0];
    const [part, parts] = drivePart(days, i);
    const of = parts > 1 ? ` · ${part} of ${parts}` : "";
    return d ? `drive ${d.from.name} → ${d.to.name}${of}` : "drive";
  }
  const stop = stops[day.stopIndex ?? 0];
  return `${stop?.place.name ?? "stop"} · day ${day.stopDay} of ${stop?.days ?? 1}`;
}

function driveLine(day: Day, d: Day["drives"][number]): HTMLElement {
  const label =
    day.kind === "drive"
      ? ""
      : d.to.name === day.drives[0]?.to.name && day.stopDay === 1 && d === day.drives[0]
        ? `short hop from ${d.from.name} · `
        : `then drive to ${d.to.name} · `;
  return h(
    "div",
    { class: "drive muted small" },
    label,
    h("span", { class: "num" }, hours(d.hours)),
    " · ",
    h("span", { class: "num" }, `${Math.round(d.miles)} mi`),
  );
}

export function renderDayList(
  plan: Plan,
  opts: { selected?: number; onSelect?: (i: number) => void } = {},
): HTMLElement {
  const days = plan.schedule?.days ?? [];
  const byDate = new Map<string, Issue[]>();
  for (const issue of plan.issues) {
    if (issue.dayDate) byDate.set(issue.dayDate, [...(byDate.get(issue.dayDate) ?? []), issue]);
  }

  const dayRow = (day: Day, i: number) => {
    const color = day.kind === "drive" ? "var(--peach)" : stopColor(day.stopIndex ?? 0);
    const dayIssues = byDate.get(day.date) ?? [];
    return h(
      "li",
      {
        class: `day ${day.kind}${opts.selected === i ? " selected" : ""}`,
        "data-testid": "day",
        style: `--day-color: ${color}`,
        onclick: opts.onSelect ? () => opts.onSelect?.(i) : undefined,
      },
      h("span", { class: "day-num num" }, i + 1),
      h("span", { class: "day-date" }, `${weekdayName(day.date)} ${prettyDate(day.date)}`),
      h(
        "div",
        { class: "day-body" },
        h("div", { class: "day-title" }, dayTitle(days, i, plan.stops)),
        day.drives.map((d) => driveLine(day, d)),
        dayIssues.length ? renderIssues(dayIssues) : null,
      ),
    );
  };

  return h(
    "div",
    { class: "day-list" },
    plan.issues.length ? renderIssues(plan.issues) : null,
    h("ol", { class: "days", "data-testid": "days" }, days.map(dayRow)),
  );
}

export function renderCalendar(plan: Plan): HTMLElement {
  const days = plan.schedule?.days ?? [];
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return h("p", { class: "muted" }, "No days yet.");

  const byDate = new Map(days.map((d) => [d.date, d]));
  const issueDates = new Set(plan.issues.filter((i) => i.level === "error").map((i) => i.dayDate));
  const months: HTMLElement[] = [];
  let cursor = `${first.date.slice(0, 8)}01`;

  while (cursor <= last.date) {
    const monthKey = cursor.slice(0, 7);
    const lead = new Date(parseDate(cursor)).getUTCDay();
    const cells: HTMLElement[] = Array.from({ length: lead }, () =>
      h("div", { class: "cell empty" }),
    );
    let date = cursor;
    while (date.startsWith(monthKey)) {
      const day = byDate.get(date);
      const color = day
        ? day.kind === "drive"
          ? "var(--peach)"
          : stopColor(day.stopIndex ?? 0)
        : "";
      cells.push(
        h(
          "div",
          {
            class: `cell${day ? ` on ${day.kind}` : ""}${issueDates.has(date) ? " has-error" : ""}`,
            style: color ? `--cell-color: ${color}` : undefined,
            title: day ? dayTitle(days, days.indexOf(day), plan.stops) : undefined,
          },
          h("span", { class: "num" }, Number(date.slice(8))),
          day
            ? h(
                "span",
                { class: "cell-label" },
                day.kind === "drive" ? "drive" : (plan.stops[day.stopIndex ?? 0]?.place.name ?? ""),
              )
            : null,
        ),
      );
      date = addDays(date, 1);
    }
    months.push(
      h(
        "div",
        { class: "month" },
        h(
          "h3",
          {},
          new Date(parseDate(cursor)).toLocaleString("en-US", {
            month: "long",
            year: "numeric",
            timeZone: "UTC",
          }),
        ),
        h(
          "div",
          { class: "grid" },
          ["S", "M", "T", "W", "T", "F", "S"].map((d) => h("div", { class: "wd muted" }, d)),
          cells,
        ),
      ),
    );
    cursor = date;
  }

  const legend = h(
    "div",
    { class: "legend small" },
    plan.stops.map((s, i) =>
      h("span", {}, h("i", { style: `background: ${stopColor(i)}` }), s.place.name),
    ),
    h("span", {}, h("i", { style: "background: var(--peach)" }), "drive"),
  );
  return h("div", { class: "calendar", "data-testid": "calendar" }, legend, months);
}

export function renderBudget(plan: Plan): HTMLElement {
  const b = plan.budget;
  if (!b) return h("p", { class: "muted" }, "Fix the errors above to see a budget.");
  const row = (label: string, value: number, detail = "") =>
    h(
      "tr",
      {},
      h("td", {}, label),
      h("td", { class: "muted small" }, detail),
      h("td", { class: "num right" }, money(value)),
    );
  const miles = b.legs.reduce((sum, l) => sum + l.miles, 0);
  return h(
    "div",
    { class: "budget", "data-testid": "budget" },
    h(
      "table",
      {},
      row("gas", b.gas, `${Math.round(miles)} mi`),
      row("lodging", b.lodging, `${b.nights} nights`),
      row("food", b.food, `${plan.schedule?.days.length ?? 0} days`),
      h(
        "tr",
        { class: "total" },
        h("td", {}, "total"),
        h("td", {}),
        h("td", { class: "num right", "data-testid": "budget-total" }, money(b.total)),
      ),
    ),
    h(
      "table",
      { class: "legs small" },
      b.legs.map((l) =>
        h(
          "tr",
          {},
          h("td", {}, `${l.from.name} → ${l.to.name}`),
          h("td", { class: "num right" }, `${Math.round(l.miles)} mi`),
          h("td", { class: "num right" }, `${money(l.price)}/gal`),
          h("td", { class: "num right" }, money(l.cost)),
        ),
      ),
    ),
  );
}
