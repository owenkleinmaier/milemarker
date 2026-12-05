import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { FixedMatrixProvider, StraightLineProvider } from "../src/core/drive.ts";
import { hours, money } from "../src/core/format.ts";
import { importTrip } from "../src/core/io.ts";
import { planTrip } from "../src/core/plan.ts";
import type { Trip } from "../src/core/types.ts";

const load = (name: string): Trip =>
  importTrip(
    readFileSync(new URL(`../../examples/${name}.milemarker.json`, import.meta.url), "utf8"),
  );

const worked = new FixedMatrixProvider({ "Start>A": 2.5, "A>B": 5, "B>C": 10, "C>End": 22 });

function summary(trip: Trip, table = new StraightLineProvider()) {
  const plan = planTrip(trip, table);
  return {
    order: plan.stops.map((s) => s.place.name),
    days: (plan.schedule?.days ?? []).map((d) => {
      const stop =
        d.stopIndex === undefined ? "" : ` ${plan.stops[d.stopIndex]?.place.name} ${d.stopDay}`;
      const drives = d.drives
        .map((x) => `${x.from.name}>${x.to.name} ${hours(x.hours)}`)
        .join(", ");
      return `${d.date} ${d.kind}${stop}${drives ? ` [${drives}]` : ""}`;
    }),
    budget: plan.budget && {
      gas: money(plan.budget.gas),
      lodging: money(plan.budget.lodging),
      food: money(plan.budget.food),
      total: money(plan.budget.total),
    },
    issues: plan.issues.map(
      (i) => `${i.level} ${i.code}${i.dayDate ? ` @${i.dayDate}` : ""}: ${i.message}`,
    ),
  };
}

describe("fixture trips", () => {
  test("worked example", () => expect(summary(load("worked-example"), worked)).toMatchSnapshot());
  test("pacific coast parks", () => expect(summary(load("pacific-coast"))).toMatchSnapshot());
  test("texas loop", () => expect(summary(load("texas-loop"))).toMatchSnapshot());
  test("impossible trip", () => expect(summary(load("impossible"))).toMatchSnapshot());
});
