import { expect, test } from "@playwright/test";

test("the root redirects to English", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/en$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
});

test("the Urdu toggle flips the page to right-to-left", async ({ page }) => {
  await page.goto("/en/tokens");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");

  await page.getByRole("radio", { name: "اردو" }).click();

  await expect(page).toHaveURL(/\/ur\/tokens$/);
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.locator("html")).toHaveAttribute("lang", "ur");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("ڈیزائن ٹوکن");

  // And back again.
  await page.getByRole("radio", { name: "English" }).click();
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
});

test("the token page has no horizontal scroll at 360 px", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const locale of ["en", "ur"]) {
    await page.goto(`/${locale}/tokens`);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow, `${locale} overflows`).toBeLessThanOrEqual(0);
  }
});
