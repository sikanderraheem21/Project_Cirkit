import { expect, test, type Page } from "@playwright/test";

const BENCH = "/en/workspace/first-circuit";

/** Opens the first-circuit bench as it starts: a cell, an open switch and a bulb. */
async function openBench(page: Page) {
  await page.goto(BENCH);
  await page.evaluate(() => localStorage.removeItem("cirkit:circuit:first-circuit"));
  await page.reload();
  await expect(page.locator('[data-component="bulb1"]')).toBeVisible();
}

const line = (page: Page) => page.getByTestId("tour-line");

test("the buddy shows a student round the bench and waits for the switch", async ({ page }) => {
  await openBench(page);
  // Automated browsers do not get the tour by themselves (see lab-tour.tsx): start it.
  await page.getByTestId("tour-replay").click();
  await expect(line(page)).toHaveAttribute("data-step", "hello");
  await page.getByTestId("tour-next").click();
  await expect(line(page)).toHaveAttribute("data-step", "bench");
  await page.getByTestId("tour-next").click();
  await expect(line(page)).toHaveAttribute("data-step", "switch");

  // The student closes the switch themselves, through the lit hole, and the tour moves on.
  await page.locator('[data-component="switch1"]').click();
  await expect(line(page)).toHaveAttribute("data-step", "coach");

  // Skip closes it, and it is remembered.
  await page.getByRole("button", { name: "Skip" }).click();
  await expect(page.getByTestId("lab-tour")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("cirkit:tour:bench"))).toBe("done");
});

test("the tour reads in Urdu and fits a phone", async ({ page }) => {
  await page.goto("/ur/workspace/first-circuit");
  await page.getByTestId("tour-replay").click();
  await expect(line(page)).toContainText("ساتھی");
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test("a picture can be saved only once the circuit works", async ({ page }) => {
  await openBench(page);
  const save = page.getByTestId("save-picture");
  await expect(save).toBeDisabled();
  await page.locator('[data-component="switch1"]').click();
  await expect(save).toBeEnabled();
  const download = page.waitForEvent("download");
  await save.click();
  expect((await download).suggestedFilename()).toMatch(/^cirkit-first-circuit\.(png|svg)$/);
  await expect(save).toContainText("Saved!");
});
