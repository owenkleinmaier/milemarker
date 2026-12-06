import { api } from "../api/client.ts";
import type { Place } from "../core/types.ts";
import { h } from "./dom.ts";

const DEBOUNCE_MS = 400;

const label = (p: Place) => `${p.name}, ${p.state}`;

export function placePicker(opts: {
  label: string;
  testId: string;
  value?: Place;
  onPick: (place: Place) => void;
}): HTMLElement {
  const input = h("input", {
    type: "search",
    value: opts.value ? label(opts.value) : "",
    "data-testid": opts.testId,
    autocomplete: "off",
    role: "combobox",
    "aria-expanded": "false",
  });
  const list = h("ul", { class: "picker-results", role: "listbox", hidden: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;
  let results: Place[] = [];
  let active = -1;

  const show = (items: HTMLElement[]) => {
    list.replaceChildren(...items);
    list.hidden = items.length === 0;
    input.setAttribute("aria-expanded", String(items.length > 0));
  };

  const message = (text: string, busy = false) =>
    show([h("li", { class: "muted" }, busy ? h("span", { class: "spinner" }) : null, text)]);

  const pick = (place: Place) => {
    input.value = label(place);
    results = [];
    show([]);
    opts.onPick(place);
  };

  const renderResults = () =>
    show(
      results.map((place, i) =>
        h(
          "li",
          {
            class: i === active ? "picker-option active" : "picker-option",
            role: "option",
            "aria-selected": String(i === active),
            // mousedown fires before the input blurs and closes the list
            onmousedown: (e) => {
              e.preventDefault();
              pick(place);
            },
          },
          label(place),
        ),
      ),
    );

  const search = async (q: string) => {
    const id = ++latest;
    message("searching", true);
    try {
      const found = (await api.geocode(q)).results;
      if (id !== latest) return;
      if (found.length === 0) return message("no US places found");
      results = found;
      active = -1;
      renderResults();
    } catch (e) {
      if (id === latest) message(`search failed: ${(e as Error).message}`);
    }
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    latest++;
    results = [];
    const q = input.value.trim();
    if (q.length < 3) return show([]);
    timer = setTimeout(() => void search(q), DEBOUNCE_MS);
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") return show([]);
    if (results.length === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      active = (active + step + results.length) % results.length;
      renderResults();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const place = results[Math.max(active, 0)];
      if (place) pick(place);
    }
  });

  input.addEventListener("blur", () => show([]));
  input.addEventListener("focus", () => {
    if (results.length) renderResults();
  });

  return h("label", { class: "field picker" }, h("span", {}, opts.label), input, list);
}
