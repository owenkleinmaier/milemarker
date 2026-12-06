import { plural, prettyDate } from "./format.ts";
import type { Plan } from "./plan.ts";
import type { Trip } from "./types.ts";

export type Summary = {
  facts: string[];
  status?: { text: string; level: "good" | "warning" | "error" };
};

export function tripSummary(trip: Trip, plan: Plan): Summary | null {
  const days = plan.schedule?.days ?? [];
  const last = days.at(-1);
  if (!last) return null;
  const facts = [plural(days.length, "day"), `arrives ${prettyDate(last.date)}`];
  if (plan.budget) facts.push(`est. $${Math.round(plan.budget.total).toLocaleString("en-US")}`);

  const errors = plan.issues.filter((i) => i.level === "error").length;
  const warnings = plan.issues.filter((i) => i.level === "warning").length;
  if (errors) return { facts, status: { text: plural(errors, "error"), level: "error" } };
  if (warnings) return { facts, status: { text: plural(warnings, "warning"), level: "warning" } };
  const fits = [
    trip.budget !== undefined ? "under budget" : "",
    trip.arriveBy ? "on time" : "",
  ].filter(Boolean);
  return fits.length ? { facts, status: { text: fits.join(" · "), level: "good" } } : { facts };
}
