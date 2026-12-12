// The web view that draws the book text and reports taps and selections.
import { WebView } from "react-native-webview";
import {
  type ReadingSelection,
  ReadingPage,
  Chapter,
} from "@audio-book-library/core";
import type { RefObject, Dispatch, SetStateAction } from "react";
import type { ReaderColors } from "../../look";

export function ReadingWebView({
  web,
  sendNarration,
  c,
  html,
  context,
  ch,
  visible,
  onListen,
  readingChapter,
  onFollow,
  setSelection,
}: {
  web: RefObject<WebView<{}> | null>;
  sendNarration: () => void | undefined;
  c: ReaderColors;
  html: string;
  context: string;
  ch: Chapter;
  visible: ReadingPage;
  onListen: (chapter: number, time: number) => void;
  readingChapter: number;
  onFollow: (v: boolean) => void;
  setSelection: Dispatch<SetStateAction<ReadingSelection | null>>;
}) {
  return (
    <WebView<{}>
      ref={web}
      onLoadEnd={sendNarration}
      style={{ flex: 1, backgroundColor: c.paper }}
      source={{ html, baseUrl: "https://pagechime.local/" }}
      originWhitelist={["https://pagechime.local", "about:blank"]}
      javaScriptEnabled
      domStorageEnabled={false}
      allowFileAccess={false}
      mixedContentMode="never"
      setSupportMultipleWindows={false}
      onShouldStartLoadWithRequest={(r) =>
        r.url === "https://pagechime.local/" || r.url === "about:blank"
      }
      onMessage={(event) => {
        try {
          const m = JSON.parse(event.nativeEvent.data);
          if (m.context !== context) return;
          if (
            m.type === "listen" &&
            Number.isInteger(m.segment) &&
            ch.segments[m.segment] &&
            visible?.fragments.some((f) => f.segment === m.segment)
          ) {
            onListen(readingChapter, ch.segments[m.segment].start);
            onFollow(true);
            return;
          }
          if (
            m.type !== "selection" ||
            typeof m.quote !== "string" ||
            !m.quote ||
            m.quote.length > 2000
          )
            return;
          for (const k of ["segment", "offset", "endSegment", "endOffset"])
            if (!Number.isSafeInteger(m[k]) || m[k] < 0) return;
          const start = ch.segments[m.segment],
            end = ch.segments[m.endSegment];
          if (
            !start ||
            !end ||
            m.offset > start.text.length ||
            m.endOffset > end.text.length ||
            m.endSegment < m.segment ||
            (m.endSegment === m.segment && m.endOffset < m.offset) ||
            !visible?.fragments.some(
              (f) =>
                f.segment === m.segment &&
                m.offset >= f.start &&
                m.offset < f.end,
            ) ||
            !visible?.fragments.some(
              (f) =>
                f.segment === m.endSegment &&
                m.endOffset > f.start &&
                m.endOffset <= f.end,
            )
          )
            return;
          onFollow(false);
          setSelection({
            chapter: readingChapter,
            quote: m.quote,
            segment: m.segment,
            offset: m.offset,
            endSegment: m.endSegment,
            endOffset: m.endOffset,
            page: start.page,
            time: start.start,
          });
        } catch {}
      }}
    />
  );
}
