import { api } from "../api/client.ts";
import type { DriveTimeProvider } from "../core/drive.ts";
import { prettyDate } from "../core/format.ts";
import { MAX_ROUNDS, type Round, runSuggest, type SuggestForm } from "../core/suggestLoop.ts";
import type { Place, Trip } from "../core/types.ts";
import { h, optionalNumber } from "./dom.ts";
import { icon } from "./icons.ts";
import { placePicker } from "./placePicker.ts";
import { today } from "./state.ts";
import { renderIssues } from "./views.ts";

type FormState = {
  interests: string;
  start?: Place;
  end?: Place;
  loop: boolean;
  startDate: string;
  endDate: string;
  maxDrive: number;
  budget?: number;
};

export function renderSuggest(opts: {
  provider: () => DriveTimeProvider;
  openInEditor: (trip: Trip) => void;
}): HTMLElement {
  const form: FormState = {
    interests: "",
    loop: false,
    startDate: today(),
    endDate: "",
    maxDrive: 6,
  };
  const status = h("div", { class: "suggest-status", "data-testid": "suggest-status" });
  const roundsBox = h("div", { class: "rounds" });
  const button = h(
    "button",
    { class: "primary ai", "data-testid": "suggest-go" },
    icon.ai(),
    "suggest stops",
  );

  const input = (type: string, value: string, set: (v: string) => void, testId: string) => {
    const el = h("input", { type, value, "data-testid": testId });
    el.addEventListener("input", () => set(el.value));
    return el;
  };
  const field = (label: string, el: HTMLElement) =>
    h("label", { class: "field" }, h("span", {}, label), el);

  const interests = h("textarea", {
    rows: 2,
    placeholder: "national parks, old diners, hot springs",
    "data-testid": "suggest-interests",
  });
  interests.addEventListener("input", () => {
    form.interests = interests.value;
  });

  const endPicker = placePicker({
    label: "end",
    testId: "suggest-end",
    onPick: (p) => {
      form.end = p;
    },
  });
  const loopBox = h("input", { type: "checkbox", "data-testid": "suggest-loop" });
  loopBox.addEventListener("change", () => {
    form.loop = loopBox.checked;
    endPicker.hidden = form.loop;
  });

  const toForm = (): SuggestForm | string => {
    const end = form.loop ? form.start : form.end;
    if (!form.interests.trim()) return "Say what you're into first.";
    if (!form.start || !end) return "Pick a start and an end.";
    if (!form.endDate || form.endDate < form.startDate) return "Pick an end date after the start.";
    if (!(form.maxDrive > 0)) return "Max driving must be more than 0 hours.";
    const out: SuggestForm = {
      interests: form.interests.trim(),
      start: form.start,
      end,
      startDate: form.startDate,
      endDate: form.endDate,
      maxDriveHoursPerDay: form.maxDrive,
    };
    if (form.budget !== undefined) out.budget = form.budget;
    return out;
  };

  const roundView = (r: Round, isBest: boolean, open?: () => void) => {
    const errors = r.plan.issues.filter((i) => i.level === "error");
    const end = r.plan.schedule?.endDate;
    return h(
      "section",
      { class: "card round", "data-testid": "suggest-round" },
      h(
        "div",
        { class: "stops-head" },
        h("h2", {}, `round ${r.round} of ${MAX_ROUNDS}`),
        open
          ? h(
              "button",
              { class: "primary", "data-testid": "open-in-editor", onclick: open },
              "open in editor",
            )
          : null,
      ),
      h(
        "p",
        { class: "muted small" },
        `${r.response.accepted.length} stops, ${r.plan.schedule?.days.length ?? 0} days`,
        end ? `, ends ${prettyDate(end)}` : "",
        errors.length ? ` · ${errors.length} problem${errors.length > 1 ? "s" : ""}` : " · fits",
        isBest && errors.length ? " · closest plan" : "",
      ),
      h(
        "ul",
        {},
        r.response.accepted.map((s) =>
          h(
            "li",
            { "data-testid": "suggest-accepted" },
            h("strong", {}, `${s.name}, ${s.state}`),
            " · ",
            h("span", { class: "num" }, `${s.days}d`),
            h("div", { class: "reason small" }, s.reason),
          ),
        ),
        r.response.rejected.map((s) =>
          h(
            "li",
            { class: "rejected", "data-testid": "suggest-rejected" },
            `${s.name} · `,
            h("span", { class: "small" }, s.why),
          ),
        ),
      ),
      r.plan.issues.length ? renderIssues(r.plan.issues) : null,
    );
  };

  button.addEventListener("click", async () => {
    const req = toForm();
    if (typeof req === "string") {
      status.replaceChildren(h("span", { class: "rejected" }, req));
      return;
    }
    button.disabled = true;
    roundsBox.replaceChildren();
    const working = (n: number) =>
      status.replaceChildren(
        h("span", { class: "spinner" }),
        `asking for stops, round ${n} of ${MAX_ROUNDS}...`,
      );
    working(1);
    try {
      const out = await runSuggest(req, api.suggest, opts.provider(), (r) => {
        roundsBox.append(roundView(r, false));
        if (r.round < MAX_ROUNDS) working(r.round + 1);
      });
      const fits = out.best.plan.issues.every((i) => i.level !== "error");
      status.replaceChildren(
        fits
          ? `Found a plan that fits in ${out.rounds.length} round${out.rounds.length > 1 ? "s" : ""}.`
          : `No round fit after ${MAX_ROUNDS} tries. Showing the closest plan and its problems.`,
      );
      roundsBox.replaceChildren(
        ...out.rounds.map((r) =>
          roundView(
            r,
            r === out.best,
            r === out.best ? () => opts.openInEditor(r.trip) : undefined,
          ),
        ),
      );
    } catch (e) {
      status.replaceChildren(h("span", { class: "rejected" }, (e as Error).message));
    } finally {
      button.disabled = false;
    }
  });

  return h(
    "div",
    { class: "suggest", "data-testid": "suggest" },
    h(
      "section",
      {},
      field("what are you into", interests),
      placePicker({
        label: "start",
        testId: "suggest-start",
        onPick: (p) => {
          form.start = p;
        },
      }),
      h("label", { class: "check" }, loopBox, "end where I start"),
      endPicker,
      h(
        "div",
        { class: "row" },
        field(
          "start date",
          input(
            "date",
            form.startDate,
            (v) => {
              form.startDate = v;
            },
            "suggest-start-date",
          ),
        ),
        field(
          "end date",
          input(
            "date",
            "",
            (v) => {
              form.endDate = v;
            },
            "suggest-end-date",
          ),
        ),
      ),
      h(
        "div",
        { class: "row" },
        field(
          "max drive h/day",
          input(
            "number",
            String(form.maxDrive),
            (v) => {
              form.maxDrive = Number(v);
            },
            "suggest-max-drive",
          ),
        ),
        field(
          "budget $",
          input(
            "number",
            "",
            (v) => {
              form.budget = optionalNumber(v);
            },
            "suggest-budget",
          ),
        ),
      ),
      h(
        "p",
        { class: "muted small" },
        "An LLM proposes stops only. The planner checks every round and sends its errors back, up to 3 rounds.",
      ),
      button,
    ),
    status,
    roundsBox,
  );
}
