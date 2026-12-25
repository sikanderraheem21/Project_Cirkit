import { expect, test, type Page } from "@playwright/test";

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

const TITLE = "Got an idea, but not sure how to build it?";

test.describe("landing page", () => {
  test("an idea from the closing card is planned in three steps, then built in the lab", async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.setItem("cirkit:pace", "5"));
    await page.goto("/en");
    await expect(page.getByRole("heading", { level: 1, name: TITLE })).toBeVisible();

    await page.getByLabel("Your idea").fill("a light that turns on when it gets dark");
    await page.getByRole("button", { name: "Plan it with me" }).click();
    await page.waitForURL(/\/en\/plan\?idea=/);

    const flow = page.getByTestId("plan-flow");
    await expect(flow.getByRole("heading", { name: "Automatic Night Light" })).toBeVisible({
      timeout: 30_000,
    });
    // A typed change gets a new plan. Demo mode can only switch between its recorded projects.
    await flow.getByLabel("Want to change something?").fill("make it a door alarm");
    await flow.getByRole("button", { name: "Change the plan" }).click();
    await expect(flow.getByRole("heading", { name: "Door Alarm" })).toBeVisible({
      timeout: 30_000,
    });
    await flow.getByLabel("Want to change something?").fill("make it a night light again");
    await flow.getByRole("button", { name: "Change the plan" }).click();
    await expect(flow.getByRole("heading", { name: "Automatic Night Light" })).toBeVisible({
      timeout: 30_000,
    });

    await flow.getByRole("button", { name: "Yes, that is it" }).click();
    await expect(flow.getByRole("link", { name: /Light sensor/ })).toBeVisible();
    await flow.getByRole("button", { name: "Next" }).click();
    await flow.getByRole("button", { name: /Build it together/ }).click();

    // The lab carries on from the plan: it does not ask "Shall we build this plan?" again.
    await page.waitForURL(/\/en\/workspace\/new\?idea=.*how=build/);
    await expect(page.getByTestId("ai-note-allPassed")).toBeVisible({ timeout: 60_000 });
  });

  test("the plan page in Urdu fits a phone, and the door idea gets a door alarm", async ({
    page,
  }) => {
    await page.goto(`/ur/plan?idea=${encodeURIComponent("دروازہ کھلنے پر بیپ کرے")}`);
    await expect(
      page.getByTestId("plan-flow").getByRole("heading", { name: "دروازے کا الارم" }),
    ).toBeVisible({ timeout: 30_000 });
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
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
