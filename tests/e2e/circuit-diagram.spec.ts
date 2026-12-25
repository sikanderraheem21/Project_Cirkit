import { expect, test, type Page } from "@playwright/test";

const SLUG = "thirsty-plant-alarm";
const diagram = (page: Page) => page.locator("svg[data-circuit-diagram]");
const inDiagram = (page: Page, id: string) => diagram(page).locator(`[data-component="${id}"]`);

/** Opens the lab with the project's own circuit (nothing saved on the device). */
async function open(page: Page, query = "", locale: "en" | "ur" = "en") {
  await page.goto(`/${locale}/workspace/${SLUG}`);
  await page.evaluate((key) => localStorage.removeItem(key), `cirkit:circuit:${SLUG}`);
  await page.goto(`/${locale}/workspace/${SLUG}${query}`);
}

test.describe("circuit diagram", () => {
  test("a third view beside 2D and 3D draws the circuit with symbols", async ({ page }) => {
    await open(page);
    await expect(page.locator('[data-component="led1"]')).toBeVisible();
    await page.getByRole("button", { name: "Diagram", exact: true }).click();
    await expect(page.getByRole("button", { name: "Diagram", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(diagram(page)).toBeVisible();
    for (const id of ["soil1", "led1", "r1", "bz1"])
      await expect(inDiagram(page, id)).toBeVisible();
    await expect(diagram(page).getByText("r1 220 Ω")).toBeVisible();
    await expect(
      page.getByText("Your circuit drawn with the symbols from science books.", { exact: false }),
    ).toBeVisible();

    await page.getByRole("button", { name: "2D", exact: true }).click();
    await expect(diagram(page)).toHaveCount(0);
  });

  test("a link can open the lab straight in the diagram", async ({ page }) => {
    await open(page, "?view=diagram");
    await expect(diagram(page)).toBeVisible();
  });

  test("tapping a part picks it in every view", async ({ page }) => {
    await open(page, "?view=diagram");
    await inDiagram(page, "led1").click();
    await expect(inDiagram(page, "led1")).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "2D", exact: true }).click();
    await expect(page.locator('[data-component="led1"]').first()).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  test("the LED lights in the diagram only while the soil is dry", async ({ page }) => {
    await open(page, "?view=diagram");
    await page.getByRole("button", { name: "Run simulation" }).click();
    await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
    await expect(page.locator("[data-diagram-led-on]")).toHaveCount(0);

    await page.locator('[data-sensor="soil1"]').focus();
    await page.keyboard.press("End");
    await expect(page.locator("[data-diagram-led-on]")).toHaveCount(1, { timeout: 5000 });

    await page.keyboard.press("Home");
    await expect(page.locator("[data-diagram-led-on]")).toHaveCount(0, { timeout: 5000 });
  });

  test("works in Urdu without sideways scroll", async ({ page }) => {
    await open(page, "?view=diagram", "ur");
    await expect(page.getByRole("button", { name: "خاکہ", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(diagram(page)).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});
