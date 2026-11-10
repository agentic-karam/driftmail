import { test, expect } from "@playwright/test";

test("installable PWA works offline for practice runs", async ({ page, context, browserName }) => {
  test.skip(browserName !== "chromium", "service-worker offline checks run on Chromium");
  await page.goto("/");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload(); // let the SW take control
  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 30_000 });
  // Wait until the whole shell, including the lazy Phaser chunk, is precached.
  await page.waitForFunction(async () => {
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) if (/\/assets\/run-/.test(r.url)) return true;
    return false;
  }, null, { timeout: 30_000 });
  const manifest = await page.evaluate(async () => (await fetch("/manifest.webmanifest")).json());
  expect(manifest.display).toBe("standalone");
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Driftmail" })).toBeVisible();
  await expect(page.getByText("Offline: practice chain")).toBeVisible();
  await page.getByTestId("practice").click();
  await page.getByTestId("start-run").click();
  await expect(page.locator("#stage canvas")).toBeVisible();
  await page.waitForFunction(() => (window as any).driftmailE2E?.probe().tick > 30);
});
