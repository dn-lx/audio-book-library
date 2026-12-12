// Shared setup for these tests.
import { expect, type Page } from "@playwright/test";

export const origin = "http://localhost:4174";
export async function user(page: Page) {
  return (await page.request.post("/__test/account")).json();
}
export async function signIn(
  page: Page,
  u: { username: string; password: string },
  navigate = true,
) {
  if (navigate) await page.goto("/");
  const legacy = page.getByRole("button", { name: "Use username", exact: true });
  if (await legacy.isVisible()) await legacy.click();
  await page.getByLabel("Username or email", { exact: true }).fill(u.username);
  await page.getByLabel("Password", { exact: true }).fill(u.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(
    page.getByRole("heading", { name: "A Quiet Beginning", exact: true }),
  ).toBeVisible();
}
export async function menu(page: Page) {
  const button = page.getByRole("button", {
    name: "Open library menu",
    exact: true,
  });
  if (
    !(await page.locator(".sidebar.drawer-open").count()) &&
    (await button.isVisible())
  )
    await button.click();
}
export async function notes(page: Page) {
  const back = page.locator("button.topbar-back");
  if (await back.isVisible()) await back.click();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
}
export async function logout(page: Page) {
  const back = page.locator("button.topbar-back");
  if (await back.isVisible()) await back.click();
  const accountMenu = page.locator("details.account-menu");
  if (await accountMenu.isVisible()) {
    await accountMenu.locator("summary").click();
  } else {
    await menu(page);
  }
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back." }),
  ).toBeVisible();
  // The reader closes immediately; the form becomes available after worker cleanup/revocation.
  await expect(
    page.locator("form").getByRole("button", { name: "Sign in", exact: true }),
  ).toBeEnabled();
}
