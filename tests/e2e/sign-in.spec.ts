import { expect, test, type Page } from "@playwright/test";

/** A fresh made-up name per test, so runs do not collide in the local database. */
function uniqueName(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
}

async function horizontalOverflow(page: Page): Promise<number> {
  return page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
}

/** Our form's messages, not Next's route announcer (which is also role="alert"). */
function formAlert(page: Page) {
  return page.locator("main").getByRole("alert");
}

test.describe("sign-in", () => {
  test("a student makes an account, signs out and signs back in", async ({ page }) => {
    const username = uniqueName("e2e");
    await page.goto("/en");
    await page.getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/en\/sign-in$/);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);

    await page.getByLabel("Username").fill(username);
    await page.getByLabel("Password", { exact: true }).fill("secret12");
    await page.getByRole("button", { name: "Create my account" }).click();

    await expect(page).toHaveURL(/\/en$/);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.getByRole("link", { name: "Sign in" })).toBeVisible();

    await page.goto("/en/sign-in");
    await page.getByRole("button", { name: "Already have an account? Sign in" }).click();
    await page.getByLabel("Username").fill(username.toUpperCase());
    await page.getByLabel("Password", { exact: true }).fill("secret12");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page).toHaveURL(/\/en$/);
    await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  });

  test("explains what is wrong with a username or password", async ({ page }) => {
    await page.goto("/en/sign-in");
    await page.getByLabel("Username").fill("ab");
    await page.getByLabel("Password", { exact: true }).fill("123");
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(page.getByText("Too short.")).toHaveCount(2);

    await page.getByLabel("Username").fill("call03001234567");
    await page.getByLabel("Password", { exact: true }).fill("secret12");
    await page.getByRole("button", { name: "Create my account" }).click();
    await expect(page.getByText(/can't hide a phone number/)).toBeVisible();
    await expect(page.getByLabel("Username")).toHaveAttribute("aria-invalid", "true");
  });

  test("a wrong password gets one plain message", async ({ page }) => {
    await page.goto("/en/sign-in");
    await page.getByRole("button", { name: "Already have an account? Sign in" }).click();
    await page.getByLabel("Username").fill(uniqueName("nobody"));
    await page.getByLabel("Password", { exact: true }).fill("whatever1");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(formAlert(page)).toHaveText(/username or password is wrong/);
  });

  test("a volunteer joins in Urdu and lands on their next steps", async ({ page }) => {
    const email = `${uniqueName("vol")}@example.com`;
    await page.goto("/ur/sign-in");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await page.getByText("رضاکار", { exact: true }).click();
    await page.getByLabel("آپ کا نام").fill("Ayesha Khan");
    await page.getByLabel("ای میل").fill(email);
    await page.getByLabel("پاس ورڈ", { exact: true }).fill("secret123");
    await page.getByRole("button", { name: "رضاکار بنیں" }).click();

    await expect(page).toHaveURL(/\/ur\/volunteer$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Ayesha Khan");
    await expect(page.getByRole("listitem")).toHaveCount(4);
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });

  test("the volunteer page asks a signed-out visitor to sign in", async ({ page }) => {
    await page.goto("/en/volunteer");
    await page.locator("main").getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/en\/sign-in$/);
  });
});
