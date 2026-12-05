import { api } from "../api/client.ts";
import { addStopRequest, type Candidate, candidatePlans } from "../core/addStop.ts";
import { daysBetween } from "../core/dates.ts";
import type { DriveTable, DriveTimeProvider } from "../core/drive.ts";
import { prettyDate } from "../core/format.ts";
import type { Rejection, SuggestedStop } from "../core/suggestLoop.ts";
import type { Trip } from "../core/types.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";

export function renderAddStop(opts: {
  trip: Trip;
  currentEnd?: string;
  provider: DriveTimeProvider;
  onAdd: (trip: Trip, stop: SuggestedStop) => void;
}): HTMLElement {
  let trip = opts.trip;
  let table: DriveTable | undefined;
  let remaining: SuggestedStop[] = [];
  let rejected: Rejection[] = [];
  const added: string[] = [];

  const interests = h("textarea", {
    rows: 2,
    placeholder: "a hot spring, a good barbecue town, somewhere to hike",
    "data-testid": "add-stop-interests",
  });
  const button = h(
    "button",
    { class: "primary ai", "data-testid": "add-stop-go" },
    icon.ai(),
    "suggest stops",
  );
  const status = h("div", { class: "suggest-status", "data-testid": "add-stop-status" });
  const list = h("ul", { class: "candidates" });

  const outcome = (c: Candidate, endBefore?: string) => {
    const errors = c.plan.issues.filter((i) => i.level === "error");
    const end = c.plan.schedule?.endDate;
    const extra = end && endBefore ? daysBetween(endBefore, end) : 0;
    const days = extra > 0 ? `+${extra} day${extra > 1 ? "s" : ""}, ` : "";
    if (errors.length) return h("div", { class: "rejected small" }, `${days}${errors[0]?.message}`);
    return h(
      "div",
      { class: "good small" },
      `${days}still fits, ends ${end ? prettyDate(end) : "?"}`,
    );
  };

  const render = () => {
    if (!table) return;
    const endBefore = trip.stops.length === opts.trip.stops.length ? opts.currentEnd : undefined;
    list.replaceChildren(
      ...added.map((name) => h("li", { class: "muted" }, `${name} · added`)),
      ...candidatePlans(trip, remaining, table).map((c) =>
        h(
          "li",
          { "data-testid": "candidate" },
          h(
            "div",
            { class: "stops-head" },
            h("span", {}, h("strong", {}, `${c.stop.name}, ${c.stop.state}`), ` · ${c.stop.days}d`),
            h(
              "button",
              {
                "data-testid": "candidate-add",
                onclick: () => {
                  trip = c.trip;
                  added.push(c.stop.name);
                  remaining = remaining.filter((s) => s !== c.stop);
                  opts.onAdd(trip, c.stop);
                  render();
                },
              },
              icon.new(),
              "add",
            ),
          ),
          h("div", { class: "reason small" }, c.stop.reason),
          outcome(c, endBefore),
        ),
      ),
      ...rejected.map((r) => h("li", { class: "rejected small" }, `${r.name} · ${r.why}`)),
    );
  };

  button.addEventListener("click", async () => {
    if (!interests.value.trim()) {
      status.replaceChildren(h("span", { class: "rejected" }, "Say what kind of stop you want."));
      return;
    }
    button.disabled = true;
    status.replaceChildren(h("span", { class: "spinner" }), "asking for stops...");
    try {
      const res = await api.suggest(addStopRequest(trip, interests.value.trim(), opts.currentEnd));
      const places = [trip.start, ...trip.stops.map((s) => s.place), trip.end];
      table = await opts.provider.table([...places, ...res.accepted.map((s) => s.place)]);
      remaining = res.accepted;
      rejected = res.rejected;
      const notice = table.notice ? ` ${table.notice}` : "";
      status.replaceChildren(
        res.accepted.length
          ? `Each result shows what happens if you add it.${notice}`
          : "None of the suggestions could be used. Try different words.",
      );
      render();
    } catch (e) {
      status.replaceChildren(h("span", { class: "rejected" }, (e as Error).message));
    } finally {
      button.disabled = false;
    }
  });

  return h(
    "div",
    { class: "suggest", "data-testid": "add-stop" },
    h("label", { class: "field" }, h("span", {}, "what kind of stop"), interests),
    button,
    status,
    list,
  );
}
