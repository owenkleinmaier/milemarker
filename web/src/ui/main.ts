import "./theme.css";
import "./app.css";
import { ApiProvider } from "../api/apiProvider.ts";
import { api } from "../api/client.ts";
import { type DriveTable, type DriveTimeProvider, StraightLineProvider } from "../core/drive.ts";
import { prettyDate } from "../core/format.ts";
import { exportFileName, exportTrip, importTrip } from "../core/io.ts";
import { type Plan, planTrip } from "../core/plan.ts";
import { dayFocus, type LatLon, splitRoute } from "../core/route.ts";
import type { Issue, Place } from "../core/types.ts";
import { renderAddStop } from "./addStop.ts";
import { h, openModal } from "./dom.ts";
import { renderEditor } from "./editor.ts";
import { icon } from "./icons.ts";
import { createMap, type TripMap } from "./map.ts";
import {
  type Draft,
  emptyDraft,
  fromTrip,
  listTrips,
  loadDraft,
  openTrip,
  saveDraft,
  toTrip,
} from "./state.ts";
import { renderSuggest } from "./suggest.ts";
import { renderTrips } from "./trips.ts";
import { renderBudget, renderCalendar, renderDayList, renderIssues } from "./views.ts";

type Tab = "days" | "calendar" | "budget";

const straightLine = new StraightLineProvider();

const state = {
  draft: loadDraft(),
  provider: new ApiProvider((places) => api.matrix(places)) as DriveTimeProvider,
  table: straightLine as DriveTable,
  tableKey: "",
  tableNotice: undefined as Issue | undefined,
  livePrices: undefined as Record<string, number> | undefined,
  gasNotice: undefined as Issue | undefined,
  gasRequested: false,
  routes: new Map<string, LatLon[][] | null>(),
  selectedDay: undefined as number | undefined,
  mapKey: "",
  tab: "days" as Tab,
  plan: null as Plan | null,
};

const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("missing #app");

const editorPane = h("aside", { class: "editor-pane" });
const summary = h("div", { class: "summary", "data-testid": "summary" });
const tabBar = h("nav", { class: "tabs" });
const output = h("div", { class: "output" });
const mapBox = h("div", { class: "map", "data-testid": "map" });
const flash = h("div", { class: "flash", "data-testid": "flash" });
const planView = h(
  "main",
  { class: "layout" },
  editorPane,
  h("section", { class: "results" }, summary, tabBar, output),
);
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
    setFlash("");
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

function showTrips() {
  const close = openModal(
    "trips",
    renderTrips({
      currentId: state.draft.id,
      open: (id) => {
        const draft = openTrip(id);
        close();
        if (draft) loadTrip(draft);
      },
    }),
    "trips-modal",
  );
}

function showSuggest() {
  const close = openModal(
    "suggest a trip",
    renderSuggest({
      provider: () => state.provider,
      openInEditor: (trip) => {
        close();
        loadTrip(fromTrip(trip));
      },
    }),
    "suggest-modal",
    icon.ai(16),
  );
}

function showAddStop() {
  const trip = toTrip(state.draft);
  if (!trip) return;
  openModal(
    "suggest a stop",
    renderAddStop({
      trip,
      currentEnd: state.plan?.schedule?.endDate,
      provider: state.provider,
      onAdd: (next) => {
        state.draft = fromTrip(next);
        renderEditorPane();
        replan();
      },
    }),
    "add-stop-modal",
    icon.ai(16),
  );
}

app.append(
  h(
    "header",
    { class: "top" },
    h("h1", {}, "milemarker"),
    h(
      "div",
      { class: "actions" },
      h("button", { "data-testid": "trips", onclick: showTrips }, icon.trips(), "trips"),
      h(
        "button",
        { class: "primary ai", "data-testid": "suggest", onclick: showSuggest },
        icon.ai(),
        "suggest a trip",
      ),
      h(
        "button",
        { "data-testid": "new", onclick: () => loadTrip(emptyDraft()) },
        icon.new(),
        "new",
      ),
      h(
        "button",
        { "data-testid": "import", onclick: () => fileInput.click() },
        icon.import(),
        "import",
      ),
      h("button", { "data-testid": "export", onclick: exportCurrent }, icon.export(), "export"),
      fileInput,
    ),
  ),
  flash,
  planView,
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
      suggestStop: showAddStop,
    }),
  );
}

function renderTabs() {
  const tabs: Tab[] = ["days", "calendar", "budget"];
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
        icon[t](),
        t,
      ),
    ),
  );
}

