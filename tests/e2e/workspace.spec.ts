import { expect, test, type Page } from "@playwright/test";
import type { Netlist } from "@/lib/netlist/schema";
import { getStarterProject } from "@/lib/projects";

const SLUG = "thirsty-plant-alarm";
const URL = `/en/workspace/${SLUG}`;
const reference = (): Netlist => structuredClone(getStarterProject(SLUG)!.referenceCircuit!);

/** Opens the workspace with a given circuit saved on the device (or the project's own). */
async function open(page: Page, circuit?: Netlist) {
  await page.goto(URL);
  await page.evaluate(
    ([key, value]) => (value ? localStorage.setItem(key, value) : localStorage.removeItem(key)),
    [`cirkit:circuit:${SLUG}`, circuit ? JSON.stringify(circuit) : null] as const,
  );
  await page.reload();
  await expect(page.locator('[data-component="led1"]')).toBeVisible();
}

async function run(page: Page) {
  await page.getByRole("button", { name: "Run simulation" }).click();
  await expect(page.getByRole("button", { name: "Stop" })).toBeVisible();
}

/** Moves the soil slider all the way to one end with the keyboard. */
async function setSoil(page: Page, end: "Home" | "End") {
  await page.locator('[data-sensor="soil1"]').focus();
  await page.keyboard.press(end);
}

/** Counts buzzer beeps as they appear: each lasts only 200 ms, too short to catch by polling. */
async function countBeeps(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { beeps: number };
    w.beeps = 0;
    let on = false;
    new MutationObserver(() => {
      const now = document.querySelector('[data-buzzer-on="bz1"]') !== null;
      if (now && !on) w.beeps++;
      on = now;
    }).observe(document.body, { subtree: true, childList: true });
  });
  return () => page.evaluate(() => (window as unknown as { beeps: number }).beeps);
}

/** On a wide screen the checks are behind the badge at the foot of the parts rail. */
async function openChecks(page: Page) {
  const badge = page.getByTestId("health-badge");
  if ((await badge.isVisible()) && (await badge.getAttribute("aria-expanded")) === "false") {
    await badge.click();
  }
}

const ledOn = (page: Page) => page.locator('[data-led-on="led1"]');
const serial = (page: Page) => page.getByTestId("serial-output");

