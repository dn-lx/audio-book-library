import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { resolve } from "node:path";

test.use({ serviceWorkers: "block" });

const wcagTags = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const markdown = "# A Cover Story\n\n## Chapter one\n\nA small story to test the reading room.";
const techJargon = /Qwen3-TTS|Qwen-Audio|Modal|Alibaba/i;

async function signIn(page: Page) {
  const user = await (await page.request.post("/__test/account")).json();
  const response = await page.request.post("/api/reader/login", {
    headers: { Origin: "http://localhost:4174" },
    data: { username: user.username, password: user.password },
  });
  expect(response.ok()).toBe(true);
  await page.goto("/");
}

async function openWizard(page: Page) {
  await page.locator(".section-heading").getByRole("button", { name: "Add a book", exact: true }).click();
  return page.getByRole("dialog", { name: "Add a book" });
}

for (const source of ["GitHub URL", "Paste / Markdown", "PDF"]) {
  test(`${source} always reaches the title, cover and voice step`, async ({ page }) => {
    await signIn(page);
    const dialog = await openWizard(page);
    const cards = dialog.getByRole("group", { name: "Source type" });
    await expect(cards.getByRole("button")).toHaveCount(3);
    await expect(cards.getByText(/ZIP|Colab/i)).toHaveCount(0);
    await cards.getByRole("button", { name: source, exact: true }).click();
    if (source === "GitHub URL") {
      await page.route("https://api.github.com/repos/example/books/contents/**", route => route.fulfill({
        contentType: "text/plain", body: markdown, headers: { "Access-Control-Allow-Origin": "*" },
      }));
      await dialog.getByRole("textbox", { name: "GitHub URL" }).fill("https://github.com/example/books");
    } else if (source === "Paste / Markdown") {
      await dialog.getByLabel("Upload text", { exact: true }).setInputFiles({
        name: "story.md", mimeType: "text/markdown", buffer: Buffer.from(markdown),
      });
      await expect(dialog.getByText(/story.md ·/)).toBeVisible();
    } else {
      await expect(dialog.getByLabel("Audio files")).toHaveCount(0);
      await expect(dialog.getByLabel(/Timing JSON/)).toHaveCount(0);
      await expect(dialog.locator('input[type="file"]')).toHaveCount(1);
      await dialog.getByLabel("Book PDF", { exact: true }).setInputFiles(resolve("tests/fixtures/book.pdf"));
    }

    await expect(dialog.getByRole("button", { name: "Create Audiobook", exact: true })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Continue", exact: true }).click();
    await expect(dialog.getByRole("heading", { name: "Title, Cover & Voice" })).toBeFocused();
    await expect(dialog.locator(".wizard-stepper .is-done")).toHaveCount(1);
    await expect(dialog.getByLabel("Title", { exact: true })).toHaveValue(source === "PDF" ? "book" : "A Cover Story");
    await expect(dialog.getByRole("button", { name: "Create Audiobook", exact: true })).toBeVisible();
  });
}

test("a PDF with no selectable text opens in the original PDF view", async ({ page }) => {
  await signIn(page);
  const dialog = await openWizard(page);
  await dialog.getByRole("button", { name: "PDF", exact: true }).click();
  // One page with a filled rectangle and no text operators.
  const stream = "0 0 0 rg 10 10 100 100 re f\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const offset = pdf.length;
    pdf += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return String(offset).padStart(10, "0") + " 00000 n \n";
  });
  const xref = pdf.length;
  pdf += `xref\n0 5\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  await dialog.getByLabel("Book PDF").setInputFiles({ name: "Scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(pdf) });
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog.getByText(/PDF has no selectable text/)).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Voice", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Save & read" }).click();
  await expect(page.getByRole("region", { name: "Original PDF page" }).locator("canvas")).toBeVisible();
});

test("the cover colour survives saving and reloading the shelf", async ({ page }, info) => {
  await signIn(page);
  const dialog = await openWizard(page);
  await dialog.getByRole("button", { name: "Paste / Markdown" }).click();
  await dialog.getByLabel("Paste text").fill(markdown);
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await dialog.getByRole("radio", { name: "Plum" }).check();
  await dialog.getByLabel("Title", { exact: true }).fill("The Plum Book");
  await dialog.getByLabel("Author", { exact: true }).fill("A. Reader");
  const preview = dialog.locator(".cover-preview .book-cover");
  await expect(preview).toHaveAttribute("data-tone", "4");
  await expect(preview).toContainText("The Plum Book");
  await expect(preview).toContainText("A. Reader");
  await dialog.locator(".modal-body").evaluate(body => body.scrollTo({ top: 0, behavior: "instant" }));
  await dialog.screenshot({ path: info.outputPath("cover-studio.png") });
  await dialog.getByRole("button", { name: "Read without audio" }).click();
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await expect(page.locator(".library-main")).toBeVisible();
  await expect(page).not.toHaveURL(/#read=/);
  await page.reload();
  await expect(page.locator(".library-main .featured-book").first()).toBeVisible({ timeout: 15000 });
  const card = page.locator(".featured-book").filter({ has: page.getByRole("heading", { name: "The Plum Book" }) });
  await expect(card.locator(".book-cover")).toHaveAttribute("data-tone", "4");
});

test("narration shows voice labels and silently selects the primary narrator", async ({ page }) => {
  await page.route("**/books/demo/book.json", async route => {
    const response = await route.fetch();
    const book = await response.json();
    await route.fulfill({ json: { ...book, voice: "Qwen-Audio 3.1 Plus · Warm Storyteller" } });
  });
  await page.route("**/api/reader/narration/engines", async route => {
    const response = await route.fetch();
    const catalog = await response.json();
    const engines = [...catalog.engines].sort((a, b) => Number(a.id === "qwen-audio-plus") - Number(b.id === "qwen-audio-plus"));
    await route.fulfill({ json: { ...catalog, free: true, engines } });
  });
  let submittedEngine: string | undefined;
  await page.route("**/api/reader/jobs", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON();
    submittedEngine = body.engine;
    await route.fulfill({ json: { job: { bookId: body.bookId, status: "queued", progressPct: 0 } } });
  });
  await signIn(page);
  const dialog = await openWizard(page);
  await dialog.getByRole("button", { name: "Paste / Markdown" }).click();
  await dialog.getByLabel("Paste text").fill(markdown);
  await dialog.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(dialog.getByRole("group", { name: "Voice", exact: true })).toBeVisible();
  await expect(dialog.getByRole("group", { name: "Engine", exact: true })).toHaveCount(0);
  await expect(dialog).not.toContainText(techJargon);
  await expect(dialog.locator(".credit-summary, .voice-price")).toHaveCount(0);
  await expect(dialog.getByText(/Measured, calm & reflective/)).toBeVisible();
  await dialog.getByRole("button", { name: "Create Audiobook", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Creating Audio" })).toBeFocused();
  await expect(dialog.getByRole("progressbar")).toBeVisible();
  expect(submittedEngine).toBe("qwen-audio-plus");
  await dialog.getByRole("button", { name: "Back to library" }).click();
  await expect(page.locator(".featured-book").filter({ hasText: "A Cover Story" })).toBeVisible();
  await expect(page.locator(".book-metadata").getByText("Warm Storyteller")).toBeVisible();
  for (const card of await page.locator(".featured-book").all()) await expect(card).not.toContainText(techJargon);
});

test("returning to the library hides the player and pauses playback", async ({ page }) => {
  await signIn(page);
  const player = page.getByRole("region", { name: "Audiobook player" });
  await expect(player).toHaveCount(0);
  await page.getByRole("button", { name: "Listen to A Quiet Beginning" }).click();
  await expect(player).toBeVisible();
  await expect(player.getByRole("button", { name: "Pause narration", exact: true })).toBeVisible();
  await page.evaluate(() => {
    const pause = HTMLMediaElement.prototype.pause;
    HTMLMediaElement.prototype.pause = function () {
      if (!this.paused) document.documentElement.dataset.testAudioPaused = "true";
      pause.call(this);
    };
  });
  await page.getByRole("button", { name: "Library", exact: true }).click();
  await expect(page.locator(".library-main")).toBeVisible();
  await expect(player).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("data-test-audio-paused", "true");
  await page.locator(".featured-book").first().getByRole("button", { name: /^(Read|Continue)$/ }).click();
  await expect(player.getByRole("button", { name: "Play narration", exact: true })).toBeVisible();
});

test("About explains technology, storage and database accessibly", async ({ page }, info) => {
  const width = info.project.name === "mobile" ? 390 : 1440;
  await page.setViewportSize({ width, height: 900 });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("link", { name: "How PageChime works" }).click();
  await expect(page).toHaveURL(/\/about\/$/);
  await expect(page.getByRole("heading", { name: "Technologies We Use" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Where Everything Is Saved" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "About the Database" })).toBeVisible();
  const tables = page.getByRole("region", { name: "Database tables" });
  await expect(tables.getByRole("row")).toHaveCount(10);
  await tables.focus();
  await expect(tables).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await page.screenshot({ path: info.outputPath("about.png"), fullPage: true });

  await page.getByRole("button", { name: "Themes", exact: true }).click();
  await page.getByRole("radio", { name: /Night Studio/ }).check();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-look", "studio");
  expect((await new AxeBuilder({ page }).withTags(wcagTags).analyze()).violations).toEqual([]);
  await page.getByRole("link", { name: "Back to library" }).click();
  await expect(page).toHaveURL(/\/$/);
  expect(errors).toEqual([]);
});
