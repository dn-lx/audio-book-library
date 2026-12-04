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
