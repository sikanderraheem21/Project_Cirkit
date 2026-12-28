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

test("an unknown address gets a friendly page in the right language", async ({ page }) => {
  for (const [path, title] of [
    ["/en/no-such-page", "This page is not here"],
    ["/en/library/no-such-part", "This page is not here"],
    ["/ur/no/such/page", "یہ صفحہ یہاں نہیں ہے"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  }
  await page.goto("/en/no-such-page");
  await page.getByRole("link", { name: "Go to the start page" }).click();
  await expect(page).toHaveURL(/\/en$/);
});
