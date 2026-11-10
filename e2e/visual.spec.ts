import { test, expect } from "@playwright/test";

// Visual regression baselines: both themes at phone and desktop sizes (Chromium only, for stable pixels).
// The font is pinned to Liberation Sans (installed by `playwright install --with-deps`) so baselines match across machines.
for (const theme of ["dark", "light"] as const) {
  for (const [label, viewport] of [["phone", { width: 360, height: 740 }], ["desktop", { width: 1440, height: 900 }]] as const) {
    test(`home ${theme} ${label}`, async ({ page }, info) => {
      test.skip(info.project.name !== "chromium", "baselines are recorded on desktop Chromium only");
      await page.setViewportSize(viewport);
      await page.addInitScript((t) => localStorage.setItem("driftmail.settings.v1", JSON.stringify({ theme: t, reducedMotion: true })), theme);
      await page.goto("/");
      // Pin the font: system-ui resolves differently across CI runner images, which shifted whole layouts.
      await page.addStyleTag({ content: ":root{--dm-font:'Liberation Sans',sans-serif !important}" });
      await page.evaluate(() => document.fonts.ready);
      await expect(page.getByTestId("catch")).toBeVisible();
      await page.waitForTimeout(400);
      await expect(page).toHaveScreenshot(`home-${theme}-${label}.png`, { mask: [page.locator(".tide-chip")], maxDiffPixelRatio: 0.01 });
    });
  }
}
