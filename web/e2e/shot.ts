import { pickPlace, setNumber, startHarness, stopHarness } from "./harness.ts";

const h = await startHarness();
await h.page.setViewport({ width: 1400, height: 1000 });
await pickPlace(h.page, "start-place", "Seattle");
await pickPlace(h.page, "end-place", "Austin");
for (const q of ["Crater Lake", "Redwood", "Yosemite"]) await pickPlace(h.page, "add-stop", q);
await setNumber(h.page, '[data-testid="stop"]:first-child [data-testid="stop-days"]', 2);
const dir = process.argv[2] ?? ".";
await h.page.screenshot({ path: `${dir}/days.png` });
await h.page.click('[data-testid="tab-calendar"]');
await h.page.screenshot({ path: `${dir}/calendar.png` });
await h.page.click('[data-testid="tab-budget"]');
await h.page.screenshot({ path: `${dir}/budget.png` });
await stopHarness(h);
