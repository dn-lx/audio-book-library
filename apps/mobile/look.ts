/**
 * Theme data for the native app, mirroring apps/web/lib/look.ts and
 * apps/web/app/themes.css. Pure values so Node tests can read it.
 * tests/mobile-look.test.ts checks parity with the web list and contrast.
 */
export const looks = [
  {
    id: "shelf",
    name: "Open Shelf",
    detail: "Bright, bold covers",
    headline: ["Read it.", "Or hear it."],
    swatch: ["#ffffff", "#2743e0", "#ffb4a2"],
  },
  {
    id: "room",
    name: "Reading Room",
    detail: "Warm paper and olive",
    headline: ["Pick up", "where you left off."],
    swatch: ["#f5f3ec", "#65704f", "#b46d48"],
  },
  {
    id: "studio",
    name: "Night Studio",
    detail: "Dark and audio-first",
    headline: ["Your listening", "queue."],
    swatch: ["#101418", "#c6f26a", "#f2a65a"],
  },
] as const;
export type LookId = (typeof looks)[number]["id"];
export const defaultLook: LookId = "shelf";
/** Device-wide, like the web key; deliberately not scoped to an account. */
export const lookKey = "pagechime.look";
export const knownLook = (value: unknown): LookId =>
  looks.find((l) => l.id === value)?.id ?? defaultLook;

export type Colors = {
  bg: string;
  paper: string;
  ink: string;
  muted: string;
  accent: string;
  accentDeep: string;
  onAccent: string;
  soft: string;
  line: string;
  error: string;
};
const lightError = "#a33f30",
  darkError = "#ffab9c";
const roomPaper: Colors = {
  bg: "#f5f3ec",
  paper: "#fffefb",
  ink: "#292e24",
  muted: "#686e60",
  accent: "#65704f",
  accentDeep: "#505b3e",
  onAccent: "#fffefb",
  soft: "#e9eddf",
  line: "#ddded2",
  error: lightError,
};
const roomNight: Colors = {
  bg: "#232820",
  paper: "#2c3228",
  ink: "#eef0e7",
  muted: "#bcc3b2",
  accent: "#b7c69c",
  accentDeep: "#d2dfbb",
  onAccent: "#25301d",
  soft: "#3d4833",
  line: "#48513f",
  error: darkError,
};
const shelfPaper: Colors = {
  bg: "#ffffff",
  paper: "#ffffff",
  ink: "#14161f",
  muted: "#555b6e",
  accent: "#2743e0",
  accentDeep: "#1b30b0",
  onAccent: "#ffffff",
  soft: "#eef0fd",
  line: "#e0e3ef",
  error: lightError,
};
const shelfNight: Colors = {
  bg: "#11131c",
  paper: "#1a1d29",
  ink: "#f1f2f8",
  muted: "#b7bdd0",
  accent: "#9dadff",
  accentDeep: "#c3ccff",
  onAccent: "#10142b",
  soft: "#262c4a",
  line: "#333850",
  error: darkError,
};
const studio: Colors = {
  bg: "#101418",
  paper: "#1a2027",
  ink: "#eef2f5",
  muted: "#a9b6c1",
  accent: "#c6f26a",
  accentDeep: "#daf89f",
  onAccent: "#101418",
  soft: "#28331f",
  line: "#2e3843",
  error: darkError,
};

/** `theme` is the separate paper/night reading setting; Night Studio ignores it. */
export const isDark = (look: LookId, theme: string) =>
  look === "studio" || theme === "night";
export function lookColors(look: LookId, theme: string): Colors {
  if (look === "studio") return studio;
  if (look === "room") return theme === "night" ? roomNight : roomPaper;
  return theme === "night" ? shelfNight : shelfPaper;
}

export type ReaderColors = {
  paper: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
  onAccent: string;
  highlight: string;
  soft: string;
  spoken: string;
  spokenInk: string;
};
type Page = Omit<ReaderColors, "spoken" | "spokenInk">;
const sepia: Page = {
  paper: "#f5ecd9",
  ink: "#42382b",
  muted: "#685b47",
  line: "#d9cbb3",
  accent: "#65704f",
  onAccent: "#fffefb",
  highlight: "#e9d18f",
  soft: "#e8dfc8",
};
const studioPage: Page = {
  paper: "#151b21",
  ink: "#eef2f5",
  muted: "#a9b6c1",
  line: "#2e3843",
  accent: "#c6f26a",
  onAccent: "#101418",
  highlight: "#3d4f1f",
  soft: "#28331f",
};
const pages: Record<LookId, { paper: Page; night: Page }> = {
  room: {
    paper: {
      paper: "#fffefb",
      ink: "#292e24",
      muted: "#5c6254",
      line: "#ddded2",
      accent: "#65704f",
      onAccent: "#fffefb",
      highlight: "#f4e5ab",
      soft: "#e9eddf",
    },
    night: {
      paper: "#292f26",
      ink: "#edf0e5",
      muted: "#bdc5b4",
      line: "#48513f",
      accent: "#b7c69c",
      onAccent: "#292e24",
      highlight: "#575638",
      soft: "#3d4833",
    },
  },
  shelf: {
    paper: {
      paper: "#ffffff",
      ink: "#14161f",
      muted: "#555b6e",
      line: "#e0e3ef",
      accent: "#2743e0",
      onAccent: "#ffffff",
      highlight: "#dbe0fb",
      soft: "#eef0fd",
    },
    night: {
      paper: "#1a1d29",
      ink: "#f1f2f8",
      muted: "#b7bdd0",
      line: "#333850",
      accent: "#9dadff",
      onAccent: "#10142b",
      highlight: "#36407a",
      soft: "#262c4a",
    },
  },
  studio: { paper: studioPage, night: studioPage },
};
const spokenWord: Record<LookId, [string, string]> = {
  shelf: ["#2743e0", "#ffffff"],
  room: ["#ced7b4", "#26301d"],
  studio: ["#c6f26a", "#101418"],
};
export function readerColors(
  look: LookId,
  theme: string,
  surface: "paper" | "sepia" | "night",
): ReaderColors {
  // Night Studio is already dark, so only sepia changes its page.
  const night = look !== "studio" && (theme === "night" || surface === "night");
  const page = night
    ? pages[look].night
    : surface === "sepia"
      ? sepia
      : pages[look].paper;
  const [spoken, spokenInk] = spokenWord[look];
  return { ...page, spoken, spokenInk };
}

const covers = {
  shelf: [
    ["#ffb4a2", "#3a0d05"],
    ["#14532d", "#ffffff"],
    ["#ffd84d", "#2e2400"],
    ["#2743e0", "#ffffff"],
  ],
  studio: [
    ["#f2a65a", "#101418"],
    ["#7fd1c4", "#101418"],
    ["#c6f26a", "#101418"],
    ["#b9a7ff", "#101418"],
  ],
} as const;
/** Same hash as the web cover, so a book keeps its colour on both. */
export function coverColors(look: "shelf" | "studio", bookId: string) {
  const tone = [...bookId].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
  const [background, ink] = covers[look][tone];
  return { background, ink };
}
