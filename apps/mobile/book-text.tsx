/**
 * The reading page on the phone: pages of text, word highlighting and appearance
 * settings. The page itself is a small web view built by book-text-html.ts.
 * Used by App.tsx.
 */
import React, { useEffect, useMemo, useState, useRef } from "react";
import { Pressable, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { WebView } from "react-native-webview";
import { bookTextHtml } from "./book-text-html";
import {
  paginateReading,
  readingAnchorAt,
  readingAppearance,
  readingPageAt,
  readingWordBudget,
  segmentAt,
  activeWord,
  narrationOffset,
  type Book,
  type ReaderNote,
  type ReadingAnchor,
  type ReadingSelection,
} from "@audio-book-library/core";
import { useReaderAccount } from "./features/account/account-context";
import { lookType, useLook, usePageFonts } from "./theme";
import { readerColors } from "./look";
import { s } from "./features/reader/book-text-styles";
import { AppearanceModal } from "./features/reader/appearance-modal";
import { ReadingBottomBar } from "./features/reader/reading-bottom-bar";
import { ReadingPager } from "./features/reader/reading-pager";
import { ReadingWebView } from "./features/reader/reading-web-view";
import { useReadingAppearance } from "./features/reader/use-reading-appearance";
type Props = {
  book: Book;
  chapter: number;
  time: number;
  follow: boolean;
  onFollow: (v: boolean) => void;
  theme: string;
  onTheme: (v: string) => void;
  initialAnchor?: ReadingAnchor;
  notes: ReaderNote[];
  onAnnotate: (draft: ReadingSelection, kind: "note" | "highlight") => void;
  onListen: (chapter: number, time: number) => void;
  onAnchor: (anchor: ReadingAnchor) => void;
  onNoText: (page: number) => void;
};
export default function BookText({
  book,
  chapter,
  time,
  follow,
  onFollow,
  theme,
  onTheme,
  initialAnchor,
  notes,
  onAnnotate,
  onListen,
  onAnchor,
  onNoText,
}: Props) {
  const { read, store } = useReaderAccount();
  const { look } = useLook(),
    type = lookType[look],
    pageFonts = usePageFonts(look);
  const web = useRef<WebView<{}>>(null);
  const [appearance, setAppearance] = useState(() => readingAppearance(null));
  const [loaded, setLoaded] = useState(false),
    [settings, setSettings] = useState(false);
  const [frame, setFrame] = useState({ width: 340, height: 450 });
  const [anchor, setAnchor] = useState<ReadingAnchor>(
    initialAnchor &&
      Number.isInteger(initialAnchor.chapter) &&
      initialAnchor.chapter >= 0 &&
      initialAnchor.chapter < book.chapters.length
      ? initialAnchor
      : {
          chapter,
          segment: Math.max(
            0,
            segmentAt(book.chapters[chapter].segments, time),
          ),
          offset: 0,
        },
  );
  const readingChapter = anchor.chapter,
    ch = book.chapters[readingChapter],
    audioChapter = book.chapters[chapter];
  const audioIndex = segmentAt(audioChapter.segments, time),
    active = readingChapter === chapter ? audioIndex : -1;
  const [selection, setSelection] = useState<ReadingSelection | null>(null);
  const pages = useMemo(
    () =>
      paginateReading(
        ch.segments,
        readingWordBudget(
          frame.width,
          frame.height,
          appearance.size,
          appearance.leading,
        ),
      ),
    [ch, frame, appearance.size, appearance.leading],
  );
  const page = readingPageAt(pages, anchor.segment, anchor.offset),
    visible = pages[page];
  const chapterNotes = notes.filter(
    (n) => n.bookId === book.id && n.chapter === readingChapter,
  );
  const c = readerColors(look, theme, appearance.surface);
  useReadingAppearance({
    read,
    setAppearance,
    setLoaded,
    loaded,
    store,
    appearance,
  });
  const spoken = audioChapter.segments[audioIndex];
  const spokenOffset = narrationOffset(spoken, time);
  const narratorPage = readingPageAt(
    pages,
    Math.max(0, audioIndex),
    spokenOffset,
  );
  useEffect(() => {
    if (follow)
      setAnchor({
        chapter,
        segment: Math.max(0, audioIndex),
        offset: spokenOffset,
      });
  }, [chapter, audioIndex, narratorPage, follow]);
  useEffect(() => {
    setAppearance((a) => ({
      ...a,
      surface:
        theme === "night"
          ? "night"
          : a.surface === "night"
            ? "paper"
            : a.surface,
    }));
  }, [theme]);

  useEffect(() => {
    onAnchor(anchor);
    setSelection(null);
  }, [anchor.chapter, anchor.segment, anchor.offset, page]);
  useEffect(() => {
    if (!ch.segments.length) onNoText(ch.firstPage || 1);
  }, [readingChapter, ch.segments]);
  function turn(direction: number) {
    onFollow(false);
    if (page + direction >= 0 && page + direction < pages.length)
      setAnchor(readingAnchorAt(pages, page + direction, readingChapter));
    else if (
      readingChapter + direction >= 0 &&
      readingChapter + direction < book.chapters.length
    ) {
      const target = readingChapter + direction,
        segs = book.chapters[target].segments,
        last = Math.max(0, segs.length - 1);
      setAnchor({
        chapter: target,
        segment: direction < 0 ? last : 0,
        offset:
          direction < 0 ? Math.max(0, (segs[last]?.text.length || 1) - 1) : 0,
      });
    }
  }
  const context = encodeURIComponent(
    book.id +
      ":" +
      readingChapter +
      ":" +
      page +
      ":" +
      visible?.fragments
        .map((f) => `${f.segment}-${f.start}-${f.end}`)
        .join(","),
  );
  const html = useMemo(
    () =>
      bookTextHtml(
        visible,
        ch.title,
        readingChapter,
        page === 0,
        appearance,
        chapterNotes,
        -1,
        c,
        context,
        ch.segments,
        pageFonts,
      ),
    [
      visible,
      ch.title,
      readingChapter,
      page,
      appearance,
      notes,
      theme,
      look,
      pageFonts,
    ],
  );
  const cue =
    active >= 0 ? activeWord(audioChapter.segments[active], time) : null;
  /** Only the highlighted word is sent while audio plays, so the page is not rebuilt each time. */
  const sendNarration = () =>
    web.current?.postMessage(
      JSON.stringify({
        type: "narration",
        context,
        segment: follow ? active : -1,
        from: follow ? (cue?.from ?? -1) : -1,
      }),
    );
  useEffect(() => {
    sendNarration();
  }, [context, follow, active, cue?.from]);
  const button = (
    label: string,
    icon: React.ComponentProps<typeof Feather>["name"],
    action: () => void,
    disabled = false,
  ) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={action}
      style={[s.icon, disabled && { opacity: 0.35 }]}
    >
      <Feather name={icon} size={19} color={c.accent} />
    </Pressable>
  );
  return (
    <View
      style={[s.root, { backgroundColor: c.paper }]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setFrame({ width, height });
      }}
    >
      <View style={[s.head, { borderColor: c.line }]}>
        <Text
          numberOfLines={1}
          style={[s.running, type.body, { color: c.muted, flex: 1 }]}
        >
          {book.title.toUpperCase()}
        </Text>
        {button("Reading appearance", "type", () => setSettings(true))}
      </View>
      <ReadingWebView
        web={web}
        sendNarration={sendNarration}
        c={c}
        html={html}
        context={context}
        ch={ch}
        visible={visible}
        onListen={onListen}
        readingChapter={readingChapter}
        onFollow={onFollow}
        setSelection={setSelection}
      />
      <ReadingPager
        c={c}
        button={button}
        turn={turn}
        page={page}
        readingChapter={readingChapter}
        type={type}
        pages={pages}
        book={book}
      />
      <ReadingBottomBar
        follow={follow}
        onFollow={onFollow}
        c={c}
        type={type}
        selection={selection}
        button={button}
        onAnnotate={onAnnotate}
        setSelection={setSelection}
      />
      <AppearanceModal
        settings={settings}
        setSettings={setSettings}
        c={c}
        type={type}
        button={button}
        setAppearance={setAppearance}
        appearance={appearance}
        onTheme={onTheme}
      />
    </View>
  );
}
