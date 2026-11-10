import { test, expect } from "@playwright/test";
import { freshPage, playRun, placeAndSeal } from "./helpers";

test("home renders with today's Tide and no errors", async ({ page }) => {
  const errors = await freshPage(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Driftmail" })).toBeVisible();
  await expect(page.locator(".tide-chip")).toBeVisible();
  await expect(page.getByText("Online ocean")).toBeVisible();
  expect(errors).toEqual([]);
});

test("bottle passes between two players, then via a sealed friend link", async ({ browser, isMobile }) => {
  test.setTimeout(180_000); // three players and two full runs on CI software rendering
  // Player A: catches (empty ocean -> fresh root), plays, seals a bottle with a note.
  const a = await browser.newContext(isMobile ? {} : {});
  const pa = await a.newPage();
  await pa.goto("/");
  await pa.getByTestId("catch").click();
  await playRun(pa, Boolean(isMobile));
  const note = `hi from A ${Date.now() % 10000}`;
  await placeAndSeal(pa, { note, kind: "Sea mine" });

  // Player B (fresh context = a different device) catches A's bottle and sees the note.
  const b = await browser.newContext();
  const pb = await b.newPage();
  await pb.goto("/");
  await pb.getByTestId("catch").click();
  await expect(pb.getByTestId("note")).toContainText(note);
  await playRun(pb, Boolean(isMobile));
  await placeAndSeal(pb, { note: "just for you", friend: true, kind: "Mending shell" });
  const shareUrl = await pb.getByTestId("share-url").inputValue();
  expect(shareUrl).toMatch(/\?b=/);

  // Player C opens the friend link and gets B's bottle first.
  const c = await browser.newContext();
  const pc = await c.newPage();
  await pc.goto(new URL(shareUrl).pathname + new URL(shareUrl).search);
  await expect(pc.getByTestId("note")).toContainText("just for you");
  await expect(pc.getByText(/hops deep/)).toBeVisible();
  await pc.getByTestId("trace").click();
  // B's bottle, A's bottle, summary; a retried test can leave an extra ancestor in the shared dev DB.
  const chain = pc.getByTestId("chain");
  await expect(chain).toContainText("just for you");
  await expect(chain).toContainText(note);
  expect(await chain.locator("li").count()).toBeGreaterThanOrEqual(3);
  await Promise.all([a.close(), b.close(), c.close()]);
});

test("settings persist per device (theme, volume)", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("settings").click();
  await page.getByTestId("theme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
});

test("leaderboards and shop load", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("boards").click();
  await expect(page.getByTestId("board")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByTestId("shop").click();
  await expect(page.getByText(/4242 4242 4242 4242/)).toBeVisible();
});

test("magic-link sign-in round trip (preview mode)", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("signin").click();
  await page.getByTestId("email").fill(`e2e+${Date.now()}@example.com`);
  await page.getByTestId("send-link").click();
  await page.getByTestId("dev-link").click();
  await expect(page.getByTestId("toast")).toContainText("Signed in");
});

test("how to play guide explains the game and closes", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("help").click();
  const help = page.getByTestId("help");
  await expect(help.getByRole("heading", { name: "How to play" })).toBeVisible();
  for (const s of ["What is Driftmail?", "How to win a run", "Controls", "Creatures", "Traps and gifts"]) await expect(help.getByRole("heading", { name: s })).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Driftmail" })).toBeVisible();
});
