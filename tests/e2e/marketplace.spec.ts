import { expect, test, type Page } from "@playwright/test";

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** A real 2×2 JPEG drawn by the browser, so the form's shrink step can decode it. */
async function samplePhoto(page: Page): Promise<Buffer> {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2;
    canvas.height = 2;
    canvas.getContext("2d")!.fillRect(0, 0, 2, 2);
    return canvas.toDataURL("image/jpeg").split(",")[1]!;
  });
  return Buffer.from(base64, "base64");
}

test.describe("marketplace", () => {
  test("opens from the header nav", async ({ page }) => {
    await page.goto("/en/library");
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Marketplace" })
      .click();
    await expect(page).toHaveURL(/\/en\/marketplace$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Marketplace");
  });

  test("renders in Urdu, right to left", async ({ page }) => {
    await page.goto("/ur/marketplace");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("بازار");
  });

  test("header fits without sideways scroll", async ({ page }) => {
    for (const path of ["/en/marketplace", "/ur/marketplace", "/en/marketplace/new"]) {
      await page.goto(path);
      expect(await horizontalOverflow(page)).toBe(0);
    }
  });
});

test.describe("add a part", () => {
  test("asks for a photo before anything is sent", async ({ page }) => {
    await page.goto("/en/marketplace/new");
    await page.getByRole("button", { name: "Add my part" }).click();
    await expect(page.getByRole("alert")).toHaveText("Add a photo, so people can see the part.");
  });

  test("uploads a part and sends only the rounded location", async ({ page, context }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 31.520369, longitude: 74.358749 });

    await page.goto("/en/marketplace");
    await page.getByRole("link", { name: "Add a part" }).click();
    await expect(page).toHaveURL(/\/en\/marketplace\/new$/);

    await page.locator('input[type="file"]').setInputFiles({
      name: "charger.jpg",
      mimeType: "image/jpeg",
      buffer: await samplePhoto(page),
    });
    await expect(page.getByRole("img", { name: "Your photo of the part" })).toBeVisible();

    // Unique per run: both device projects upload in parallel into the same database.
    const name = `Old phone charger ${test.info().project.name} ${Date.now()}`;
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Description").fill("Works fine. Call 0300 1234567");
    await page.getByLabel("Area").fill("Gulberg, Lahore");
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByText("Location added, rounded to about 1 km.")).toBeVisible();

    const request = page.waitForRequest("**/api/marketplace");
    await page.getByRole("button", { name: "Add my part" }).click();
    const sent = (await request).postDataBuffer()?.toString("latin1") ?? "";
    expect(sent).toContain("31.52");
    expect(sent).not.toContain("31.520369");

    await expect(
      page.getByRole("heading", { name: "Thank you! Your part is listed." }),
    ).toBeVisible();

    // The new part is listed, with its photo, and the phone number was removed before saving.
    await page.getByRole("link", { name: "Back to the marketplace" }).click();
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name }) });
    await expect(card).toBeVisible();
    await expect(card.getByRole("img", { name })).toBeVisible();
    await expect(card.getByText("Works fine. Call [contact hidden]")).toBeVisible();
    await expect(card.getByText("Gulberg, Lahore")).toBeVisible();
  });
});
