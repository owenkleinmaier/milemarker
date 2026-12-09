import "./theme.css";
import "./app.css";
import { ApiProvider } from "../api/apiProvider.ts";
import { api } from "../api/client.ts";
import { type DriveTable, type DriveTimeProvider, StraightLineProvider } from "../core/drive.ts";
import { googleMapsUrl, MAX_GOOGLE_STOPS } from "../core/googleMaps.ts";
import { exportFileName, exportTrip, importTrip } from "../core/io.ts";
import { type Plan, planTrip } from "../core/plan.ts";
import { tripSummary } from "../core/summary.ts";
import type { Issue, Place, Trip } from "../core/types.ts";
import { renderAddStop } from "./addStop.ts";
import { h, openModal } from "./dom.ts";
import { renderEditor } from "./editor.ts";
import { icon } from "./icons.ts";
import { logo } from "./logo.ts";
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

type Tab = "days" | "calendar" | "map" | "budget";
type View = "plan" | "trip";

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
  routes: new Map<string, [number, number][] | null>(),
  tab: "days" as Tab,
  view: "plan" as View,
  calculating: false,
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
  h("section", { class: "results" }, summary, tabBar, output, mapBox),
);
const viewSwitch = h("nav", { class: "view-switch" });

function setView(view: View) {
  state.view = view;
  planView.dataset.view = view;
  viewSwitch.replaceChildren(
    ...(["plan", "trip"] as const).map((v) =>
      h(
        "button",
        {
          class: v === view ? "tab active" : "tab",
          "data-testid": `view-${v}`,
          onclick: () => {
            setView(v);
            if (v === "trip") renderOutput();
          },
        },
        v === "plan" ? "plan" : "itinerary",
      ),
    ),
  );
}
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

function openInGoogleMaps() {
  const trip = toTrip(state.draft);
  if (!trip) return setFlash("Pick a start and end before opening the route.");
  const stops = (state.plan?.stops ?? trip.stops).map((s) => s.place);
  const url = googleMapsUrl(trip.start, stops, trip.end);
  if (!url) {
    return setFlash(
      `Google Maps takes at most ${MAX_GOOGLE_STOPS} stops in one link, and this trip has ${stops.length}.`,
    );
  }
  setFlash("");
  window.open(url, "_blank", "noopener");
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
  setView(state.plan ? "trip" : "plan");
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
      plan: state.plan,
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

const menu = h("details", { class: "menu" });
const menuItem = (testId: string, glyph: SVGElement, text: string, run: () => void) =>
  h(
    "button",
    {
      "data-testid": testId,
      onclick: () => {
        menu.open = false;
        run();
      },
    },
    glyph,
    text,
  );
menu.append(
  h("summary", { class: "icon-only", "aria-label": "more", "data-testid": "menu" }, icon.more(16)),
  h(
    "div",
    { class: "menu-items" },
    menuItem("new", icon.new(), "new trip", () => loadTrip(emptyDraft())),
    menuItem("import", icon.import(), "import", () => fileInput.click()),
    menuItem("export", icon.export(), "export", exportCurrent),
    menuItem("google-maps", icon.map(), "open in google maps", openInGoogleMaps),
  ),
);
document.addEventListener("click", (e) => {
  if (menu.open && !menu.contains(e.target as Node)) menu.open = false;
});

app.append(
  h(
    "header",
    { class: "top" },
    logo(),
    h(
      "div",
      { class: "actions" },
      h(
        "button",
        { "data-testid": "trips", "aria-label": "trips", onclick: showTrips },
        icon.trips(),
        h("span", { class: "wide" }, "trips"),
      ),
      h(
        "button",
        { class: "primary ai", "data-testid": "suggest", onclick: showSuggest },
        icon.ai(),
        "suggest",
        h("span", { class: "wide" }, "a trip"),
      ),
      menu,
      fileInput,
    ),
  ),
  flash,
  viewSwitch,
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
        icon[t](),
        t,
      ),
    ),
  );
}

function renderSummary(trip: Trip | null, plan: Plan | null) {
  const s = trip && plan ? tripSummary(trip, plan) : null;
  const calculating = state.calculating
    ? h(
        "span",
        { class: "muted calculating" },
        h("span", { class: "spinner" }),
        "calculating route",
      )
    : "";
  if (!s) {
    summary.replaceChildren(
      plan ? h("span", { class: "muted" }, "Fix the errors below.") : "",
      calculating,
    );
    return;
  }
  summary.replaceChildren(
    h("span", {}, s.facts.join(" · ")),
    s.status ? h("span", { class: `status ${s.status.level}` }, s.status.text) : "",
    calculating,
  );
}

function renderOutput() {
  renderTabs();
  const plan = state.plan;
  mapBox.hidden = state.tab !== "map";
  tabBar.hidden = !plan;
  if (!plan) return output.replaceChildren(welcome());
  if (state.tab === "map") {
    output.replaceChildren();
    showMap(plan);
    return;
  }
  const view = { days: renderDayList, calendar: renderCalendar, budget: renderBudget }[state.tab];
  const pinned = plan.issues.filter((i) => i.level !== "warning");
  output.replaceChildren(
    ...(state.tab !== "days" && pinned.length ? [renderIssues(pinned)] : []),
    view(plan),
  );
}

function welcome() {
  return h(
    "div",
    { class: "welcome", "data-testid": "welcome" },
    icon.route(28),
    h("h2", {}, "plan your next road trip"),
    h(
      "p",
      { class: "muted" },
      "Choose a starting point and destination to see your route, daily driving and estimated cost.",
    ),
    h(
      "div",
      { class: "actions" },
      h("button", { class: "ai", onclick: showSuggest }, icon.ai(), "suggest a trip"),
      listTrips().length
        ? h("button", { onclick: showTrips }, icon.trips(), "open a saved trip")
        : null,
    ),
  );
}

function showMap(plan: Plan) {
  const trip = toTrip(state.draft);
  if (!trip) return;
  tripMap ??= createMap(mapBox);
  tripMap.resize();
  const places = [trip.start, ...plan.stops.map((s) => s.place), trip.end];
  const key = placeKey(places);
  const line = state.routes.get(key);
  tripMap.show(
    trip.start,
    plan.stops.map((s) => s.place),
    trip.end,
    line ?? undefined,
  );
  if (line !== undefined) return;
  state.routes.set(key, null);
  api
    .route(places)
    .then(({ geometry }) => {
      state.routes.set(key, geometry);
      if (state.tab === "map" && state.plan) showMap(state.plan);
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
  state.calculating = true;
  const table = await state.provider.table(places).finally(() => {
    if (state.tableKey === key) state.calculating = false;
  });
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
  renderSummary(trip, plan);
  renderOutput();
}

renderEditorPane();
replan();
setView(state.plan ? "trip" : "plan");
