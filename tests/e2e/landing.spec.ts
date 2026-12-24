import { expect, test, type Page } from "@playwright/test";

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

const TITLE = "Got an idea, but not sure how to build it?";

test.describe("landing page", () => {
  test("an idea from the closing card opens a new project in the lab", async ({ page }) => {
    await page.goto("/en");
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();

    await page.getByLabel("Your idea").fill("a light that turns on when it gets dark");
    await page.getByRole("button", { name: "Plan it with me" }).click();
    await page.waitForURL(/\/en\/workspace\/new\?idea=/);
  });

  test("the hero's first button jumps to the idea box", async ({ page }) => {
    await page.goto("/en");
    await page.getByRole("link", { name: "Start with your idea" }).click();
    await expect(page.getByLabel("Your idea")).toBeInViewport();
  });

  test("with reduced motion every line is listed and every demo is finished", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/en");
    const lines = page.getByRole("list", { name: "What the animation shows" });
    await expect(lines.getByRole("listitem")).toHaveCount(6);
    await expect(lines).toBeVisible();
    await expect(page.getByText("Planned. Three small steps.")).toBeVisible();
    await expect(page.getByText("It works. Every test passes.")).toBeVisible();
  });

  test("Urdu reads right to left, and neither language scrolls sideways at 360 px", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await page.goto("/ur");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(
      page.getByRole("heading", { level: 1, name: "ذہن میں خیال ہے، مگر بنانا نہیں آتا؟" }),
    ).toBeVisible();
    expect(await horizontalOverflow(page), "ur overflows").toBeLessThanOrEqual(0);

    await page.goto("/en");
    expect(await horizontalOverflow(page), "en overflows").toBeLessThanOrEqual(0);
  });
});
