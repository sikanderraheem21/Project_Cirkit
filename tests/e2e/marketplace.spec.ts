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

/** Letters only: usernames may not hold long digit runs (they look like phone numbers). */
function uniqueUsername(): string {
  const letters = Array.from({ length: 10 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join("");
  return `mk${letters}`;
}

/** Signs up a fresh student through the API; the session cookie lands in the page's context. */
async function signUp(page: Page): Promise<string> {
  const username = uniqueUsername();
  const response = await page.request.post("/api/auth/sign-up", {
    data: { role: "student", username, password: "secret12", locale: "en" },
  });
  expect(response.ok()).toBe(true);
  return username;
}

test.describe("marketplace", () => {
  test("is for signed-in members only", async ({ page }) => {
    // No way in from Home: neither the header nor the footer links to it.
    await page.goto("/en");
    await expect(page.getByRole("link", { name: "Marketplace" })).toHaveCount(0);

    await page.goto("/en/marketplace");
    await expect(
      page.getByRole("heading", { name: "Sign in to see the Marketplace" }),
    ).toBeVisible();
    await expect(page.getByText("Updates live")).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Add a part" })).toHaveCount(0);
    // Not around the page either: the feed and the photos need a session too.
    expect((await page.request.get("/api/marketplace")).status()).toBe(401);
    const photo = "/api/marketplace/photos/00000000-0000-4000-8000-000000000000.jpg";
    expect((await page.request.get(photo)).status()).toBe(401);
  });

  test("opens from the header nav", async ({ page }) => {
    await page.goto("/en/library");
    await signUp(page);
    await page.reload(); // the header link shows once signed in
    await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link", { name: "Marketplace" })
      .click();
    await expect(page).toHaveURL(/\/en\/marketplace$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Marketplace");
    await expect(page.getByText("Updates live")).toBeVisible();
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

test.describe("share a part", () => {
  test("asks people who are signed out to sign in first", async ({ page }) => {
    await page.goto("/en/marketplace/new");
    await expect(page.getByRole("heading", { name: "Sign in to share a part" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Add my part" })).toHaveCount(0);
    await page.getByRole("link", { name: "Sign in" }).last().click();
    await expect(page).toHaveURL(/\/en\/sign-in$/);
  });

  test("asks for a photo before anything is sent", async ({ page }) => {
    await signUp(page);
    await page.goto("/en/marketplace/new");
    await page.getByRole("button", { name: "Add my part" }).click();
    await expect(page.getByRole("alert")).toHaveText("Add a photo, so people can see the part.");
  });

  test("asks for a category before anything is sent", async ({ page }) => {
    await signUp(page);
    await page.goto("/en/marketplace/new");
    await page.locator('input[type="file"]').setInputFiles({
      name: "part.jpg",
      mimeType: "image/jpeg",
      buffer: await samplePhoto(page),
    });
    await expect(page.getByRole("img", { name: "Your photo of the part" })).toBeVisible();
    await page.getByLabel("Name").fill("Old fan motor");
    await page.getByLabel("Description").fill("Spins fast");
    await page.getByLabel("Area").fill("Gulberg, Lahore");
    await page.getByRole("button", { name: "Add my part" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Pick a category, so people can find the part.",
    );
  });

  test("the owner shares a part, sees it as theirs, and marks it delivered", async ({
    page,
    context,
  }) => {
    const username = await signUp(page);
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

    const name = `Old phone charger ${username}`;
    await page.getByLabel("Name").fill(name);
    await page.getByLabel("Description").fill("Works fine. Call 0300 1234567");
    await page.getByLabel("Category").selectOption("other");
    await page.getByText("Needs repair", { exact: true }).click();
    await page.getByLabel("Area").fill("Gulberg, Lahore");
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(page.getByText("Location added, rounded to about 1 km.")).toBeVisible();

    const request = page.waitForRequest(
      (r) => r.url().endsWith("/api/marketplace") && r.method() === "POST",
    );
    await page.getByRole("button", { name: "Add my part" }).click();
    const sent = (await request).postDataBuffer()?.toString("latin1") ?? "";
    expect(sent).toContain("31.52");
    expect(sent).not.toContain("31.520369");
    await expect(
      page.getByRole("heading", { name: "Thank you! Your part is listed." }),
    ).toBeVisible();

    // Listed with its owner, marked as theirs, and the phone number was removed before saving.
    await page.getByRole("link", { name: "Back to the marketplace" }).click();
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name }) });
    await expect(card).toBeVisible();
    await expect(card.getByText(`Shared by ${username}`)).toBeVisible();
    await expect(card.getByText("Yours")).toBeVisible();
    await expect(card.getByText("Works fine. Call [contact hidden]")).toBeVisible();
    await expect(card.getByText("Needs repair")).toBeVisible();

    // The card opens the detail, with the area on a map; Esc closes it and the address goes back.
    await card.getByRole("button", { name }).click();
    const detail = page.getByRole("dialog", { name });
    await expect(detail).toBeVisible();
    await expect(page).toHaveURL(/\?part=/);
    await expect(detail.getByText("Needs repair")).toBeVisible();
    await expect(
      detail.getByRole("img", { name: "Map of the area around Gulberg, Lahore" }),
    ).toBeVisible();
    await expect(detail.getByRole("link", { name: "Open in OpenStreetMap" })).toHaveAttribute(
      "href",
      /mlat=31\.52&mlon=74\.36/,
    );
    await page.keyboard.press("Escape");
    await expect(detail).toHaveCount(0);
    await expect(page).not.toHaveURL(/\?part=/);

    // Handed over in person: asked once, then it leaves the Marketplace.
    await card.getByRole("button", { name: "Mark as delivered" }).click();
    await card.getByRole("button", { name: "Yes, delivered" }).click();
    await expect(card).toHaveCount(0);
    await expect(page.getByText("Marked as delivered.", { exact: false })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name })).toHaveCount(0);
  });
});

test.describe("live updates", () => {
  test("a part shared by someone else appears without a reload", async ({ page, browser }) => {
    // The viewer is a signed-in member, just watching.
    await page.goto("/en/marketplace");
    await signUp(page);
    await page.reload();
    await expect(page.getByText("Updates live")).toBeVisible();

    // Someone else shares a part from their own browser.
    const poster = await (await browser.newContext()).newPage();
    await poster.goto("/en/marketplace");
    const username = await signUp(poster);
    const name = `Spare servo ${username}`;
    const response = await poster.request.post("/api/marketplace", {
      multipart: {
        photo: { name: "servo.jpg", mimeType: "image/jpeg", buffer: await samplePhoto(poster) },
        name,
        description: "Still turns",
        category: "motors",
        condition: "works",
        area: "Model Town, Lahore",
      },
    });
    expect(response.status()).toBe(201);

    // Within one check (10 s), the viewer sees it: straight away on an empty list, else behind a button.
    const card = page.getByRole("article").filter({ has: page.getByRole("heading", { name }) });
    const showNew = page.getByRole("button", { name: /new parts?: show/ });
    await expect(card.or(showNew)).toBeVisible({ timeout: 20_000 });
    if (await showNew.isVisible()) await showNew.click();
    await expect(card).toBeVisible();
    await expect(card.getByText(`Shared by ${username}`)).toBeVisible();
    await expect(card.getByRole("button", { name: "Mark as delivered" })).toHaveCount(0);
  });

  test("only the owner may mark a part delivered", async ({ page, browser }) => {
    const owner = await (await browser.newContext()).newPage();
    await owner.goto("/en/marketplace");
    await signUp(owner);
    const created = await owner.request.post("/api/marketplace", {
      multipart: {
        photo: { name: "led.jpg", mimeType: "image/jpeg", buffer: await samplePhoto(owner) },
        name: "Box of LEDs",
        description: "Red and green",
        category: "outputs",
        condition: "works",
        area: "Johar Town, Lahore",
      },
    });
    const { id } = (await created.json()) as { id: string };

    await page.goto("/en/marketplace");
    expect((await page.request.post(`/api/marketplace/${id}/delivered`)).status()).toBe(401);
    await signUp(page);
    expect((await page.request.post(`/api/marketplace/${id}/delivered`)).status()).toBe(403);
    expect((await owner.request.post(`/api/marketplace/${id}/delivered`)).status()).toBe(200);
  });
});

test.describe("search and filters", () => {
  test("search and the category chips narrow the list", async ({ page, browser }) => {
    // Two parts with a word nobody else uses, so other tests' parts do not get in the way.
    const owner = await (await browser.newContext()).newPage();
    await owner.goto("/en/marketplace");
    const word = await signUp(owner);
    for (const [name, category] of [
      [`${word} servo`, "motors"],
      [`${word} buzzer`, "outputs"],
    ] as const) {
      const created = await owner.request.post("/api/marketplace", {
        multipart: {
          photo: { name: "p.jpg", mimeType: "image/jpeg", buffer: await samplePhoto(owner) },
          name,
          description: "Works",
          category,
          condition: "works",
          area: "Gulberg, Lahore",
        },
      });
      expect(created.status()).toBe(201);
    }

    await page.goto("/en/marketplace");
    await signUp(page);
    await page.reload();
    await page.getByRole("searchbox", { name: "Search the Marketplace" }).fill(word);
    const cards = page.getByRole("article");
    await expect(cards).toHaveCount(2);
    await expect(page.getByText(/^2 of \d+ parts$/)).toBeVisible();

    await page.getByRole("radio", { name: "Motors" }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards.first().getByRole("heading")).toHaveText(`${word} servo`);
    await expect(cards.first().getByText("Motors")).toBeVisible();

    await page.getByRole("radio", { name: "Displays" }).click();
    await expect(page.getByText("No parts match.", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).last().click();
    await expect(page.getByRole("searchbox", { name: "Search the Marketplace" })).toHaveValue("");
  });

  test("nearest first and distance use the location only on the phone", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 31.52, longitude: 74.36 });
    // At least one real part, so the filters show (an empty Marketplace shows examples instead).
    await page.goto("/en/marketplace");
    await signUp(page);
    const created = await page.request.post("/api/marketplace", {
      multipart: {
        photo: { name: "p.jpg", mimeType: "image/jpeg", buffer: await samplePhoto(page) },
        name: "Spare jumper wires",
        description: "A whole bag",
        category: "other",
        condition: "works",
        area: "Gulberg, Lahore",
        latitude: "31.53",
        longitude: "74.36",
      },
    });
    expect(created.status()).toBe(201);
    await page.reload();
    await page.getByRole("searchbox", { name: "Search the Marketplace" }).waitFor();

    const feedCalls: string[] = [];
    page.on("request", (r) => {
      if (r.url().includes("/api/marketplace")) feedCalls.push(r.url());
    });
    await page.getByLabel("Sort by").selectOption("nearest");
    await page.getByLabel("Distance").selectOption("25");
    await expect(page.getByLabel("Distance")).toHaveValue("25");
    // The viewer's position never goes to the server: no request carries it.
    expect(feedCalls.every((u) => !u.includes("31.52") && !u.includes("74.36"))).toBe(true);
  });

  test("a link to a part that is gone says so kindly", async ({ page }) => {
    await page.goto("/en/marketplace");
    await signUp(page);
    await page.goto("/en/marketplace?part=00000000-0000-4000-8000-000000000000");
    await expect(
      page.getByRole("dialog", { name: "This part is not here any more" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Close" }).click();
    await expect(page).toHaveURL(/\/en\/marketplace$/);
  });
});
