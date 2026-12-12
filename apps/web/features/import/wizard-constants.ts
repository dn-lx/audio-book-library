// Adding a book: the step names, source choices, cover colours and fixed messages.
import { FilePdf, FileText, LinkSimple } from "@phosphor-icons/react";

export const steps = [
  "Source",
  "Title, Cover & Voice",
  "Creating Audio",
  "Ready",
];

export const sources = [
  {
    id: "github",
    label: "GitHub URL",
    hint: "Import Markdown from a repo",
    icon: LinkSimple,
  },
  {
    id: "text",
    label: "Paste / Markdown",
    hint: "Paste text or upload .md / .txt",
    icon: FileText,
  },
  {
    id: "pdf",
    label: "PDF",
    hint: "Upload a PDF to read or listen",
    icon: FilePdf,
  },
] as const;

export const coverColors = [
  "Coral",
  "Forest",
  "Marigold",
  "Cobalt",
  "Plum",
  "Slate",
];

export const stages = [
  { status: "prepared", label: "Text prepared" },
  { status: "queued", label: "In queue" },
  { status: "synthesizing", label: "Recording narration" },
  { status: "aligning", label: "Syncing text & audio" },
  { status: "packaging", label: "Finishing up" },
];

export const BUSY_NOTICE =
  "All resources are currently in use. You can save and read now, and create audio later.";

export const STATUS_ERROR = "Could not refresh audio status. Retrying…";
