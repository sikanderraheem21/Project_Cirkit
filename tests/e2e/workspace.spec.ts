import { expect, test, type Page } from "@playwright/test";
import type { Netlist } from "@/lib/netlist/schema";
import { getStarterProject } from "@/lib/projects";

const SLUG = "thirsty-plant-alarm";
const URL = `/en/workspace/${SLUG}`;
const reference = (): Netlist => structuredClone(getStarterProject(SLUG)!.referenceCircuit!);

/** Opens the workspace with a given circuit saved on the device (or the project's own). */
async function open(page: Page, circuit?: Netlist) {
  await page.goto(URL);
  await page.evaluate(
    ([key, value]) => (value ? localStorage.setItem(key, value) : localStorage.removeItem(key)),
    [`cirkit:circuit:${SLUG}`, circuit ? JSON.stringify(circuit) : null] as const,
  );
  await page.reload();
  await expect(page.locator('[data-component="led1"]')).toBeVisible();
}

async function run(page: Page) {
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
}

/** Moves the soil slider all the way to one end with the keyboard. */
async function setSoil(page: Page, end: "Home" | "End") {
  await page.locator('[data-sensor="soil1"]').focus();
  await page.keyboard.press(end);
}

/** Counts buzzer beeps as they appear: each lasts only 200 ms, too short to catch by polling. */
async function countBeeps(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { beeps: number };
    w.beeps = 0;
    let on = false;
    new MutationObserver(() => {
      const now = document.querySelector('[data-buzzer-on="bz1"]') !== null;
      if (now && !on) w.beeps++;
      on = now;
    }).observe(document.body, { subtree: true, childList: true });
  });
  return () => page.evaluate(() => (window as unknown as { beeps: number }).beeps);
}

const ledOn = (page: Page) => page.locator('[data-led-on="led1"]');
const serial = (page: Page) => page.getByTestId("serial-output");

test.describe("workspace", () => {
  test("the Thirsty Plant Alarm lights the LED only when the soil is dry", async ({ page }) => {
    await open(page);
    await run(page);

    // Wet (the starting value): the code reads 350 and keeps the LED off.
    await expect(serial(page)).toContainText("350");
    await expect(ledOn(page)).toHaveCount(0);

    const beeps = await countBeeps(page);
    await setSoil(page, "End");
    await expect(serial(page)).toContainText("750", { timeout: 5000 });
    await expect(ledOn(page)).toHaveCount(1);
    // The code beeps the buzzer for 200 ms every second.
    await expect.poll(beeps, { timeout: 5000 }).toBeGreaterThan(0);

    await setSoil(page, "Home");
    await expect(ledOn(page)).toHaveCount(0, { timeout: 5000 });

    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByRole("button", { name: "Run simulation" })).toBeVisible();
  });

  test("D7 miswire: the LED stays dark even when the soil is dry", async ({ page }) => {
    const miswired = reference();
    for (const w of miswired.wires)
      if (w.from.c === "uno" && w.from.pin === "D8") w.from.pin = "D7";
    await open(page, miswired);
    await expect(page.locator('[data-wire="uno.D7-led1.A"]')).toBeAttached();

    await run(page);
    await setSoil(page, "End");
    // The code really sees "dry" and sets D8 HIGH, but nothing is wired to D8.
    await expect(serial(page)).toContainText("750", { timeout: 5000 });
    await page.waitForTimeout(1500);
    await expect(ledOn(page)).toHaveCount(0);
  });

  test("a sensor with no power reads 0 and the check says why", async ({ page }) => {
    const n = reference();
    n.wires = n.wires.filter((w) => !(w.to.c === "soil1" && w.to.pin === "VCC"));
    await open(page, n);
    if (await page.getByRole("tab", { name: "Parts" }).isVisible()) {
      await page.getByRole("tab", { name: "Parts" }).click();
    }
    await expect(page.getByText("soil1 (Soil moisture sensor) has no power.")).toBeVisible();
    if (await page.getByRole("tab", { name: "Circuit" }).isVisible()) {
      await page.getByRole("tab", { name: "Circuit" }).click();
    }
    await expect(page.getByText("soil1 is not fully wired, so the Uno reads 0.")).toBeVisible();
    await run(page);
    await expect(serial(page)).toHaveText(/^0(\s+0)*\s*$/, { timeout: 5000 });
  });

  test("add a part, wire it with Connect pins, then remove it", async ({ page }) => {
    await open(page);
    if (await page.getByRole("tab", { name: "Parts" }).isVisible()) {
      await page.getByRole("tab", { name: "Parts" }).click();
    }
    await page.getByRole("button", { name: "Add a part" }).click();
    await page.getByRole("button", { name: "Green LED" }).click();
    await expect(page.getByRole("button", { name: /Green LED\s*led2/ })).toBeVisible();

    if (await page.getByRole("tab", { name: "Circuit" }).isVisible()) {
      await page.getByRole("tab", { name: "Circuit" }).click();
    }
    // led2 is selected after adding it, so Connect pins starts from it.
    await page.getByRole("button", { name: "Connect pins" }).click();
    await page.getByLabel("From", { exact: true }).selectOption("led2|A");
    await page.getByLabel("To", { exact: true }).selectOption("uno|D2");
    await page.getByRole("button", { name: "Add wire" }).click();
    await expect(page.locator('[data-wire="led2.A-uno.D2"]')).toBeAttached();

    // Saved on this device: still there after a reload.
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.locator('[data-wire="led2.A-uno.D2"]')).toBeAttached();

    await page.locator('[data-component="led2"]').focus();
    await page.keyboard.press("Delete");
    await expect(page.locator('[data-component="led2"]')).toHaveCount(0);
    await expect(page.locator('[data-wire="led2.A-uno.D2"]')).toHaveCount(0);
  });

  test("tap two pins on the canvas to add a wire", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.locator('[data-pin="uno.D4"]').dispatchEvent("pointerdown");
    await expect(page.getByText("Wiring from uno · D4.")).toBeVisible();
    await page.locator('[data-pin="bz1.+"]').dispatchEvent("pointerdown");
    await expect(page.locator('[data-wire="uno.D4-bz1.+"]')).toBeAttached();
    await expect(page.getByRole("button", { name: "Remove wire" })).toBeVisible();
    await page.getByRole("button", { name: "Remove wire" }).click();
    await expect(page.locator('[data-wire="uno.D4-bz1.+"]')).toHaveCount(0);
  });

  test("fits the screen and works in Urdu", async ({ page }) => {
    await page.goto(`/ur/workspace/${SLUG}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("button", { name: "سمیولیشن چلائیں" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
