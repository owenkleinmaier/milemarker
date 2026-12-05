import { api } from "../api/client.ts";
import type { Place } from "../core/types.ts";
import { h } from "./dom.ts";

const DEBOUNCE_MS = 400;

export function placePicker(opts: {
  label: string;
  testId: string;
  value?: Place;
  onPick: (place: Place) => void;
}): HTMLElement {
  const input = h("input", {
    type: "search",
    placeholder: "search a US place",
    value: opts.value ? `${opts.value.name}, ${opts.value.state}` : "",
    "data-testid": opts.testId,
    autocomplete: "off",
  });
  const list = h("ul", { class: "picker-results" });
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;

  const show = (items: (HTMLElement | string)[]) => {
    list.replaceChildren(
      ...items.map((x) => (typeof x === "string" ? h("li", { class: "muted" }, x) : x)),
    );
  };

  const search = async (q: string) => {
    const id = ++latest;
    show(["searching..."]);
    try {
      const { results } = await api.geocode(q);
      if (id !== latest) return;
      if (results.length === 0) return show(["no US places found"]);
      show(
        results.map((place) =>
          h(
            "li",
            {
              class: "picker-option",
              onclick: () => {
                input.value = `${place.name}, ${place.state}`;
                show([]);
                opts.onPick(place);
              },
            },
            `${place.name}, ${place.state}`,
          ),
        ),
      );
    } catch (e) {
      if (id === latest) show([`search failed: ${(e as Error).message}`]);
    }
  };

  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 3) return show([]);
    timer = setTimeout(() => void search(q), DEBOUNCE_MS);
  });

  return h("label", { class: "field picker" }, h("span", {}, opts.label), input, list);
}
