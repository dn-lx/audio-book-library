// Adding a book: reading text from a GitHub link and turning a PDF into book segments.
import {
  validateBook,
  type NormalizedBookSource,
  type Segment,
} from "@audio-book-library/core";
import { pdfLibrary } from "../../lib/pdf";

export const GITHUB_HINT =
  "Enter a GitHub repository address, like https://github.com/owner/repository.";

export function githubParts(value: string) {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  const parts = url.pathname.split("/").filter(Boolean);
  return url.protocol === "https:" &&
    url.hostname === "github.com" &&
    parts.length >= 2
    ? parts
    : null;
}

/** Fetches a Markdown or text file from GitHub; for a folder it looks for index.md or README.md. */
export async function githubText(value: string) {
  const parts = githubParts(value);
  if (!parts) throw Error(GITHUB_HINT);
  const [owner, repo] = parts;
  const branch = parts[2] === "tree" || parts[2] === "blob" ? parts[3] : "";
  const path = parts.slice(branch ? 4 : 2).join("/");
  const candidates = /\.(md|txt)$/i.test(path)
    ? [path]
    : [
        path && `${path}/index.md`,
        path && `${path}/README.md`,
        "index.md",
        "README.md",
      ].filter(Boolean);
  for (const candidate of candidates) {
    const url = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${candidate.split("/").map(encodeURIComponent).join("/")}`;
    const response = await fetch(
      branch ? `${url}?ref=${encodeURIComponent(branch)}` : url,
      {
        headers: { Accept: "application/vnd.github.raw+json" },
      },
    );
    if (response.ok) return response.text();
  }
  throw Error("Could not find index.md or README.md in that repository.");
}

/** Pulls the text out of a PDF inside the browser. A large vertical gap is treated as a new paragraph. */
export async function preparePdf(pdf: File, id: string) {
  const title =
    pdf.name
      .replace(/\.pdf$/i, "")
      .replace(/[_-]/g, " ")
      .trim() || "Untitled";
  const lib = await pdfLibrary();
  const loading = lib.getDocument({
    data: new Uint8Array(await pdf.arrayBuffer()),
    isEvalSupported: false,
  });
  const doc = await loading.promise.catch(async (error) => {
    await loading.destroy();
    throw error;
  });
  const segments: Segment[] = [];
  try {
    if (doc.numPages > 500)
      throw Error("Choose a PDF with 500 pages or fewer.");
    for (let page = 1; page <= doc.numPages; page++) {
      const { items } = await (await doc.getPage(page)).getTextContent();
      let paragraph: string[] = [];
      let lineY: number | undefined;
      let lineHeight = 0;
      function finishParagraph() {
        const text = paragraph.join(" ").replace(/\s+/g, " ").trim();
        if (text) segments.push({ text, start: 0, end: 0, page });
        paragraph = [];
      }
      for (const item of items) {
        if (!("str" in item)) continue;
        if (!item.str.trim()) {
          if (item.hasEOL) finishParagraph();
          continue;
        }
        const y = item.transform[5];
        if (
          lineY !== undefined &&
          Math.abs(y - lineY) > 1.5 * Math.max(lineHeight, item.height)
        )
          finishParagraph();
        paragraph.push(item.str);
        lineY = y;
        lineHeight = item.height;
      }
      finishParagraph();
    }

    const hasText = segments.some((s) => /[\p{L}\p{N}]/u.test(s.text));
    const paragraphs = segments.map((s) => s.text);
    const source: NormalizedBookSource | null = hasText
      ? {
          schemaVersion: 1,
          id,
          title,
          author: "",
          sourceType: "pdf",
          chapters: [
            {
              id: "chapter-1",
              title,
              paragraphs,
              text: paragraphs.join("\n\n"),
            },
          ],
        }
      : null;
    const book = validateBook({
      // The saved blob is materialized into the reader URL when the book opens.
      id,
      title,
      author: "",
      pdf: pdf.name || "book.pdf",
      pageCount: doc.numPages,
      duration: 0,
      chapters: [
        {
          title,
          audio: "",
          duration: 0,
          firstPage: hasText ? segments[0].page : 1,
          segments: hasText ? segments : [],
        },
      ],
    });
    return { record: { book, pdf, audio: [] }, source };
  } finally {
    await doc.destroy();
  }
}
