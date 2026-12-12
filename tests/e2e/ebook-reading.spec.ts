import { test, expect } from "@playwright/test";
import { login, expectAudioFollow, selectParagraph } from "./ebook-helpers";

test("audio changing chapters brings a detached ebook to the new narration", async ({
  page,
}) => {
  await login(page, "long");
  await page
    .getByRole("button", { name: "Next reading page", exact: true })
    .click();
  await page.getByLabel("Chapter playback position").evaluate((el) => {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!;
    setter.call(el, 7.8);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });
  await page
    .getByRole("button", { name: "Play narration", exact: true })
    .click();
  await expect(page.locator(".player-book")).toContainText("The next page");
  await expect(page.locator(".ebook-heading")).toContainText("Chapter 2 of 2");
  await expectAudioFollow(page, true);
  await page
    .getByRole("button", { name: "Pause narration", exact: true })
    .click();
});

test("untimed books retain manual PDF position after reopening", async ({
  page,
}) => {
  await login(page, "untimed");
  await expect(page.locator("canvas")).toBeVisible();
  await page.getByLabel("PDF page number").fill("2");
  await expect(page.getByLabel("PDF page number")).toHaveValue("2");
  await page.reload();
  await expect(page.getByLabel("PDF page number")).toHaveValue("2");
  await expect(page.locator("canvas")).toBeVisible();
});

test("a chapter without timed text opens its source PDF page without seeking the audio", async ({
  page,
}) => {
  await login(page, "mixed");
  await page
    .getByRole("button", { name: "Next reading page", exact: true })
    .click();
  await expect(page.getByLabel("PDF page number")).toHaveValue("2");
  await expect(page.locator("canvas")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Previous audio chapter", exact: true }),
  ).toBeDisabled();
  await expect(page.getByLabel("Chapter playback position")).toHaveValue("0");
});

test("selected quotations become private highlights and notes and reopen at their text location", async ({
  page,
}, info) => {
  await login(page);
  await selectParagraph(page);
  await page.getByRole("button", { name: "Highlight", exact: true }).click();
  await expect(page.locator(".ebook-prose mark")).toContainText(
    "A quiet beginning.",
  );
  await selectParagraph(page);
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await expect(page.getByRole("dialog")).toContainText("A quiet beginning.");
  await page
    .getByLabel("Your note", { exact: true })
    .fill("A thought attached to this sentence.");
  await page.getByRole("button", { name: "Save note", exact: true }).click();
  await expect(page.locator(".notes-list")).toContainText(
    "A thought attached to this sentence.",
  );
  await page.getByRole("button", { name: "Close dialog", exact: true }).click();
  await page.reload();
  await expect(page.locator(".ebook-prose mark")).toContainText(
    "A quiet beginning.",
  );
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.locator(".notes-list")).toContainText(
    "A thought attached to this sentence.",
  );
  await page
    .getByRole("button", { name: "Open page", exact: true })
    .last()
    .click();
  await expect(page.getByRole("article", { name: "Book text" })).toBeVisible();
  await expect(page.locator("canvas")).toHaveCount(0);
  await page.screenshot({
    path: info.outputPath("ebook-highlight.png"),
    fullPage: true,
  });
});

test("PDF edition survives chapter changes and reload; unlisted saved addresses fall back safely", async ({
  page,
}) => {
  await login(page, "editions");
  await page.getByRole("button", { name: "Original PDF", exact: true }).click();
  await page.getByLabel("PDF edition").selectOption({ label: "Cozy PDF" });
  await expect(page.locator(".pdf-loading")).toHaveCount(0);
  await page.getByRole("button", { name: "Next audio chapter" }).click();
  await expect(page.getByLabel("PDF edition")).toHaveValue(
    "/books/demo/cozy.pdf",
  );
  await page.reload();
  await expect(page.getByLabel("PDF edition")).toHaveValue(
    "/books/demo/cozy.pdf",
  );
  const outside: string[] = [];
  page.on("request", (request) => {
    if (request.url().startsWith("https://unlisted.invalid/"))
      outside.push(request.url());
  });
  await page.evaluate(() => {
    const id = JSON.parse(localStorage.getItem("leaf.reader.session")!).account
      .id;
    localStorage.setItem(
      `leaf.account.${id}.pdf.edition.demo`,
      JSON.stringify("https://unlisted.invalid/private.pdf"),
    );
  });
  await page.reload();
  await expect(page.getByLabel("PDF edition")).toHaveValue(
    "/books/demo/book.pdf",
  );
  await expect(page.locator(".pdf-loading")).toHaveCount(0);
  expect(outside).toEqual([]);
});

test("playback next and previous chapters resynchronize a manually browsed ebook", async ({
  page,
}) => {
  await login(page, "long");
  await page
    .getByRole("button", { name: "Next reading page", exact: true })
    .click();
  await expectAudioFollow(page, false);
  await page
    .getByRole("button", { name: "Next audio chapter", exact: true })
    .click();
  await expect(page.locator(".ebook-heading")).toContainText("Chapter 2 of 2");
  await expect(page.locator("[data-fragment]").first()).toContainText(
    "The next page.",
  );
  await expectAudioFollow(page, true);
  await page
    .getByRole("button", { name: "Previous audio chapter", exact: true })
    .click();
  await expect(page.locator(".ebook-heading")).toContainText("Chapter 1 of 2");
  await expect(page.locator("[data-fragment]").first()).toContainText(
    "Moment 1.",
  );
});