test.describe("workspace", () => {
  test("the Thirsty Plant Alarm lights the LED only when the soil is dry", async ({ page }) => {
    await open(page);
    await run(page);

    // Wet (the starting value): the code reads 350 and keeps the LED off.
    await expect(serial(page)).toContainText("350");
    await expect(ledOn(page)).toHaveCount(0);

    const beeps = await countBeeps(page);
    await setSoil(page, "End");
    await expect(serial(page)).toContainText("750", { timeout: 5000 });
    await expect(ledOn(page)).toHaveCount(1);
    // The code beeps the buzzer for 200 ms every second.
    await expect.poll(beeps, { timeout: 5000 }).toBeGreaterThan(0);

    await setSoil(page, "Home");
    await expect(ledOn(page)).toHaveCount(0, { timeout: 5000 });

    await page.getByRole("button", { name: "Stop" }).click();
    await expect(page.getByRole("button", { name: "Run simulation" })).toBeVisible();
  });

  test("D7 miswire: the LED stays dark even when the soil is dry", async ({ page }) => {
    const miswired = reference();
    for (const w of miswired.wires)
      if (w.from.c === "uno" && w.from.pin === "D8") w.from.pin = "D7";
    await open(page, miswired);
    await expect(page.locator('[data-wire="uno.D7-led1.A"]')).toBeAttached();

    await run(page);
    await setSoil(page, "End");
    // The code really sees "dry" and sets D8 HIGH, but nothing is wired to D8.
    await expect(serial(page)).toContainText("750", { timeout: 5000 });
    await page.waitForTimeout(1500);
    await expect(ledOn(page)).toHaveCount(0);
  });

  test("a sensor with no power reads 0 and the check says why", async ({ page }) => {
    const n = reference();
    n.wires = n.wires.filter((w) => !(w.to.c === "soil1" && w.to.pin === "VCC"));
    await open(page, n);
    if (await page.getByRole("tab", { name: "Parts" }).isVisible()) {
      await page.getByRole("tab", { name: "Parts" }).click();
    }
    await openChecks(page);
    await expect(page.getByText("soil1 (Soil moisture sensor) has no power.")).toBeVisible();
    if (await page.getByRole("tab", { name: "Circuit" }).isVisible()) {
      await page.getByRole("tab", { name: "Circuit" }).click();
    }
    await expect(page.getByText("soil1 is not fully wired, so the Uno reads 0.")).toBeVisible();
    await run(page);
    await expect(serial(page)).toHaveText(/^0(\s+0)*\s*$/, { timeout: 5000 });
  });

  test("safety check: an LED with no resistor is not safe to build until it is fixed", async ({
    page,
  }) => {
    const bypassed = reference();
    for (const w of bypassed.wires)
      if (w.from.c === "led1" && w.from.pin === "C") w.to = { c: "uno", pin: "GND" };
    await open(page, bypassed);
    if (await page.getByRole("tab", { name: "Parts" }).isVisible()) {
      await page.getByRole("tab", { name: "Parts" }).click();
    }
    // Not safe to build: on a wide screen the checks open by themselves.
    const safety = page.locator("[data-safety]");
    await expect(safety).toBeVisible();
    await expect(safety).toHaveAttribute("data-safety", "block");
    await expect(safety).toContainText("Not safe to build yet");
    await expect(safety).toContainText("led1 (Red LED) has no resistor");
    // The simulator still runs: it cannot hurt anyone.
    await expect(page.getByRole("button", { name: "Run simulation" })).toBeEnabled();

    await safety.getByRole("button", { name: "Show on the board" }).click();
    await expect(page.getByRole("button", { name: "Remove part" })).toBeVisible();

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Start the circuit again" }).click();
    if (await page.getByRole("tab", { name: "Parts" }).isVisible()) {
      await page.getByRole("tab", { name: "Parts" }).click();
    }
    await expect(safety).toHaveAttribute("data-safety", "pass");
    await expect(safety).toContainText("Safe to build");
  });

  test("add a part, wire it with Connect pins, then remove it", async ({ page }) => {
    await open(page);
    if (await page.getByRole("tab", { name: "Parts" }).isVisible()) {
      await page.getByRole("tab", { name: "Parts" }).click();
    }
    await page.getByRole("button", { name: "Add a part" }).click();
    await page.getByRole("button", { name: "Green LED" }).click();
    await expect(page.getByRole("button", { name: /Green LED\s*led2/ })).toBeVisible();

    if (await page.getByRole("tab", { name: "Circuit" }).isVisible()) {
      await page.getByRole("tab", { name: "Circuit" }).click();
    }
    // led2 is selected after adding it, so Connect pins starts from it.
    await page.getByRole("button", { name: "Connect pins" }).click();
    await page.getByLabel("From", { exact: true }).selectOption("led2|A");
    await page.getByLabel("To", { exact: true }).selectOption("uno|D2");
    await page.getByRole("button", { name: "Add wire" }).click();
    await expect(page.locator('[data-wire="led2.A-uno.D2"]')).toBeAttached();

    // Saved on this device: still there after a reload.
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.locator('[data-wire="led2.A-uno.D2"]')).toBeAttached();

    await page.locator('[data-component="led2"]').focus();
    await page.keyboard.press("Delete");
    await expect(page.locator('[data-component="led2"]')).toHaveCount(0);
    await expect(page.locator('[data-wire="led2.A-uno.D2"]')).toHaveCount(0);
  });

  test("tap two pins on the canvas to add a wire", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.locator('[data-pin="uno.D4"]').dispatchEvent("pointerdown");
    await expect(page.getByText("Wiring from uno · D4.")).toBeVisible();
    await page.locator('[data-pin="bz1.+"]').dispatchEvent("pointerdown");
    await expect(page.locator('[data-wire="uno.D4-bz1.+"]')).toBeAttached();
    await expect(page.getByRole("button", { name: "Remove wire" })).toBeVisible();
    await page.getByRole("button", { name: "Remove wire" }).click();
    await expect(page.locator('[data-wire="uno.D4-bz1.+"]')).toHaveCount(0);
  });

  test("fits the screen and works in Urdu", async ({ page }) => {
    await page.goto(`/ur/workspace/${SLUG}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.getByRole("button", { name: "سمیولیشن چلائیں" })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("wide screens: the side sheet can be put away and brought back", async ({ page }) => {
    await page.goto(`/en/workspace/${SLUG}`);
    await expect(page.getByRole("button", { name: "Run simulation" })).toBeVisible();
    const away = page.getByRole("button", { name: "Put the panel away" });
    test.skip(!(await away.isVisible()), "phones show one view at a time instead");
    await expect(page.locator("[data-testid=code-editor] .cm-content")).toBeVisible();
    await away.click();
    await expect(page.locator("[data-testid=code-editor] .cm-content")).toBeHidden();
    // Either tab brings it back, on that tab.
    await page.getByRole("tab", { name: "AI helper", exact: true }).click();
    await expect(page.getByTestId("ai-panel")).toBeVisible();
    await expect(page.getByRole("button", { name: "Put the panel away" })).toBeVisible();
  });

  test("the voice pill waits at the bottom of the lab and fits the screen", async ({ page }) => {
    await page.goto(`/en/workspace/${SLUG}`);
    await expect(page.getByRole("button", { name: "Run simulation" })).toBeVisible();
    // Only a browser that can listen shows it.
    const canListen = await page.evaluate(
      () => "SpeechRecognition" in window || "webkitSpeechRecognition" in window,
    );
    test.skip(!canListen, "this browser has no speech recognition");
    const pill = page.getByRole("button", { name: "Talk to me" });
    await expect(pill).toBeVisible();
    const box = (await pill.boundingBox())!;
    const height = page.viewportSize()!.height;
    expect(box.y + box.height).toBeLessThanOrEqual(height);
    expect(box.y).toBeGreaterThan(height - 120);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

const CODE_KEY = `cirkit:code:${SLUG}`;
const projectCode = getStarterProject(SLUG)!.referenceCode!;

/** Opens the workspace with some code saved on the device (or the project's own), on the code panel. */
async function openCode(page: Page, code?: string, locale: "en" | "ur" = "en") {
  await page.goto(`/${locale}/workspace/${SLUG}`);
  await page.evaluate(
    ([key, value]) => (value ? localStorage.setItem(key, value) : localStorage.removeItem(key)),
    [CODE_KEY, code ?? null] as const,
  );
  await page.reload();
  // Wait for the lab to draw before asking whether the Code tab is showing (isVisible does not wait).
  await expect(page.getByRole("button", { name: /Run simulation|سمیولیشن چلائیں/ })).toBeVisible();
  // On a phone the code is behind a tab.
  const tab = page.getByRole("tab", { name: locale === "en" ? "Code" : "کوڈ" });
  if (await tab.isVisible()) await tab.click();
  await expect(page.locator("[data-testid=code-editor] .cm-content")).toBeVisible();
}

const explainCard = (page: Page) => page.getByTestId("explain-card");

/** Editing code means compiling it for real: these tests need `pnpm compiler` running. */
async function compilerUp() {
  try {
    return (await fetch("http://127.0.0.1:3300/health", { signal: AbortSignal.timeout(2000) })).ok;
  } catch {
    return false;
  }
}

test.describe("code editor", () => {
  test("edited code runs: with DRY at 300 the LED lights at 350", async ({ page }) => {
    test.skip(!(await compilerUp()), "needs the compile service (pnpm compiler)");
    await openCode(page, projectCode.replace("DRY = 520", "DRY = 300"));
    await expect(page.getByRole("button", { name: "Back to the project code" })).toBeVisible();
    await run(page);
    // The slider starts at 350, which is now above DRY: dry, so the LED lights.
    await expect(serial(page)).toContainText("350", { timeout: 20_000 });
    await expect(ledOn(page)).toHaveCount(1, { timeout: 5000 });
  });

  test("a missing ; marks the line and explains it in plain words", async ({ page }) => {
    test.skip(!(await compilerUp()), "needs the compile service (pnpm compiler)");
    await openCode(page);
    // Line 8 is "  pinMode(LED, OUTPUT);": delete the ; at its end.
    await page.locator(".cm-line").nth(7).click();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await page.getByRole("button", { name: "Run simulation" }).click();

    const banner = page.getByTestId("problem-banner");
    await expect(banner).toContainText("missing a ;", { timeout: 20_000 });
    await expect(banner).toContainText("expected ';'");
    await expect(page.locator(".cm-lintRange-error")).not.toHaveCount(0);

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Back to the project code" }).click();
    await expect(page.getByRole("button", { name: "Back to the project code" })).toHaveCount(0);
  });

  test("a blank project runs its starter sketch", async ({ page }) => {
    await page.goto("/en/workspace/blank");
    await page.evaluate(() => localStorage.removeItem("cirkit:code:blank"));
    await page.reload();
    await run(page);
    await expect(serial(page)).toContainText("Hello from my Uno!", { timeout: 10_000 });
  });

  test("Explain this code, then show a part of it in the code", async ({ page }) => {
    await openCode(page);
    await page.getByRole("button", { name: "Explain this code" }).click();
    await expect(explainCard(page).locator("ol > li")).toHaveCount(5);
    await expect(explainCard(page)).toContainText("works without internet");

    await explainCard(page).getByRole("button", { name: "Show Lines 16–21 in the code" }).click();
    const selected = await page.evaluate(() => window.getSelection()?.toString() ?? "");
    expect(selected).toContain("if (moisture > DRY)");

    await page.getByRole("button", { name: "Close the explanation" }).click();
    await expect(explainCard(page)).toHaveCount(0);
  });

  test("Explain only the selected lines", async ({ page }) => {
    await openCode(page);
    await page.locator(".cm-line").nth(1).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("Shift+ArrowDown");
    await page.keyboard.press("Shift+ArrowDown");
    await page.getByRole("button", { name: "Explain lines 2–3" }).click();
    await expect(explainCard(page).locator("ol > li")).toHaveCount(1);
    await expect(explainCard(page)).toContainText("Names for pins and numbers");
  });

  test("Explain works in Urdu and the panel still fits", async ({ page }) => {
    await openCode(page, undefined, "ur");
    await page.getByRole("button", { name: "یہ کوڈ سمجھائیں" }).click();
    await expect(explainCard(page)).toContainText("مٹی کتنی گیلی ہے");
    await expect(explainCard(page).locator("ol > li")).toHaveCount(5);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a live answer carries a warning, and goes stale when the code changes", async ({
    page,
  }) => {
    // The live tutor is faked here: no API key or internet in tests.
    await page.route("**/api/tutor/explain", (route) =>
      route.fulfill({
        json: {
          ok: true,
          source: "live",
          explanation: {
            summary: "This version beeps the buzzer twice as often.",
            sections: [
              { fromLine: 2, toLine: 5, title: "Names", text: "These lines name the pins." },
            ],
          },
        },
      }),
    );
    await openCode(page, projectCode.replace("delay(1000)", "delay(500)"));
    await page.getByRole("button", { name: "Explain this code" }).click();
    await expect(explainCard(page)).toContainText("It can make mistakes");

    await page.locator(".cm-line").nth(0).click();
    await page.keyboard.press("End");
    await page.keyboard.type("!");
    await expect(explainCard(page)).toContainText("You changed the code");
  });

  test("tutor problems are explained, not hidden", async ({ page }) => {
    await page.route("**/api/tutor/explain", (route) =>
      route.fulfill({ status: 503, json: { ok: false, reason: "busy" } }),
    );
    await openCode(page);
    await page.getByRole("button", { name: "Explain this code" }).click();
    await expect(explainCard(page).getByRole("alert")).toContainText("The tutor is busy");
  });
});

// The AI helper (M4). Demo mode replays the recorded Thirsty Plant Alarm run, ~350 ms between
// events, and the tests run in the simulator for real, so each flow takes a while.
const AI_TIMEOUT = 90_000;
const choice = (page: Page) => page.getByTestId("ai-choice");
const wire = (page: Page, id: string) => page.locator(`[data-wire="${id}"]`);

/** On a phone the circuit and the AI helper are behind tabs. */
async function showTab(page: Page, name: string) {
  const tab = page.getByRole("tab", { name, exact: true });
  if (await tab.isVisible()) await tab.click();
}

/** From Home's idea box to the plan, then "Build it together" until the D7 test fails. */
async function buildUntilFailure(page: Page) {
  await page.goto("/en");
  await page.getByLabel("Your idea").fill("tell me when my plant needs water");
  await page.getByRole("button", { name: "Plan it with me" }).click();
  await page.waitForURL(/\/en\/workspace\/new\?idea=/);

  await expect(page.getByTestId("plan-card")).toContainText("Thirsty Plant Alarm");
  await expect(choice(page)).toContainText("Shall we build this plan?");
  await page.getByRole("button", { name: /Build it together/ }).click();

  await expect(choice(page)).toContainText("A test failed", { timeout: 60_000 });
  await expect(page.getByTestId("test-results").last()).toContainText("Nothing is wired to pin D8");
  await expect(wire(page, "uno.D7-led1.A")).toBeAttached();
}

test.describe("AI helper", () => {
  test.setTimeout(AI_TIMEOUT);
  // The fastest building speed (the pace meter's rabbit end), so each flow fits its time limit.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("cirkit:pace", "5"));
  });

  test("an idea from Home is planned, built, tested, and the AI fixes the D7 wire", async ({
    page,
  }) => {
    await buildUntilFailure(page);
    await page.getByRole("button", { name: /AI, find and fix it/ }).click();

    await expect(choice(page)).toContainText("now every test passes", { timeout: 60_000 });
    await expect(wire(page, "uno.D8-led1.A")).toBeAttached();
    await expect(wire(page, "uno.D7-led1.A")).toHaveCount(0);
    await page.getByRole("button", { name: /Looks good, keep it/ }).click();
    await expect(page.getByTestId("ai-note-aiFixed")).toBeVisible();

    // Not saved: an AI-built project leaves nothing on the device (no login yet).
    const saved = await page.evaluate(() =>
      Object.keys(localStorage).filter((k) => k.endsWith(":new")),
    );
    expect(saved).toEqual([]);
  });

  test("the student finds the mistake themselves and is praised", async ({ page }) => {
    await buildUntilFailure(page);
    await page.getByRole("button", { name: "I want to look myself" }).click();
    await expect(page.getByTestId("ai-note-youLook")).toBeVisible();

    // Move the LED wire from D7 to D8 on the canvas.
    await showTab(page, "Circuit");
    await wire(page, "uno.D7-led1.A").dispatchEvent("pointerdown");
    await page.getByRole("button", { name: "Remove wire" }).click();
    await page.locator('[data-pin="uno.D8"]').dispatchEvent("pointerdown");
    await page.locator('[data-pin="led1.A"]').dispatchEvent("pointerdown");
    await expect(wire(page, "uno.D8-led1.A")).toBeAttached();

    await showTab(page, "AI helper");
    await page.getByRole("button", { name: "Test again" }).click();
    await expect(page.getByTestId("ai-note-youFixed")).toBeVisible({ timeout: 30_000 });
    await expect(choice(page)).toHaveCount(0);
  });

  test("Guide me in Urdu: steps to tick, no parts placed, and a kind 'not yet'", async ({
    page,
  }) => {
    await page.goto(`/ur/workspace/new?idea=${encodeURIComponent("پودے کو پانی کا الارم")}`);
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(choice(page)).toBeVisible({ timeout: 30_000 });
    await page.getByRole("button", { name: /رہنمائی کریں/ }).click();

    const steps = page.getByTestId("guide-steps");
    await expect(steps.getByRole("checkbox")).toHaveCount(5, { timeout: 30_000 });
    await steps.getByRole("checkbox").first().check();
    await expect(steps).toContainText("مکمل");
    await expect(page.locator("[data-component]")).toHaveCount(0);

    // Nothing wired yet: the test fails, says why, and offers no AI fix.
    await page.getByRole("button", { name: "میرا سرکٹ ٹیسٹ کریں" }).click();
    await expect(page.getByTestId("ai-note-notYet")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "دوبارہ آزمائیں" })).toBeVisible();
    await expect(choice(page)).toHaveCount(0);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a starter project's AI tab starts a new project and leaves the starter circuit alone", async ({
    page,
  }) => {
    await open(page);
    // Phone: the AI helper tab. Wide screens: the Code | AI helper switch (also tabs).
    await showTab(page, "AI helper");
    await expect(page.getByText("The circuit you have here stays as it is.")).toBeVisible();
    await page.getByLabel("What do you want to build?").fill("a night light");
    await page.getByRole("button", { name: "Start a new project with the AI" }).click();
    await page.waitForURL(/\/en\/workspace\/new\?idea=a%20night%20light/);
    // Typed in the lab, the idea is planned in the lab (no plan page): a night light.
    await expect(page.getByText("An Automatic Night Light can do that").first()).toBeVisible({
      timeout: 30_000,
    });
    const saved = await page.evaluate((key) => localStorage.getItem(key), `cirkit:circuit:${SLUG}`);
    expect(saved).toBeNull();
  });
});
