// Shared setup for these tests.
import { expect, type Page } from "@playwright/test";

export async function login(
  page: Page,
  corpus?:
    | "long"
    | "mixed"
    | "untimed"
    | "editions"
    | "repaired"
    | "voicepages",
) {
  if (corpus)
    await page.context().addCookies([
      {
        name: "reader-test-corpus",
        value: corpus,
        url: "http://localhost:4174",
      },
    ]);
  const u = await (await page.request.post("/__test/account")).json();
  await page.request.post("/api/reader/login", {
    headers: { Origin: "http://localhost:4174" },
    data: { username: u.username, password: u.password },
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Read", exact: true }).click();
  if (corpus !== "untimed")
    await expect(
      page.getByRole("article", { name: "Book text" }),
    ).toBeVisible();
}
export async function savedAnchor(page: Page) {
  return page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem("leaf.reader.session")!).account
      .id;
    return JSON.parse(localStorage.getItem(`leaf.account.${id}.progress.demo`)!)
      .reading;
  });
}
export async function expectAudioFollow(page: Page, following: boolean) {
  await expect(page.getByRole("button", { name: "Follow audio", exact: true }))
    .toHaveAttribute("aria-pressed", String(following));
}
export async function selectParagraph(page: Page) {
  await page
    .locator("[data-fragment]")
    .first()
    .evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const s = window.getSelection()!;
      s.removeAllRanges();
      s.addRange(range);
    });
  await page.locator(".ebook-paper").dispatchEvent("mouseup");
  await expect(
    page.getByRole("region", { name: "Selected quotation" }),
  ).toBeVisible();
}
