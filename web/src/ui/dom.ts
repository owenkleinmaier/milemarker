import { icon } from "./icons.ts";

type Child = Node | string | number | null | undefined | false;
type AttrValue = string | number | boolean | undefined | ((e: Event) => void);

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, AttrValue> = {},
  ...children: (Child | Child[])[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === false) continue;
    if (typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (key === "value" || key === "checked") Object.assign(node, { [key]: value });
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : String(child));
  }
  return node;
}

export function optionalNumber(value: string): number | undefined {
  return value.trim() === "" ? undefined : Number(value);
}

export function optionalText(value: string): string | undefined {
  return value.trim() === "" ? undefined : value;
}

export function openModal(
  title: string,
  body: HTMLElement,
  testId: string,
  titleIcon?: SVGElement,
): () => void {
  const dialog = h("dialog", { class: "modal", "data-testid": testId });
  const close = () => dialog.close();
  dialog.append(
    h(
      "div",
      { class: "modal-head" },
      h("h2", { class: titleIcon ? "ai" : undefined }, titleIcon, title),
      h(
        "button",
        { class: "icon-only", "aria-label": "close", "data-testid": "modal-close", onclick: close },
        icon.close(16),
      ),
    ),
    body,
  );
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return close;
}
