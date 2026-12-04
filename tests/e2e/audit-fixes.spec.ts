import { test, expect, type Page } from "@playwright/test";

async function signIn(page: Page) {
  const u = await (await page.request.post("/__test/account")).json();
  await page.goto("/");
  await page.getByLabel("Username or email", { exact: true }).fill(u.username);
  await page.getByLabel("Password", { exact: true }).fill(u.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "A Quiet Beginning", exact: true }),
  ).toBeVisible();
}

test("empty sign-in says what is missing", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator(".account-error")).toContainText("Enter your username or email.");
});

test("forms explain bad input, menus close and the header fits at 320 pixels", async ({ page }) => {
  await signIn(page);
  await page.setViewportSize({ width: 320, height: 844 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);

  await page.getByLabel("Account menu").click();
  await page.locator(".account-menu").getByRole("button", { name: "Account", exact: true }).click();
  await expect(page.locator(".account-menu")).not.toHaveAttribute("open", "");
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: /Add (a )?book/ }).first().click();
  await page.getByRole("button", { name: "GitHub URL", exact: true }).click();
  for (const bad of ["", "not-a-url"]) {
    await page.locator("#github-url").fill(bad);
    await page.getByRole("button", { name: /Create audiobook|Next/ }).click();
    await expect(page.locator("#github-error")).toBeVisible();
    await expect(page.locator("#github-error")).not.toContainText("URL':");
  }
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.getByRole("button", { name: "Save note", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Close dialog" }).click();

  await page.getByRole("button", { name: "Themes", exact: true }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("Back returns to the shelf and a reload returns to the book", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: /^(Read|Continue)$/ }).first().click();
  await expect(page.locator(".reader-main")).toBeVisible();
  await expect(page).toHaveURL(/#read=/);
  await page.reload();
  await expect(page.locator(".reader-main")).toBeVisible();
  await page.goBack();
  await expect(page.locator(".library-main")).toBeVisible();
  await expect(page).not.toHaveURL(/#read=/);
  await page.goForward();
  await expect(page.locator(".reader-main")).toBeVisible();
});

test("a guest stays a guest after a reload", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /guest/i }).click();
  await expect(page.locator(".library-main")).toBeVisible();
  await page.reload();
  await expect(page.locator(".library-main")).toBeVisible();
});

test("the audio limit is shown before Create", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: /Add (a )?book/ }).first().click();
  await page.getByRole("button", { name: /Paste/ }).click();
  await page.getByLabel("Paste text").fill("# Long\n\n## One\n\n" + "word ".repeat(5200));
  await page.getByRole("button", { name: /^(Create audiobook|Next)$/ }).click();
  await expect(page.locator(".account-error")).toContainText("up to 5,000 words");
  await expect(page.getByRole("button", { name: "Create Audiobook" })).toHaveCount(0);
});

test("Reading Room book cards keep their text off the border on phones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await signIn(page);
  await page.getByRole("button", { name: "Themes", exact: true }).click();
  await page.getByRole("radio", { name: /Reading Room/ }).check();
  await page.keyboard.press("Escape");
  const card = await page.locator(".featured-book").first().boundingBox();
  const title = await page.locator(".featured-book h3").first().boundingBox();
  expect(title!.x - card!.x).toBeGreaterThanOrEqual(12);
});

test("a bookmark changed on two devices offers both versions on the reading page", async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: /^(Read|Continue)$/ }).first().click();
  await page.getByRole("button", { name: "Bookmark this moment" }).click();
  // Another device edits the same bookmark once it has reached the account.
  await expect.poll(() => page.evaluate(async () => {
    const me = await (await fetch("/api/reader/me")).json();
    const headers = { "Content-Type": "application/json", "X-Reader-Account": me.account.id };
    const { items } = await (await fetch("/api/reader/state", { headers })).json();
    const mark = items.find((item: { key: string }) => item.key.startsWith("bookmark."));
    if (!mark) return 0;
    const response = await fetch("/api/reader/state", { method: "PUT", headers, body: JSON.stringify({ key: mark.key, revision: mark.revision, value: { ...mark.value, text: "Marked on the other device" } }) });
    return response.status;
  })).toBe(200);
  const drawer = async () => {
    await page.locator(".chapter-trigger").click();
    await page.getByRole("button", { name: "Bookmarks", exact: true }).click();
  };
  await drawer();
  await page.getByRole("button", { name: "Remove bookmark" }).click();
  await page.keyboard.press("Escape");
  const choice = page.locator(".sync-banner");
  await expect(choice).toContainText("changed on another device");
  await choice.getByRole("button", { name: "Use the other device’s" }).click();
  await expect(choice).toHaveCount(0);
  await drawer();
  await expect(page.locator(".marks-list")).toContainText("Marked on the other device");
});
