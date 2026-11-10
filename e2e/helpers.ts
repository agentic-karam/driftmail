import { expect, type Page } from "@playwright/test";

export async function freshPage(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

/** Plays a run to its end with the e2e autopilot, after a few seconds of real input. */
export async function playRun(page: Page, isMobile: boolean): Promise<void> {
  await page.getByTestId("start-run").click();
  await expect(page.locator("#stage canvas")).toBeVisible({ timeout: 30_000 }); // texture bake is slow on CI software GL
  await page.waitForFunction(() => Boolean((window as any).driftmailE2E));
  const before = await page.evaluate(() => (window as any).driftmailE2E.probe());
  if (isMobile) {
    const box = (await page.locator("#stage").boundingBox())!;
    const x = box.x + box.width * 0.3, y = box.y + box.height * 0.6;
    const cdp = page.context();
    void cdp;
    await page.touchscreen.tap(x, y);
    await page.dispatchEvent("#stage canvas", "pointerdown", { pointerType: "touch", pointerId: 7, clientX: x, clientY: y, isPrimary: true, button: 0 });
    for (let i = 1; i <= 10; i++) await page.dispatchEvent("#stage canvas", "pointermove", { pointerType: "touch", pointerId: 7, clientX: x, clientY: y - i * 6, isPrimary: true });
    await page.waitForTimeout(1200);
    await page.dispatchEvent("#stage canvas", "pointerup", { pointerType: "touch", pointerId: 7, clientX: x, clientY: y - 60, isPrimary: true });
  } else {
    await page.bringToFront(); // a second context can leave this page backgrounded (rAF paused) on WebKit
    await page.keyboard.down("KeyW");
    // Hold until the sim has advanced and the player moved, rather than a fixed sleep (slow CI WebKit).
    await expect.poll(async () => {
      const p = await page.evaluate(() => (window as any).driftmailE2E.probe());
      return p.tick > before.tick && p.y !== before.y;
    }, { timeout: 10_000 }).toBe(true);
    await page.keyboard.up("KeyW");
  }
  const after = await page.evaluate(() => (window as any).driftmailE2E.probe());
  expect(after.tick).toBeGreaterThan(before.tick);
  expect(after.y).not.toBe(before.y); // the player actually moved under real input
  await page.evaluate(() => (window as any).driftmailE2E.autopilot());
  await expect(page.getByTestId("seal")).toBeVisible({ timeout: 60_000 });
}

/** Clicks the minimap until an open-water tile is accepted. */
export async function placeAndSeal(page: Page, opts: { note: string; friend?: boolean; kind?: string }): Promise<void> {
  if (opts.kind) await page.getByRole("radio", { name: opts.kind }).click();
  const map = page.getByTestId("minimap");
  const box = (await map.boundingBox())!;
  for (let gy = 0.15; gy < 0.85; gy += 0.07) {
    for (let gx = 0.15; gx < 0.9; gx += 0.1) {
      await map.click({ position: { x: box.width * gx, y: box.height * gy } });
      if (await page.getByTestId("seal").isEnabled()) break;
    }
    if (await page.getByTestId("seal").isEnabled()) break;
  }
  await page.getByTestId("note-input").fill(opts.note);
  if (opts.friend) await page.getByLabel(/Seal it for a friend/).check();
  const log: string[] = [];
  page.on("console", (m) => log.push(`console.${m.type()}: ${m.text()}`));
  page.on("pageerror", (e) => log.push(`pageerror: ${e.message}\n${e.stack ?? ""}`));
  page.on("request", (r) => { if (r.url().includes("/api/")) log.push(`req ${r.method()} ${r.url()} ${r.postData()?.length ?? 0}B`); });
  page.on("requestfinished", (r) => { if (r.url().includes("/api/")) log.push(`done ${r.url()}`); });
  page.on("requestfailed", (r) => log.push(`FAILED ${r.url()} ${r.failure()?.errorText}`));
  await page.getByTestId("seal").click();
  try {
    await expect(page.getByRole("heading", { name: "Bottle sealed" })).toBeVisible({ timeout: 20_000 });
  } catch (e) {
    console.log(`[seal diagnostics]\n${log.join("\n")}\nseal button: ${await page.getByTestId("seal").textContent()}`);
    throw e;
  }
}
