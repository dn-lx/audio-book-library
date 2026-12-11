import { test } from "node:test";
import assert from "node:assert/strict";
import {
  coverColors,
  defaultLook,
  isDark,
  knownLook,
  lookColors,
  lookKey,
  looks,
  readerColors,
} from "../apps/mobile/look";
import { looks as webLooks } from "../apps/web/lib/look";
import { bookTextHtml } from "../apps/mobile/book-text-html";
import { paginateReading, readingAppearance } from "../packages/core/src";

const ids = ["shelf", "room", "studio"] as const;
const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const readable = (ink: string, ground: string, where: string) => {
  const [low, high] = [luminance(ink), luminance(ground)].sort((a, b) => a - b);
  const ratio = (high + 0.05) / (low + 0.05);
  assert.ok(
    ratio >= 4.5,
    `${where}: ${ink} on ${ground} is ${ratio.toFixed(2)}`,
  );
};

test("mobile themes match the web list, with Open Shelf as the default", () => {
  assert.equal(defaultLook, "shelf");
  assert.equal(lookKey, "pagechime.look");
  assert.equal(knownLook(null), "shelf");
  assert.equal(knownLook("neon"), "shelf");
  for (const id of ids) assert.equal(knownLook(id), id);
  const shared = (l: (typeof webLooks)[number] | (typeof looks)[number]) => [
    l.id,
    l.name,
    l.detail,
    [...l.headline],
    [...l.swatch],
  ];
  assert.deepEqual(looks.map(shared), webLooks.map(shared));
});

test("Night Studio stays dark while the other themes keep paper and night", () => {
  assert.equal(isDark("studio", "paper"), true);
  assert.deepEqual(
    lookColors("studio", "paper"),
    lookColors("studio", "night"),
  );
  for (const id of ["shelf", "room"] as const) {
    assert.equal(isDark(id, "paper"), false);
    assert.equal(isDark(id, "night"), true);
    assert.notEqual(lookColors(id, "paper").bg, lookColors(id, "night").bg);
  }
});

test("theme text colours meet 4.5:1", () => {
  for (const id of ids)
    for (const theme of ["paper", "night"]) {
      const c = lookColors(id, theme),
        at = `${id} ${theme}`;
      for (const ground of [c.bg, c.paper]) {
        readable(c.ink, ground, at);
        readable(c.muted, ground, at);
        readable(c.error, ground, at);
      }
      readable(c.accentDeep, c.soft, at);
      readable(c.onAccent, c.accent, at);
      for (const surface of ["paper", "sepia", "night"] as const) {
        const r = readerColors(id, theme, surface),
          where = `${at} reader ${surface}`;
        readable(r.ink, r.paper, where);
        readable(r.muted, r.paper, where);
        readable(r.ink, r.highlight, where);
        readable(r.spokenInk, r.spoken, where);
        readable(r.onAccent, r.accent, where);
      }
    }
});

test("covers are readable and keep the web colour for a book", () => {
  for (const look of ["shelf", "studio"] as const)
    for (const id of ["a", "b", "c", "d"]) {
      const c = coverColors(look, id);
      readable(c.ink, c.background, `${look} cover ${id}`);
    }
  // "a" is 97, so the web picks tone 1.
  assert.equal(coverColors("shelf", "a").background, "#14532d");
});

test("the book page takes theme colours and bundled fonts", () => {
  const html = bookTextHtml(
    paginateReading([{ text: "Some words." }], 80)[0],
    "Title",
    0,
    true,
    readingAppearance(null),
    [],
    -1,
    readerColors("studio", "paper", "paper"),
    "",
    [],
    {
      face: "@font-face{font-family:pc-reading;src:url(data:font/ttf;base64,AA)}",
      reading: "pc-reading,sans-serif",
      sans: "pc-sans,sans-serif",
      display: "pc-display,sans-serif",
      weight: 700,
    },
  );
  assert.match(html, /@font-face\{font-family:pc-reading/);
  assert.match(html, /font-family:pc-reading,sans-serif/);
  assert.match(html, /700 28px\/1\.2 pc-display/);
  assert.match(html, /\.spoken-word\{background:#c6f26a;color:#101418/);
});
