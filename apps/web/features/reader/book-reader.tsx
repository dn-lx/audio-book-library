"use client";

/**
 * The open book: the text split into screen-sized pages, or the original PDF.
 * Highlights the word being spoken, turns pages, and handles notes and
 * appearance settings. Used by ../library/reading-view.tsx.
 */

import { useLayoutEffect, useMemo } from "react";
import {
  ArrowRight,
  DownloadSimple,
  Headphones,
  Leaf,
} from "@phosphor-icons/react";
import {
  paginateReading,
  readingPageAt,
  readingWordBudget,
  segmentAt,
  adjacentListeningChapter,
  type Progress,
} from "@audio-book-library/core";
import { useAccount } from "../../lib/account";
import { PdfPage } from "../../components/pdf-page";
import type { Props } from "./types";
import { useReaderState } from "./use-reader-state";
import { useNarrationTracking } from "./use-narration-tracking";
import { useReadingEffects } from "./use-reading-effects";
import { useReadingActions } from "./use-reading-actions";
import { ReaderTools } from "./reader-tools";
import { ReadingText } from "./reading-text";
import { PageNav } from "./page-nav";
import { QuotationActions } from "./quotation-actions";

export { type AnnotationDraft } from "./types";
export { type ReadingLocation } from "./types";

/** Two positions are tracked: where the narrator is and what you are looking at. "Follow audio" keeps them together. */
export default function BookReader({
  p,
  onReadingPosition,
  fullscreen,
  libraryMenu,
  voiceChoices,
  onVoiceMenu,
  addMark,
  notes,
  onAnnotate,
  theme,
  onTheme,
  offline,
  offlineLabel,
  isOffline,
}: Props) {
  const {
    storage: { readSaved, writeSaved },
  } = useAccount();
  const book = p.book!,
    audioChapter = book.chapters[p.chapter];
  const audioIndex = segmentAt(audioChapter.segments, p.time);
  const request =
    p.readingRequest?.bookId === book.id ? p.readingRequest : null;
  const savedPlace = readSaved<Progress | null>(
    "progress." + book.id,
    null,
  )?.reading;
  const initialPlace = request?.anchor ?? savedPlace;
  const {
    size,
    appearance,
    chapter,
    anchor,
    readingChapter,
    paper,
    setSize,
    mode,
    focus,
    setAnchor,
    setFollow,
    follow,
    setMode,
    previousReadingChapter,
    setAppearance,
    setSelection,
    prose,
    pdfPageCount,
    fullscreenNotice,
    pdfEdition,
    setPdfEdition,
    appearanceOpen,
    setAppearanceOpen,
    isGuest,
    toggleFullscreen,
    touch,
    selection,
  } = useReaderState({
    book,
    request,
    readSaved,
    initialPlace,
    p,
    audioIndex,
    writeSaved,
    fullscreen,
  });
  const budget = readingWordBudget(
    size.width,
    size.height,
    appearance.size,
    appearance.leading,
  );
  const pages = useMemo(
    () => paginateReading(chapter.segments, budget),
    [chapter.segments, budget],
  );
  const pageIndex = readingPageAt(pages, anchor.segment, anchor.offset);
  const visible = pages[pageIndex];
  const chapterNotes = notes.filter(
    (n) => n.bookId === book.id && n.chapter === readingChapter,
  );
  useLayoutEffect(() => {
    const el = paper.current;
    if (!el) return;
    const resize = () =>
      setSize({ width: el.clientWidth, height: el.clientHeight });
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    return () => observer.disconnect();
  }, [mode, appearance.width, focus]);
  const { currentWord, trackingIndex, pendingFollow, activeIndex } =
    useNarrationTracking({
      p,
      audioChapter,
      request,
      readingChapter,
      pages,
      setAnchor,
      setFollow,
      book,
      onReadingPosition,
      follow,
      anchor,
      mode,
    });
  useReadingEffects({
    book,
    p,
    readingChapter,
    readSaved,
    writeSaved,
    chapter,
    setMode,
    previousReadingChapter,
    mode,
    follow,
    appearance,
    setAppearance,
    theme,
    paper,
    setSelection,
    pageIndex,
    currentWord,
    prose,
    trackingIndex,
  });
  const { chooseSurface, first, bookmark, captureSelection, turn } =
    useReadingActions({
      setAnchor,
      readSaved,
      book,
      writeSaved,
      p,
      setFollow,
      setSelection,
      mode,
      pdfPageCount,
      pageIndex,
      pages,
      readingChapter,
      visible,
      addMark,
      chapter,
      setAppearance,
      onTheme,
      prose,
    });
  const previousDisabled =
    mode === "pdf"
      ? p.page <= 1
      : pageIndex === 0 &&
        adjacentListeningChapter(book.chapters, readingChapter, -1) === null;
  const nextDisabled =
    mode === "pdf"
      ? p.page >= pdfPageCount
      : pageIndex >= pages.length - 1 &&
        adjacentListeningChapter(book.chapters, readingChapter, 1) === null;
  return (
    <section
      className="ebook-reader"
      data-surface={appearance.surface}
      data-width={appearance.width}
      aria-label="Interactive book reader"
    >
      <div className="ebook-heading">
        {libraryMenu}
        <div className="ebook-title">
          <p className="eyebrow">YOUR READING ROOM</p>
          <h1>{book.title}</h1>
          <p>
            <span className="reader-chapter-title">{chapter.title}</span>
            <span>·</span> Chapter {readingChapter + 1} of{" "}
            {book.chapters.length}
          </p>
        </div>
      </div>
      {focus && fullscreenNotice && (
        <p className="fullscreen-notice" role="status">
          {fullscreenNotice}
        </p>
      )}
      <ReaderTools
        book={book}
        mode={mode}
        setMode={setMode}
        chapter={chapter}
        libraryMenu={libraryMenu}
        pdfEdition={pdfEdition}
        setPdfEdition={setPdfEdition}
        voiceChoices={voiceChoices}
        onVoiceMenu={onVoiceMenu}
        follow={follow}
        pendingFollow={pendingFollow}
        setFollow={setFollow}
        appearanceOpen={appearanceOpen}
        setAppearanceOpen={setAppearanceOpen}
        appearance={appearance}
        setAppearance={setAppearance}
        chooseSurface={chooseSurface}
        isGuest={isGuest}
        first={first}
        onAnnotate={onAnnotate}
        readingChapter={readingChapter}
        offlineLabel={offlineLabel}
        offline={offline}
        isOffline={isOffline}
        bookmark={bookmark}
        focus={focus}
        toggleFullscreen={toggleFullscreen}
      />
      {mode === "pdf" ? (
        <div
          className="reading-page pdf-page"
          role="region"
          aria-label="Original PDF page"
          tabIndex={0}
        >
          <PdfPage url={pdfEdition} page={p.page} />
        </div>
      ) : (
        <div
          className="ebook-paper"
          ref={paper}
          onMouseUp={captureSelection}
          onKeyUp={captureSelection}
          onTouchStart={(e) => {
            touch.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
            };
          }}
          onTouchEnd={(e) => {
            const t = touch.current;
            touch.current = null;
            if (!t || window.getSelection()?.toString()) return;
            const dx = e.changedTouches[0].clientX - t.x,
              dy = e.changedTouches[0].clientY - t.y;
            if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.7)
              turn(dx < 0 ? 1 : -1);
            else captureSelection();
          }}
        >
          <header className="ebook-running-head">
            <span>{book.title}</span>
            <Leaf size={16} />
          </header>
          <ReadingText
            prose={prose}
            appearance={appearance}
            pageIndex={pageIndex}
            readingChapter={readingChapter}
            chapter={chapter}
            visible={visible}
            activeIndex={activeIndex}
            p={p}
            setFollow={setFollow}
            chapterNotes={chapterNotes}
            trackingIndex={trackingIndex}
            currentWord={currentWord}
            pages={pages}
            book={book}
          />
          <footer className="ebook-running-foot">
            <span>PAGECHIME</span>
            <span>{pageIndex + 1}</span>
          </footer>
        </div>
      )}
      {selection && (
        <QuotationActions
          selection={selection}
          onAnnotate={onAnnotate}
          setSelection={setSelection}
        />
      )}
      <PageNav
        mode={mode}
        previousDisabled={previousDisabled}
        turn={turn}
        pdfPageCount={pdfPageCount}
        p={p}
        setFollow={setFollow}
        pageIndex={pageIndex}
        pages={pages}
        book={book}
        anchor={anchor}
        readingChapter={readingChapter}
        nextDisabled={nextDisabled}
      />
      {!focus && mode === "text" && (
        <div className="ebook-resume-slot">
          {!follow && audioChapter.audio && (
            <button className="ebook-resume" onClick={() => setFollow(true)}>
              <Headphones size={16} />
              Return to the narrator
              <ArrowRight size={15} />
            </button>
          )}
        </div>
      )}
      {!!book.editions?.length && (
        <details className="book-editions">
          <summary>Book editions & downloads</summary>
          <div>
            {book.editions.map((edition) =>
              isGuest ? (
                <button key={edition.url} onClick={offline}>
                  {edition.label} · Sign in to download
                </button>
              ) : (
                <a key={edition.url} href={edition.url} download>
                  {edition.label} <DownloadSimple size={16} />
                </a>
              ),
            )}
          </div>
          {book.credits && (
            <a href={book.credits} target="_blank" rel="noreferrer">
              Font credits
            </a>
          )}
        </details>
      )}
    </section>
  );
}
