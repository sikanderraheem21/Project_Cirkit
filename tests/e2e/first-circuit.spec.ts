import { expect, test, type Page } from "@playwright/test";
import type { Netlist } from "@/lib/netlist/schema";

const URL = "/en/workspace/first-circuit";
const KEY = "cirkit:circuit:first-circuit";

/** Opens the first-circuit bench with a given circuit saved on the device (or its own starter). */
async function open(page: Page, circuit?: Netlist) {
  await page.goto(URL);
  await page.evaluate(
    ([key, value]) => (value ? localStorage.setItem(key, value) : localStorage.removeItem(key)),
    [KEY, circuit ? JSON.stringify(circuit) : null] as const,
  );
  await page.reload();
  await expect(page.locator('[data-component="bulb1"]')).toBeVisible();
}

const coach = (page: Page) => page.getByTestId("bench-coach");

/** Three cells in a row and one bulb: more volts than the bulb can take. */
const tooManyCells: Netlist = {
  board: "arduino-uno",
  components: [
    { id: "cell1", part: "cell-aa", x: 40, y: 40, props: {} },
    { id: "cell2", part: "cell-aa", x: 240, y: 40, props: {} },
    { id: "cell3", part: "cell-aa", x: 440, y: 40, props: {} },
    { id: "bulb1", part: "torch-bulb", x: 240, y: 200, props: {} },
  ],
  wires: [
    { from: { c: "cell1", pin: "+" }, to: { c: "cell2", pin: "-" }, color: "power" },
    { from: { c: "cell2", pin: "+" }, to: { c: "cell3", pin: "-" }, color: "power" },
    { from: { c: "cell3", pin: "+" }, to: { c: "bulb1", pin: "2" }, color: "power" },
    { from: { c: "bulb1", pin: "1" }, to: { c: "cell1", pin: "-" }, color: "ground" },
  ],
};

test.describe("my first circuit", () => {
  test("has no Uno, no code and nothing to run", async ({ page }) => {
    await open(page);
    await expect(page.getByRole("heading", { level: 1, name: "My first circuit" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Run simulation" })).toBeHidden();
    await expect(page.locator('[data-pin^="uno."]')).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Code" })).toHaveCount(0);
  });

  test("closing the switch lights the bulb, and the line under the bench says why", async ({
    page,
  }) => {
    await open(page);
    await expect(coach(page)).toHaveAttribute("data-note", "switchOpen");
    await expect(page.locator('[data-led-on="bulb1"]')).toHaveCount(0);

    await page.locator('[data-component="switch1"]').click();
    await expect(page.locator('[data-component="switch1"]')).toHaveAttribute("data-closed", "true");
    await expect(page.locator('[data-led-on="bulb1"]')).toBeVisible();
    await expect(coach(page)).toHaveAttribute("data-note", "bulbDim");

    // The same button is in the bar above the bench, for the keyboard and screen readers.
    await page.getByTestId("switch-toggle").click();
    await expect(coach(page)).toHaveAttribute("data-note", "switchOpen");
  });

  test("three cells burn the bulb out, and it stays burnt until a new one is put in", async ({
    page,
  }) => {
    await open(page, tooManyCells);
    await expect(page.locator('[data-blown="bulb1"]')).toBeVisible();
    await expect(coach(page)).toHaveAttribute("data-note", "bulbBlown");
    await expect(page.locator('[data-led-on="bulb1"]')).toHaveCount(0);

    // A new bulb in the same circuit burns out again: the cause is still there.
    await page.locator('[data-component="bulb1"]').click();
    await page.getByTestId("replace-part").click();
    await expect(page.locator('[data-blown="bulb1"]')).toBeVisible();
  });

  test("the diagram draws the loop with symbols", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Diagram" }).click();
    const diagram = page.locator("[data-circuit-diagram]");
    await expect(diagram.locator('[data-component="cell1"]')).toBeVisible();
    await expect(diagram.locator('[data-diagram-switch="open"]')).toBeVisible();
  });

  test("fits a 360 px phone without scrolling sideways", async ({ page }) => {
    await open(page);
    const wider = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(wider).toBe(false);
  });
});
