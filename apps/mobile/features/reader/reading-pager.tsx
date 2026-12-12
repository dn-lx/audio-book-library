// Previous and next page buttons with the page count.
import { Text, View } from "react-native";
import {
  readingAnchorAt,
  readingProgress,
  type Book,
  ReadingPage,
} from "@audio-book-library/core";
import { s } from "./book-text-styles";
import type { ReaderColors } from "../../look";
import type { Type } from "../../theme";

import type { IconButton } from "./icon-button";

export function ReadingPager({
  c,
  button,
  turn,
  page,
  readingChapter,
  type,
  pages,
  book,
}: {
  c: ReaderColors;
  button: IconButton;
  turn: (direction: number) => void;
  page: number;
  readingChapter: number;
  type: Type;
  pages: ReadingPage[];
  book: Book;
}) {
  return (
    <View style={[s.pager, { borderColor: c.line }]}>
      {button(
        "Previous reading page",
        "arrow-left",
        () => turn(-1),
        page === 0 && readingChapter === 0,
      )}
      <View style={{ alignItems: "center" }}>
        <Text
          accessibilityLiveRegion="polite"
          style={[type.body, { fontSize: 12, color: c.ink }]}
        >
          Page {page + 1} of {Math.max(1, pages.length)}
        </Text>
        <Text style={[s.small, type.body, { color: c.muted }]}>
          {readingProgress(
            book.chapters,
            readingAnchorAt(pages, page, readingChapter),
          )}
          % through the book
        </Text>
      </View>
      {button(
        "Next reading page",
        "arrow-right",
        () => turn(1),
        page === pages.length - 1 &&
          readingChapter === book.chapters.length - 1,
      )}
    </View>
  );
}
