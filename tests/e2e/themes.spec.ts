import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.beforeEach(async ({ page }) => {
  const user = await (await page.request.post("/__test/account")).json();
  const response = await page.request.post("/api/reader/login", {
    headers: { Origin: "http://localhost:4174" },
    data: { username: user.username, password: user.password },
  });
  expect(response.ok()).toBe(true);
});

test("Open Shelf is the default and the other themes can be chosen and are remembered", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const html = page.locator("html");
  await expect(html).toHaveAttribute("data-look", "shelf");
  await expect(
    page.getByRole("button", { name: "+ Add book", exact: true }),
  ).toBeVisible();
  for (const [name, look, heading] of [
    ["Reading Room", "room", "Pick up where you left off."],
    ["Night Studio", "studio", "Your listening queue."],
    ["Open Shelf", "shelf", "Read it. Or hear it."],
  ]) {
    await page.getByRole("button", { name: "Themes", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Choose a theme" });
    await dialog.getByRole("radio", { name: new RegExp(name) }).check();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(html).toHaveAttribute("data-look", look);
    await expect(
      page.getByRole("heading", { level: 1, name: heading }),
    ).toBeVisible();
    await expect(page.locator(".featured-book")).toHaveCSS("opacity", "1");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const audit = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    expect(audit.violations).toEqual([]);
    // Night Studio is always dark, so it offers no paper/night switch.
    await expect(
      page.getByRole("button", { name: /^Use (night|paper) theme$/ }),
    ).toHaveCount(look === "studio" ? 0 : 1);
  }
});

test("the wide Open Shelf reader lists chapters beside the page", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "desktop", "Wide screens only");
  await page.goto("/");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  const rail = page.getByRole("navigation", { name: "Chapter list" });
  await rail.getByRole("button", { name: "The next page" }).click();
  const article = page.getByRole("article", { name: "Book text" });
  await expect(article).toContainText("The next page.");
  const [list, text] = [await rail.boundingBox(), await article.boundingBox()];
  expect(list!.x + list!.width).toBeLessThanOrEqual(text!.x);
});
