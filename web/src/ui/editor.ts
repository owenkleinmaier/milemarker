import type { Stop } from "../core/types.ts";
import { h, optionalNumber, optionalText } from "./dom.ts";
import { icon } from "./icons.ts";
import { placePicker } from "./placePicker.ts";
import { type Draft, newId } from "./state.ts";

export type EditorActions = {
  changed: () => void;
  restructured: () => void;
  suggestStop: () => void;
};

type Attrs = Record<string, string | number>;

function field(label: string, input: HTMLElement): HTMLElement {
  return h("label", { class: "field" }, h("span", {}, label), input);
}

export function renderEditor(draft: Draft, actions: EditorActions): HTMLElement {
  const { changed, restructured } = actions;

  const num = (
    value: number | undefined,
    set: (n: number | undefined) => void,
    attrs: Attrs = {},
  ) => {
    const input = h("input", { type: "number", value: value ?? "", step: "any", ...attrs });
    input.addEventListener("input", () => {
      set(optionalNumber(input.value));
      changed();
    });
    return input;
  };

  const date = (
    value: string | undefined,
    set: (s: string | undefined) => void,
    attrs: Attrs = {},
  ) => {
    const input = h("input", { type: "date", value: value ?? "", ...attrs });
    input.addEventListener("input", () => {
      set(optionalText(input.value));
      changed();
    });
    return input;
  };

  const text = (value: string, set: (s: string) => void, attrs: Attrs = {}) => {
    const input = h("input", { type: "text", value, ...attrs });
    input.addEventListener("input", () => {
      set(input.value);
      changed();
    });
    return input;
  };

  const check = (label: string, checked: boolean, set: (on: boolean) => void, testId: string) =>
    h(
      "label",
      { class: "check" },
      h("input", {
        type: "checkbox",
        checked,
        "data-testid": testId,
        onchange: (e) => {
          set((e.target as HTMLInputElement).checked);
          restructured();
        },
      }),
      label,
    );

  const { rules, costs } = draft;

  const tripCard = h(
    "section",
    { class: "card" },
    h("h2", {}, "trip"),
    field(
      "name",
      text(
        draft.name,
        (v) => {
          draft.name = v;
        },
        { "data-testid": "trip-name" },
      ),
    ),
    h(
      "div",
      { class: "row" },
      field(
        "start date",
        date(
          draft.startDate,
          (v) => {
            draft.startDate = v ?? "";
          },
          { "data-testid": "start-date" },
        ),
      ),
      field(
        "arrive by",
        date(
          draft.arriveBy,
          (v) => {
            draft.arriveBy = v;
          },
          { "data-testid": "arrive-by" },
        ),
      ),
    ),
    placePicker({
      label: "start",
      testId: "start-place",
      ...(draft.start ? { value: draft.start } : {}),
      onPick: (p) => {
        draft.start = p;
        changed();
      },
    }),
    check(
      "end where I start",
      draft.loop,
      (on) => {
        draft.loop = on;
      },
      "loop",
    ),
    draft.loop
      ? null
      : placePicker({
          label: "end",
          testId: "end-place",
          ...(draft.end ? { value: draft.end } : {}),
          onPick: (p) => {
            draft.end = p;
            changed();
          },
        }),
  );

  const gasField =
    costs.gasPrice === "live"
      ? field("gas $/gal", h("input", { type: "text", value: "live, by state", disabled: true }))
      : field(
          "gas $/gal",
          num(
            costs.gasPrice,
            (n) => {
              costs.gasPrice = n ?? 0;
            },
            { min: 0 },
          ),
        );

  const rulesCard = h(
    "section",
    { class: "card" },
    h("h2", {}, "rules + costs"),
    h(
      "div",
      { class: "row" },
      field(
        "max drive h/day",
        num(
          rules.maxDriveHoursPerDay,
          (n) => {
            rules.maxDriveHoursPerDay = n ?? 0;
          },
          { min: 1, "data-testid": "max-drive" },
        ),
      ),
      field(
        "short hop h",
        num(
          rules.shortHopHours,
          (n) => {
            rules.shortHopHours = n ?? 0;
          },
          { min: 0 },
        ),
      ),
    ),
    h(
      "div",
      { class: "row" },
      field(
        "budget $",
        num(
          draft.budget,
          (n) => {
            draft.budget = n;
          },
          { min: 0, "data-testid": "budget-input" },
        ),
      ),
      field(
        "mpg",
        num(
          costs.mpg,
          (n) => {
            costs.mpg = n ?? 0;
          },
          { min: 1 },
        ),
      ),
    ),
    h(
      "div",
      { class: "row" },
      field(
        "lodging $/night",
        num(
          costs.lodgingPerNight,
          (n) => {
            costs.lodgingPerNight = n ?? 0;
          },
          { min: 0 },
        ),
      ),
      field(
        "food $/day",
        num(
          costs.foodPerDay,
          (n) => {
            costs.foodPerDay = n ?? 0;
          },
          { min: 0 },
        ),
      ),
    ),
    h(
      "div",
      { class: "row" },
      gasField,
      check(
        "live gas prices",
        costs.gasPrice === "live",
        (on) => {
          costs.gasPrice = on ? "live" : 3.5;
        },
        "live-gas",
      ),
    ),
  );

  const move = (i: number, by: number) => {
    const [a, b] = [draft.stops[i], draft.stops[i + by]];
    if (!a || !b) return;
    draft.stops[i] = b;
    draft.stops[i + by] = a;
    restructured();
  };

  const remove = (i: number) => {
    draft.stops.splice(i, 1);
    restructured();
  };

  const stopCard = (stop: Stop, i: number) =>
    h(
      "li",
      { class: "stop", "data-testid": "stop" },
      h(
        "div",
        { class: "stop-head" },
        h("span", { class: "num" }, i + 1),
        h("strong", {}, `${stop.place.name}, ${stop.place.state}`),
        stop.suggested
          ? h(
              "span",
              { class: "ai-mark", title: "suggested by AI", "data-testid": "ai-mark" },
              icon.ai(13),
            )
          : null,
        h(
          "span",
          { class: "stop-tools" },
          h(
            "button",
            {
              title: "move up",
              "aria-label": "move up",
              disabled: i === 0,
              onclick: () => move(i, -1),
            },
            icon.up(13),
          ),
          h(
            "button",
            {
              title: "move down",
              "aria-label": "move down",
              disabled: i === draft.stops.length - 1,
              onclick: () => move(i, 1),
            },
            icon.down(13),
          ),
          h(
            "button",
            { title: "remove", "aria-label": "remove", onclick: () => remove(i) },
            icon.close(13),
          ),
        ),
      ),
      h(
        "div",
        { class: "row" },
        field(
          "days",
          num(
            stop.days,
            (n) => {
              stop.days = n ?? 0;
            },
            { min: 1, step: 1, "data-testid": "stop-days" },
          ),
        ),
        field(
          "lodging $",
          num(
            stop.lodgingPerNight,
            (n) => {
              stop.lodgingPerNight = n;
            },
            { min: 0, placeholder: "default" },
          ),
        ),
      ),
      h(
        "details",
        { open: Boolean(stop.earliest || stop.latest || stop.note) },
        h("summary", { class: "muted small" }, "date window + note"),
        h(
          "div",
          { class: "row" },
          field(
            "earliest",
            date(stop.earliest, (v) => {
              stop.earliest = v;
            }),
          ),
          field(
            "latest",
            date(stop.latest, (v) => {
              stop.latest = v;
            }),
          ),
        ),
        field(
          "note",
          text(stop.note ?? "", (v) => {
            stop.note = optionalText(v);
          }),
        ),
      ),
    );

  const modeButton = (mode: Draft["orderMode"]) =>
    h(
      "button",
      {
        class: draft.orderMode === mode ? "toggle active" : "toggle",
        "data-testid": `order-${mode}`,
        onclick: () => {
          draft.orderMode = mode;
          restructured();
        },
      },
      mode,
    );

  const ready = Boolean(draft.start && (draft.loop || draft.end));
  const stopsCard = h(
    "section",
    { class: "card" },
    h(
      "div",
      { class: "stops-head" },
      h("h2", {}, "stops"),
      h("div", { class: "toggles" }, modeButton("manual"), modeButton("optimized")),
    ),
    draft.orderMode === "optimized"
      ? h(
          "p",
          { class: "muted small" },
          "Optimized order ignores date windows. Any window it breaks shows up as a warning.",
        )
      : null,
    h("ol", { class: "stops" }, draft.stops.map(stopCard)),
    placePicker({
      label: "add a stop",
      testId: "add-stop",
      onPick: (place) => {
        draft.stops.push({ id: newId(), place, days: 1 });
        restructured();
      },
    }),
    h(
      "button",
      {
        "data-testid": "suggest-stop",
        disabled: !ready,
        title: ready ? undefined : "Pick a start and an end first",
        onclick: actions.suggestStop,
      },
      icon.ai(),
      "suggest a stop",
    ),
  );

  return h("div", { class: "editor" }, tripCard, rulesCard, stopsCard);
}
