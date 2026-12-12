/**
 * The text of a book before it has audio: title, chapters and paragraphs.
 * The web import dialog creates it; the server checks it before making audio.
 */
export type SourceKind = "github" | "pdf" | "photos" | "epub" | "url" | "text";
export type VoicePreference = {
  engine: "chatterbox" | "qwen" | "kokoro";
  presetId?: string;
  sampleFile?: string;
  label?: string;
};
export type NormalizedChapter = {
  id: string;
  title: string;
  text: string;
  paragraphs: string[];
};
export type NormalizedBookSource = {
  schemaVersion: 1;
  id: string;
  title: string;
  author: string;
  sourceType: SourceKind;
  voicePreference?: VoicePreference;
  chapters: NormalizedChapter[];
  cover?: string;
};

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "book";
const clean = (s: string) =>
  s
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_`]/g, "")
    .trim();
/** The first "#" heading is the title ("Title by Author"); each "##" heading starts a chapter. */
export function parseMarkdownToSource(
  markdown: string,
  options: {
    title?: string;
    author?: string;
    sourceType?: SourceKind;
    slug?: string;
  } = {},
): NormalizedBookSource {
  const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
  const header = lines.findIndex((line) => /^#\s+\S/.test(line));
  const heading = header < 0 ? "" : clean(lines[header].replace(/^#\s+/, ""));
  if (header >= 0) lines.splice(header, 1);
  const match = heading.match(/^(.*?)\s+by\s+(.+)$/i);
  const title =
    options.title?.trim() || (match ? match[1] : heading) || "Untitled";
  const author = options.author?.trim() || (match ? match[2] : "");
  const sections: { title: string; lines: string[] }[] = [];
  let current = { title, lines: [] as string[] };
  for (const line of lines) {
    const chapter = line.match(/^##\s+(.+?)\s*#*\s*$/);
    if (chapter) {
      if (current.lines.some((s) => s.trim())) sections.push(current);
      current = { title: clean(chapter[1]), lines: [] };
    } else if (!/^\s*\[[^\]]+\]\([^)]*\)\s*$/.test(line))
      current.lines.push(line);
  }
  if (current.lines.some((s) => s.trim()) || !sections.length)
    sections.push(current);
  const chapters = sections.map((section, i) => {
    const paragraphs = section.lines
      .join("\n")
      .split(/\n\s*\n/)
      .map((p) => clean(p.replace(/\n/g, " ")))
      .filter(Boolean);
    return {
      id: `chapter-${i + 1}`,
      title: section.title,
      paragraphs,
      text: paragraphs.join("\n\n"),
    };
  });
  return {
    schemaVersion: 1,
    id: slugify(options.slug || title),
    title,
    author,
    sourceType: options.sourceType || "text",
    chapters,
  };
}
export function validateNormalizedSource(input: unknown): NormalizedBookSource {
  const fail = (): never => {
    throw new Error("Invalid normalized book source.");
  };
  if (!input || typeof input !== "object" || Array.isArray(input))
    return fail();
  const b = input as NormalizedBookSource;
  if (
    b.schemaVersion !== 1 ||
    typeof b.id !== "string" ||
    !b.id.trim() ||
    typeof b.title !== "string" ||
    !b.title.trim() ||
    typeof b.author !== "string" ||
    !["github", "pdf", "photos", "epub", "url", "text"].includes(
      b.sourceType,
    ) ||
    !Array.isArray(b.chapters) ||
    !b.chapters.length ||
    (b.cover !== undefined && typeof b.cover !== "string")
  )
    return fail();
  const ids = new Set<string>();
  for (const c of b.chapters) {
    if (
      !c ||
      typeof c.id !== "string" ||
      !c.id.trim() ||
      ids.has(c.id) ||
      typeof c.title !== "string" ||
      !c.title.trim() ||
      typeof c.text !== "string" ||
      !Array.isArray(c.paragraphs) ||
      c.paragraphs.some(
        (p) => typeof p !== "string" || !p.trim() || p !== p.trim(),
      ) ||
      c.text !== c.paragraphs.join("\n\n")
    )
      return fail();
    ids.add(c.id);
  }
  if (b.voicePreference !== undefined) {
    const v = b.voicePreference;
    if (
      !v ||
      typeof v !== "object" ||
      !["chatterbox", "qwen", "kokoro"].includes(v.engine) ||
      [v.presetId, v.sampleFile, v.label].some(
        (x) => x !== undefined && typeof x !== "string",
      )
    )
      return fail();
  }
  return b;
}