function renderSummary(plan: Plan | null) {
  const days = plan?.schedule?.days ?? [];
  const errors = plan?.issues.filter((i) => i.level === "error").length ?? 0;
  const last = days.at(-1);
  if (!plan || !last) {
    summary.replaceChildren(plan ? h("span", { class: "muted" }, "Fix the errors below.") : "");
    return;
  }
  const total = plan.budget ? `$${Math.round(plan.budget.total).toLocaleString("en-US")}` : "";
  summary.replaceChildren(
    h("span", {}, h("span", { class: "num" }, days.length), " days"),
    h("span", {}, "ends ", h("span", { class: "num" }, prettyDate(last.date))),
    total ? h("span", { class: "num" }, total) : "",
    h(
      "span",
      { class: errors ? "bad" : "good" },
      errors ? `${errors} error${errors > 1 ? "s" : ""}` : "fits",
    ),
  );
}

function renderOutput() {
  renderTabs();
  const plan = state.plan;
  tabBar.hidden = !plan;
  if (!plan) return output.replaceChildren(welcome());
  if (state.tab === "days") {
    const days = renderDayList(plan, {
      selected: state.selectedDay,
      onSelect: (i) => {
        state.selectedDay = state.selectedDay === i ? undefined : i;
        renderOutput();
        focusMap(plan);
      },
    });
    output.replaceChildren(h("div", { class: "days-map" }, days, mapBox));
    showMap(plan);
    return;
  }
  const view = { calendar: renderCalendar, budget: renderBudget }[state.tab];
  const pinned = plan.issues.filter((i) => i.level !== "warning");
  output.replaceChildren(...(pinned.length ? [renderIssues(pinned)] : []), view(plan));
}

function welcome() {
  return h(
    "div",
    { class: "welcome", "data-testid": "welcome" },
    icon.route(28),
    h("h2", {}, "where to?"),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { class: "primary ai", onclick: showSuggest },
        icon.ai(),
        "or let AI suggest a trip",
      ),
      listTrips().length
        ? h("button", { onclick: showTrips }, icon.trips(), "open a saved trip")
        : null,
    ),
  );
}

const planPlaces = (plan: Plan): Place[] => {
  const trip = toTrip(state.draft);
  return trip ? [trip.start, ...plan.stops.map((s) => s.place), trip.end] : [];
};

const straightLegs = (places: Place[]): LatLon[][] =>
  places.slice(1).map((p, i) => {
    const prev = places[i] ?? p;
    return [
      [prev.lat, prev.lon],
      [p.lat, p.lon],
    ];
  });

function focusMap(plan: Plan) {
  const day = state.selectedDay === undefined ? undefined : plan.schedule?.days[state.selectedDay];
  tripMap?.zoomTo(day ? dayFocus(day, planPlaces(plan)) : undefined);
}

function showMap(plan: Plan) {
  const places = planPlaces(plan);
  if (places.length < 2) return;
  tripMap ??= createMap(mapBox);
  tripMap.resize();
  const key = placeKey(places);
  if (key !== state.mapKey) {
    state.mapKey = key;
    state.selectedDay = undefined;
    tripMap.zoomTo(undefined);
  }
  const legs = state.routes.get(key);
  tripMap.show(places, legs ?? straightLegs(places));
  if (legs !== undefined) return;
  state.routes.set(key, null);
  api
    .route(places)
    .then(({ geometry, legMiles }) => {
      const split = splitRoute(geometry, legMiles);
      state.routes.set(key, split.length === places.length - 1 ? split : null);
      if (state.tab === "days" && state.plan) showMap(state.plan);
    })
    .catch((e: Error) => setFlash(`${e.message} The map shows straight lines between stops.`));
}

async function loadGasPrices() {
  state.gasRequested = true;
  try {
    const { prices } = await api.gasPrices();
    state.livePrices = Object.fromEntries(Object.entries(prices).map(([k, v]) => [k, v.price]));
    state.gasNotice = undefined;
  } catch (e) {
    state.livePrices = {};
    state.gasNotice = {
      level: "notice",
      code: "gas-unavailable",
      message: `${(e as Error).message} Using $3.50 a gallon.`,
    };
  }
  replan();
}

const placeKey = (places: Place[]) => places.map((p) => `${p.lat},${p.lon}`).join("|");

// fetches drive times only when the set of places changes, then re-plans
async function refreshTable(places: Place[]) {
  const key = placeKey(places);
  if (key === state.tableKey) return;
  state.tableKey = key;
  const table = await state.provider.table(places);
  if (state.tableKey !== key) return;
  state.table = table;
  state.tableNotice = table.notice
    ? { level: "notice", code: "straight-line", message: table.notice }
    : undefined;
  replan();
}

function replan() {
  saveDraft(state.draft);
  const trip = toTrip(state.draft);
  if (trip) void refreshTable([trip.start, ...trip.stops.map((s) => s.place), trip.end]);
  const live = trip?.costs.gasPrice === "live";
  if (live && !state.gasRequested) void loadGasPrices();
  const plan = trip ? planTrip(trip, state.table, state.livePrices) : null;
  if (plan && state.tableNotice) plan.issues.push(state.tableNotice);
  if (plan && live && state.gasNotice) plan.issues.push(state.gasNotice);
  state.plan = plan;
  renderSummary(state.plan);
  renderOutput();
}

renderEditorPane();
replan();
