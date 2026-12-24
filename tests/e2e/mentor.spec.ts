import { execFileSync } from "node:child_process";
import { expect, test, type Browser, type Page, type TestInfo } from "@playwright/test";

// The mentor flow (M7): a student asks from the lab, a volunteer sends an ID photo, an admin
// verifies it, the mentor answers, the student reads it, reports it and marks it solved.

const ADMIN = { email: "e2e-admin@cirkit.test", password: "e2e-admin-password-1" };

function uniqueName(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
}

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

/** Another person on the same kind of device as the test's project. */
async function personPage(browser: Browser, info: TestInfo): Promise<Page> {
  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = info.project.use;
  const context = await browser.newContext({
    baseURL: info.project.use.baseURL,
    viewport,
    userAgent,
    deviceScaleFactor,
    isMobile,
    hasTouch,
  });
  return context.newPage();
}

/** On a phone the AI helper is behind a tab; wide screens have a Code | AI helper switch. */
async function showHelp(page: Page) {
  const tab = page.getByRole("tab", { name: "AI helper", exact: true });
  if (await tab.isVisible()) await tab.click();
}

async function signUpStudent(page: Page) {
  await page.goto("/en/sign-in");
  await page.getByLabel("Username").fill(uniqueName("kid"));
  await page.getByLabel("Password", { exact: true }).fill("secret12");
  await page.getByRole("button", { name: "Create my account" }).click();
  await expect(page).toHaveURL(/\/en$/);
}

async function signUpVolunteer(page: Page, email: string) {
  await page.goto("/en/sign-in");
  await page.getByText("Volunteer", { exact: true }).click();
  await page.getByLabel("Your name").fill("Sana Mentor");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill("secret123");
  await page.getByRole("button", { name: "Join as a volunteer" }).click();
  await expect(page).toHaveURL(/\/en\/volunteer$/);
}

