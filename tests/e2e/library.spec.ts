import { expect, test, type Page } from "@playwright/test";
import { PARTS } from "@/lib/parts";

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

test.describe("parts library", () => {
  test("lists every part and filters by category", async ({ page }) => {
    await page.goto("/en/library");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Parts library");
    await expect(page.getByRole("listitem")).toHaveCount(PARTS.length);

    await page.getByRole("radio", { name: "Sensors" }).click();
    const sensors = PARTS.filter((p) => p.category === "sensors").length;
    await expect(page.getByRole("listitem")).toHaveCount(sensors);
    await expect(page.getByText(`${sensors} parts`)).toBeVisible();
  });

  test("searches by name and shows an empty state", async ({ page }) => {
    await page.goto("/en/library");
    const search = page.getByRole("searchbox", { name: "Search parts" });

    await search.fill("soil");
    await expect(page.getByRole("listitem")).toHaveCount(1);
    await expect(page.getByRole("link", { name: /Soil moisture sensor/ })).toBeVisible();

    await search.fill("rocket engine");
    await expect(page.getByText("No parts match")).toBeVisible();
    await page.getByRole("button", { name: "Show all parts" }).click();
    await expect(page.getByRole("listitem")).toHaveCount(PARTS.length);
  });

  test("marks parts used in the current project", async ({ page }) => {
    await page.goto("/en/library");
    const soil = page.getByRole("link", { name: /Soil moisture sensor/ });
    await expect(soil.getByText("In your project")).toBeVisible();
    const servo = page.getByRole("link", { name: /Servo motor/ });
    await expect(servo.getByText("In your project")).toHaveCount(0);
  });

  test("Urdu users can search in English", async ({ page }) => {
    await page.goto("/ur/library");
    await page.getByRole("searchbox").fill("buzzer");
    await expect(page.getByRole("listitem")).toHaveCount(1);
  });
});

test.describe("component page", () => {
  test("switches tabs and opens the next part", async ({ page }) => {
    await page.goto("/en/library/potentiometer");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Potentiometer");

    await page.getByRole("tab", { name: "Pinout" }).click();
    await expect(page.getByRole("rowheader", { name: "Middle (wiper)" })).toBeVisible();

    await page.getByRole("tab", { name: "Code example" }).click();
    await expect(page.getByText("analogRead(KNOB)")).toBeVisible();

    await page.getByRole("link", { name: "Got it, next part" }).click();
    await expect(page).toHaveURL(/\/en\/library\/ldr$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Light sensor (LDR)");
  });

  test("Try it live: the slider changes the reading and the status", async ({ page }) => {
    await page.goto("/en/library/soil-moisture-capacitive");
    const panel = page.getByRole("region", { name: "Try it live" });
    await expect(panel.getByText("Wet: plant is happy")).toBeVisible();

    const slider = panel.getByRole("slider", { name: "Soil wetness" });
    await slider.focus();
    await page.keyboard.press("End"); // all the way to dry
    await expect(panel.getByText("Dry: water me!")).toBeVisible();
    await expect(panel.getByText("analogRead(A0) = 750")).toBeVisible();
  });

  test("Try it live: a too-small resistor is flagged as dangerous", async ({ page }) => {
    await page.goto("/en/library/resistor");
    const panel = page.getByRole("region", { name: "Try it live" });
    await expect(panel.getByText("Safe: 20 mA or less")).toBeVisible();

    const slider = panel.getByRole("slider", { name: "Resistor" });
    await slider.focus();
    await page.keyboard.press("Home"); // 47 Ω
    await expect(panel.getByText("Danger: over 40 mA can burn the pin")).toBeVisible();
  });

  test("Try it live: digital parts toggle", async ({ page }) => {
    await page.goto("/en/library/led-red");
    const panel = page.getByRole("region", { name: "Try it live" });
    const toggle = panel.getByRole("button", { name: /Pin 8/ });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(panel.getByText("Light on")).toBeVisible();
  });

  // With Cache Components the shell streams first, so the status stays 200 and Next adds
  // a noindex tag instead (see node_modules/next/dist/docs/.../loading.md "Status codes").
  test("unknown parts show the not-found page and are not indexed", async ({ page }) => {
    await page.goto("/en/library/flux-capacitor");
    await expect(page.getByText("This page could not be found.")).toBeVisible();
    await expect(page.locator('meta[name="robots"][content*="noindex"]').first()).toBeAttached();
  });
});

test.describe("360 px phone", () => {
  test.use({ viewport: { width: 360, height: 740 } });

  test("the library fits without sideways scrolling", async ({ page }) => {
    for (const locale of ["en", "ur"]) {
      await page.goto(`/${locale}/library`);
      expect(await horizontalOverflow(page), locale).toBeLessThanOrEqual(0);
    }
  });

  // Milestone 1 "done when": all parts render on a 360 px screen.
  for (const part of PARTS) {
    test(`${part.slug} renders in English and Urdu`, async ({ page }) => {
      for (const locale of ["en", "ur"]) {
        await page.goto(`/${locale}/library/${part.slug}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("main img").first()).toBeVisible();
        expect(await horizontalOverflow(page), `${locale}/${part.slug}`).toBeLessThanOrEqual(0);
      }
    });
  }
});
