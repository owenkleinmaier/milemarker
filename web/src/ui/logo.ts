import { h } from "./dom.ts";

const MARK = `<svg width="24" height="28" viewBox="0 0 34 40" aria-hidden="true">
  <rect x="15.5" y="22" width="3" height="16" rx="1" fill="var(--text-3)"/>
  <rect x="5" y="2" width="24" height="24" rx="4" fill="var(--sage)"/>
  <text x="17" y="19" text-anchor="middle" font-family="var(--font)" font-size="11" font-weight="600" letter-spacing="-0.3" fill="var(--deep)">mm</text>
</svg>`;

export function logo(): HTMLElement {
  const mark = h("span", { class: "logo-mark" });
  mark.innerHTML = MARK;
  return h(
    "h1",
    { class: "logo" },
    mark,
    h("span", {}, "mile", h("span", { class: "logo-accent" }, "marker")),
  );
}
