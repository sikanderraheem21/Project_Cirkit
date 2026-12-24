import { expect, test, type Page } from "@playwright/test";
import type { Netlist } from "@/lib/netlist/schema";

const SLUG = "thirsty-plant-alarm";
const KEY = `cirkit:circuit:${SLUG}`;
const view3d = (page: Page) => page.locator("canvas[data-lab-3d]");
const label = (page: Page, id: string) =>
  page.locator("canvas[data-lab-3d] + div span", { hasText: new RegExp(`^${id}$`) });

/** Where the saved circuit has a part, or null when nothing was saved yet. */
const savedSpot = (page: Page, id: string) =>
  page.evaluate(
    ([key, part]) => {
      const saved = localStorage.getItem(key);
      const found = saved
        ? (JSON.parse(saved) as Netlist).components.find((c) => c.id === part)
        : undefined;
      return found ? { x: found.x, y: found.y } : null;
    },
    [KEY, id] as const,
  );

/** Opens the starter project in 3D with nothing saved on the device. */
async function open3d(page: Page, locale = "en") {
  await page.goto(`/${locale}/workspace/${SLUG}`);
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  await page.goto(`/${locale}/workspace/${SLUG}?view=3d`);
  await expect(view3d(page)).toBeVisible();
  await expect(label(page, "led1")).toBeVisible();
}

test.describe("lab in 3D", () => {
  test("shows the same circuit, and the keyboard chooses and moves a part", async ({ page }) => {
    await open3d(page);
    for (const id of ["soil1", "led1", "r1", "bz1"]) await expect(label(page, id)).toBeVisible();

    await view3d(page).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "Remove part" })).toBeVisible();
    await expect(page.getByText("Soil moisture sensor (soil1)")).toBeVisible();

    // Nothing is saved until the circuit changes. One arrow key moves the part 10 units.
    expect(await savedSpot(page, "soil1")).toBeNull();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => savedSpot(page, "soil1")).not.toBeNull();
    const spot = (await savedSpot(page, "soil1"))!;
    expect(Math.hypot(spot.x! - 600, spot.y! - 470)).toBeCloseTo(10, 5);

    // 2D shows the part where 3D left it, and takes the 3D view away.
    await page.getByRole("button", { name: "2D", exact: true }).click();
    await expect(page.locator('[data-component="soil1"]')).toBeVisible();
    await expect(view3d(page)).toHaveCount(0);
  });

  test("Delete removes the chosen part", async ({ page }) => {
    await open3d(page);
    await view3d(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Delete");
    await expect(label(page, "soil1")).toHaveCount(0);
    await expect(label(page, "led1")).toBeVisible();
  });

  test("fits the screen in Urdu, right to left", async ({ page }) => {
    await open3d(page, "ur");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("button", { name: "اوپر سے دیکھیں" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
