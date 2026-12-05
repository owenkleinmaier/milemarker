import { prettyDate } from "../core/format.ts";
import { h } from "./dom.ts";
import { icon } from "./icons.ts";
import { deleteTrip, listTrips } from "./state.ts";

export function renderTrips(opts: { currentId: string; open: (id: string) => void }): HTMLElement {
  const box = h("div", { class: "trips", "data-testid": "trips" });
  const render = () => {
    const trips = listTrips();
    box.replaceChildren(
      trips.length === 0
        ? h("p", { class: "muted" }, "No saved trips yet. Trips save as you edit them.")
        : h(
            "ul",
            {},
            trips.map((t) =>
              h(
                "li",
                { class: t.id === opts.currentId ? "trip-row current" : "trip-row" },
                h(
                  "button",
                  {
                    class: "trip-open",
                    "data-testid": "trip-open",
                    onclick: () => opts.open(t.id),
                  },
                  h("strong", {}, t.name),
                  h(
                    "span",
                    { class: "muted small" },
                    `${t.stops} stop${t.stops === 1 ? "" : "s"} · starts ${prettyDate(t.startDate)}`,
                  ),
                ),
                h(
                  "button",
                  {
                    class: "icon-only",
                    "aria-label": `delete ${t.name}`,
                    "data-testid": "trip-delete",
                    onclick: () => {
                      if (!confirm(`Delete "${t.name}"? This can't be undone.`)) return;
                      deleteTrip(t.id);
                      render();
                    },
                  },
                  icon.trash(14),
                ),
              ),
            ),
          ),
    );
  };
  render();
  return box;
}