test.describe("mentor flow", () => {
  test.beforeAll(() => {
    // Admins are made by the script, never by sign-up. It upserts, so every worker may run it.
    execFileSync("pnpm", ["admin:create", ADMIN.email, "E2E Admin"], {
      env: { ...process.env, ADMIN_PASSWORD: ADMIN.password },
      stdio: "ignore",
    });
  });

  test("a question goes from the lab to a verified mentor and back", async ({
    page,
    browser,
  }, info) => {
    test.setTimeout(120_000);
    const tag = uniqueName("q");
    const volunteerEmail = `${uniqueName("mentor")}@example.com`;

    // The student asks from the lab. The phone number never reaches the mentor.
    await signUpStudent(page);
    await page.goto("/en/workspace/thirsty-plant-alarm");
    await showHelp(page);
    const ask = page.getByTestId("ask-mentor");
    await ask.getByRole("button", { name: "Ask a question" }).click();
    await ask.getByLabel("Your question").fill(`My LED stays off (${tag}). Call 0300 1234567`);
    await ask.getByRole("button", { name: "Send to a mentor" }).click();
    // The new question opens straight away, already redacted.
    const asked = ask.getByTestId("mentor-thread");
    await expect(asked).toContainText("Waiting for a mentor");
    await expect(asked.getByTestId("mentor-message")).toContainText("Call [contact hidden]");

    // A new volunteer sends an ID photo and waits for the check.
    const volunteer = await personPage(browser, info);
    await signUpVolunteer(volunteer, volunteerEmail);
    await volunteer.goto("/en/mentor");
    await expect(volunteer.locator("main")).toContainText("once a Cirkit admin has checked");
    await volunteer.goto("/en/volunteer");
    const photo = await samplePhoto(volunteer);
    const sendId = volunteer.getByRole("button", { name: "Send for checking" });
    // Pick again until the form has hydrated and taken the photo (a change before that is lost).
    await expect(async () => {
      await volunteer
        .locator('input[type="file"]')
        .setInputFiles({ name: "id.jpg", mimeType: "image/jpeg", buffer: photo });
      await expect(sendId).toBeEnabled({ timeout: 1_000 });
    }).toPass();
    await sendId.click();
    await expect(volunteer.getByRole("status")).toContainText("An admin will check it soon");
    await expect(volunteer.locator('[data-step="verify"]')).toHaveAttribute(
      "data-state",
      "pending",
    );

    // The admin sees the photo and verifies the volunteer.
    const admin = await personPage(browser, info);
    await admin.goto("/en/sign-in");
    await admin.getByText("Volunteer", { exact: true }).click();
    await admin.getByRole("button", { name: "Already have an account? Sign in" }).click();
    await admin.getByLabel("Email").fill(ADMIN.email);
    await admin.getByLabel("Password", { exact: true }).fill(ADMIN.password);
    await admin.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(admin).toHaveURL(/\/en\/admin$/);
    const card = admin.getByTestId("admin-volunteer").filter({ hasText: volunteerEmail });
    await expect(card.getByRole("img")).toBeVisible();
    await card.getByRole("button", { name: "Verify" }).click();
    await expect(card).toContainText("The ID photo is deleted");

    // The mentor opens the question: the project is attached, the phone number hidden.
    await volunteer.reload();
    await expect(volunteer.locator('[data-step="verify"]')).toHaveAttribute("data-state", "done");
    await volunteer.getByRole("link", { name: "Open the mentor page" }).click();
    await expect(volunteer).toHaveURL(/\/en\/mentor$/);
    await volunteer
      .getByTestId("mentor-open")
      .getByTestId("thread-link")
      .filter({ hasText: tag })
      .click();
    const thread = volunteer.getByTestId("mentor-thread");
    await expect(thread.getByTestId("project-context")).toContainText("Red LED");
    await expect(thread.getByTestId("mentor-message").first()).toContainText("[contact hidden]");
    await expect(thread).not.toContainText("0300");
    // Asked before the AI said anything, so there is no AI answer to check.
    await expect(thread.getByRole("button", { name: "Correct" })).toHaveCount(0);
    await thread.getByLabel("Your reply").fill(`Move the LED wire to D8 (${tag}).`);
    await thread.getByRole("button", { name: "Send", exact: true }).click();
    await expect(thread.locator('[data-from="mentor"]')).toContainText("Move the LED wire to D8");
    expect(await horizontalOverflow(volunteer)).toBeLessThanOrEqual(0);

    // The student reads the answer, reports it and marks the question solved.
    await page.reload();
    await showHelp(page);
    await ask.getByTestId("thread-link").filter({ hasText: tag }).click();
    const reply = ask.locator('[data-from="mentor"]');
    await expect(reply).toContainText("Sana Mentor");
    await expect(reply).toContainText("Move the LED wire to D8");
    await reply.getByRole("button", { name: "Report" }).click();
    await reply.getByLabel("What is wrong with this message?").fill(`Testing reports ${tag}`);
    await reply.getByRole("button", { name: "Send report" }).click();
    await expect(reply).toContainText("A safety moderator will look at it");
    await ask.getByRole("button", { name: "This solved it" }).click();
    await expect(ask).toContainText("Solved. This question is closed.");

    // The admin sees the original text of the reported message and closes the report.
    await admin.reload();
    const report = admin.getByTestId("admin-report").filter({ hasText: tag });
    await expect(report).toContainText("Move the LED wire to D8");
    await report.getByRole("button", { name: "Nothing wrong" }).click();
    await expect(report).toContainText("Closed.");
  });

  test("the mentor and admin pages ask who you are first", async ({ page }) => {
    await page.goto("/en/mentor");
    await expect(page.locator("main")).toContainText("verified volunteer mentors");
    await page.locator("main").getByRole("link", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/en\/sign-in$/);

    await page.goto("/en/admin");
    await expect(page.locator("main")).toContainText("for Cirkit admins");

    // A student is not a mentor.
    await signUpStudent(page);
    await page.goto("/en/mentor");
    await expect(page.locator("main")).toContainText("verified volunteer mentors");
  });

  test("the mentor page works in Urdu, right to left", async ({ page }) => {
    await page.goto("/ur/mentor");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("main")).toContainText("تصدیق شدہ رضاکار مینٹرز");
    expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0);
  });
});
