import "./theme.css";
import "./app.css";
import { type DriveTable, StraightLineProvider } from "../core/drive.ts";
import { prettyDate } from "../core/format.ts";
import { exportFileName, exportTrip, importTrip } from "../core/io.ts";
import { type Plan, planTrip } from "../core/plan.ts";
import { h } from "./dom.ts";
import { renderEditor } from "./editor.ts";
import { createMap, type TripMap } from "./map.ts";
import { type Draft, emptyDraft, fromTrip, loadDraft, saveDraft, toTrip } from "./state.ts";
import { renderBudget, renderCalendar, renderDayList, renderIssues } from "./views.ts";

type Tab = "days" | "calendar" | "map" | "budget";

const state = {
  draft: loadDraft(),
  table: new StraightLineProvider() as DriveTable,
  livePrices: undefined as Record<string, number> | undefined,
  tab: "days" as Tab,
  plan: null as Plan | null,
  notice: "",
};

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("missing #app");

const editorPane = h("aside", { class: "editor-pane" });
const summary = h("div", { class: "summary", "data-testid": "summary" });
const tabBar = h("nav", { class: "tabs" });
const output = h("div", { class: "output" });
const mapBox = h("div", { class: "map", "data-testid": "map" });
const flash = h("div", { class: "flash", "data-testid": "flash" });
let tripMap: TripMap | undefined;

function setFlash(message: string) {
  flash.textContent = message;
  flash.hidden = message === "";
}

function exportCurrent() {
  const trip = toTrip(state.draft);
  if (!trip) return setFlash("Pick a start and end before exporting.");
  const url = URL.createObjectURL(new Blob([exportTrip(trip)], { type: "application/json" }));
  const a = h("a", { href: url, download: exportFileName(trip) });
  a.click();
  URL.revokeObjectURL(url);
}

const fileInput = h("input", {
  type: "file",
  accept: ".json",
  hidden: true,
  "data-testid": "import-file",
});
fileInput.addEventListener("change", async () => {
  const file = fileInput.files?.[0];
  if (!file) return;
  try {
    loadTrip(fromTrip(importTrip(await file.text())));
    setFlash(`Imported ${file.name}`);
  } catch (e) {
    setFlash(`Import failed: ${(e as Error).message}`);
  }
  fileInput.value = "";
});

function loadTrip(draft: Draft) {
  state.draft = draft;
  renderEditorPane();
  replan();
}

const header = h(
  "header",
  { class: "top" },
  h("h1", {}, "milemarker"),
  h(
    "div",
    { class: "actions" },
    h("button", { "data-testid": "new", onclick: () => loadTrip(emptyDraft()) }, "new"),
    h("button", { "data-testid": "import", onclick: () => fileInput.click() }, "import"),
    h("button", { "data-testid": "export", onclick: exportCurrent }, "export"),
    fileInput,
  ),
);

app.append(
  header,
  flash,
  h(
    "main",
    { class: "layout" },
    editorPane,
    h("section", { class: "results" }, summary, tabBar, output, mapBox),
  ),
);
setFlash("");

function renderEditorPane() {
  editorPane.replaceChildren(
    renderEditor(state.draft, {
      changed: replan,
      restructured: () => {
        renderEditorPane();
        replan();
      },
    }),
  );
}

function renderTabs() {
  const tabs: Tab[] = ["days", "calendar", "map", "budget"];
  tabBar.replaceChildren(
    ...tabs.map((t) =>
      h(
        "button",
        {
          class: t === state.tab ? "tab active" : "tab",
          "data-testid": `tab-${t}`,
          onclick: () => {
            state.tab = t;
            renderOutput();
          },
        },
        t,
      ),
    ),
  );
}

function renderSummary(plan: Plan | null) {
  const days = plan?.schedule?.days ?? [];
  const errors = plan?.issues.filter((i) => i.level === "error").length ?? 0;
  const last = days.at(-1);
  summary.replaceChildren(
    ...(plan && last
      ? [
          h("span", {}, h("span", { class: "num" }, days.length), " days"),
          h("span", {}, "ends ", h("span", { class: "num" }, prettyDate(last.date))),
          plan.budget
            ? h(
                "span",
                {},
                h(
                  "span",
                  { class: "num" },
                  `$${Math.round(plan.budget.total).toLocaleString("en-US")}`,
                ),
              )
            : null,
          h(
            "span",
            { class: errors ? "bad" : "good" },
            errors ? `${errors} error${errors > 1 ? "s" : ""}` : "fits",
          ),
        ].filter((x) => x !== null)
      : [h("span", { class: "muted" }, "Pick a start and an end to see a plan.")]),
  );
}

function renderOutput() {
  renderTabs();
  const plan = state.plan;
  mapBox.hidden = state.tab !== "map";
  if (!plan) return output.replaceChildren();
  if (state.tab === "map") {
    output.replaceChildren();
    showMap(plan);
    return;
  }
  const view = { days: renderDayList, calendar: renderCalendar, budget: renderBudget }[state.tab];
  output.replaceChildren(
    ...(state.tab !== "days" && plan.issues.length
      ? [renderIssues(plan.issues.filter((i) => i.level === "error"))]
      : []),
    view(plan),
  );
}

function showMap(plan: Plan) {
  const trip = toTrip(state.draft);
  if (!trip) return;
  tripMap ??= createMap(mapBox);
  tripMap.resize();
  tripMap.show(
    trip.start,
    plan.stops.map((s) => s.place),
    trip.end,
  );
}

function replan() {
  saveDraft(state.draft);
  const trip = toTrip(state.draft);
  state.plan = trip ? planTrip(trip, state.table, state.livePrices) : null;
  renderSummary(state.plan);
  renderOutput();
}

renderEditorPane();
replan();
