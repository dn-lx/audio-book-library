// Publishing a shared book: sorting the chosen files and the unfinished-upload type.
import type { SharedBookPackage } from "@audio-book-library/core";

export const sortFiles = (files: FileList | null) =>
  Array.from(files || []).sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );

export type Draft = { id: string; package: SharedBookPackage };
