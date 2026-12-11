// The shapes the open-book screen takes and gives back.

import { type ReactNode } from "react";
import {
  type Bookmark,
  type ReaderNote,
  type ReadingAnchor,
} from "@audio-book-library/core";
import type { Playback } from "../../lib/playback";
import type { useReaderFullscreen } from "../../lib/reader-fullscreen";

export type AnnotationDraft = {
  quote: string;
  chapter: number;
  page: number;
  time: number;
  segment: number;
  offset: number;
  endSegment: number;
  endOffset: number;
};

export type ReadingLocation = {
  bookId: string;
  anchor: ReadingAnchor;
  follow: boolean;
  mode: "text" | "pdf";
};

export type Props = {
  onReadingPosition: (location: ReadingLocation) => void;
  fullscreen: ReturnType<typeof useReaderFullscreen>;
  libraryMenu: ReactNode;
  voiceChoices: ReactNode;
  onVoiceMenu: (open: boolean) => void;
  p: Playback;
  addMark: (location?: Partial<Bookmark>) => void;
  notes: ReaderNote[];
  onAnnotate: (draft: AnnotationDraft, kind: "note" | "highlight") => void;
  theme: string;
  onTheme: (theme: string) => void;
  offline: () => void;
  offlineLabel: string;
  isOffline: boolean;
};
