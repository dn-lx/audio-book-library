"use client";

/**
 * The main screen: sidebar, bookshelf, dialogs, and the bottom play bar.
 * Shown by app/page.tsx inside AccountGate. The open book itself is drawn by
 * ../reader/book-reader.tsx; audio playback lives in lib/playback.ts. State and
 * actions are in use-reader-app.ts.
 */

import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { Check, List } from "@phosphor-icons/react";
import { validateBook, humanizeVoiceLabel } from "@audio-book-library/core";
import SyncChoice from "../../components/sync-choice";
import { CreateAudioDialog } from "../../components/voice-picker";
import AccountPanel from "../../components/account-panel";
import Modal from "../../components/modal";
import ThemePicker from "../../components/theme-picker";
import SharedBookUpload from "../../components/shared-book-upload";
import { activeJob } from "../narration/job-status";
import { Player } from "../player/player";
import { SearchModal } from "../search/search-modal";
import { ReadingView } from "./reading-view";
import { ShelfView } from "./shelf-view";
import { LibraryTopbar } from "./library-topbar";
import { NotesDialog } from "./notes-dialog";
import { LibrarySidebar } from "./library-sidebar";
import { HelpDialog } from "./help-dialog";
import { InstallDialog } from "./install-dialog";
import { ImportDialog } from "./import-dialog";
import { GuestDialog } from "./guest-dialog";
import { useReaderApp } from "./use-reader-app";

/** Holds most of the app's state: the list of books, which one is open and which dialog is showing. */
export default function ReaderApp() {
  const {
    showLibrary,
    reading,
    shelfBooks,
    openModal,
    p,
    tab,
    setTab,
    writeSaved,
    setReaderKey,
    setDrawer,
    bookmarks,
    readSaved,
    setBookmarks,
    isGuest,
    notes,
    requestAccount,
    account,
    syncMessage,
    logout,
    look,
    theme,
    setTheme,
    prompt,
    installed,
    modal,
    currentBook,
    drawer,
    setModal,
    setEditingNote,
    setNoteText,
    setNoteDraft,
    editingNote,
    noteText,
    noteDraft,
    notify,
    setNotes,
    books,
    open,
    showPlayer,
    fullscreen,
    accountMenu,
    closeAccountMenu,
    wide,
    readerKey,
    narrow,
    reportReadingPosition,
    addMark,
    offline,
    offlineBusy,
    offlineIds,
    headline,
    attachFailures,
    attaching,
    loadBooks,
    setJobError,
    setJobRefresh,
    boot,
    restored,
    error,
    jobsOwner,
    jobs,
    versions,
    switchVersion,
    deleteVersion,
    removeBook,
    openAudioDialog,
    refusedBooks,
    jobError,
    sharedNext,
    moreSharedBooks,
    sharedBusy,
    showReader,
    notice,
    objects,
    setBooks,
    audioDialog,
    capacity,
    createAudio,
    setAudioDialog,
  } = useReaderApp();
  const sidebar = (
    <LibrarySidebar
      showLibrary={showLibrary}
      reading={reading}
      shelfBooks={shelfBooks}
      openModal={openModal}
      p={p}
      tab={tab}
      setTab={setTab}
      writeSaved={writeSaved}
      setReaderKey={setReaderKey}
      setDrawer={setDrawer}
      bookmarks={bookmarks}
      readSaved={readSaved}
      setBookmarks={setBookmarks}
      isGuest={isGuest}
      notes={notes}
      requestAccount={requestAccount}
      account={account}
      syncMessage={syncMessage}
      logout={logout}
      look={look}
      theme={theme}
      setTheme={setTheme}
      prompt={prompt}
      installed={installed}
    />
  );
  const voiceChoices = modal === "voices" && (
    <p className="muted voice-intro">
      {humanizeVoiceLabel(currentBook?.voice) ||
        "This book uses its supplied audio."}
    </p>
  );
  const libraryMenu = (
    <button
      type="button"
      aria-label="Open library menu"
      aria-haspopup="dialog"
      aria-expanded={drawer}
      className="icon-button mobile-menu"
      onClick={() => setDrawer(true)}
    >
      <List />
    </button>
  );
  return (
    <MotionConfig reducedMotion="user">
      {modal === "join" && (
        <GuestDialog setModal={setModal} requestAccount={requestAccount} />
      )}
      {modal === "themes" && <ThemePicker onClose={() => setModal("")} />}
      {modal === "account" && !isGuest && (
        <Modal title="Your reading account" onClose={() => setModal("")}>
          <AccountPanel />
        </Modal>
      )}
      {modal === "notes" && !isGuest && (
        <NotesDialog
          setModal={setModal}
          setEditingNote={setEditingNote}
          setNoteText={setNoteText}
          setNoteDraft={setNoteDraft}
          p={p}
          editingNote={editingNote}
          noteText={noteText}
          noteDraft={noteDraft}
          notes={notes}
          writeSaved={writeSaved}
          notify={notify}
          setNotes={setNotes}
          books={books}
          open={open}
          readSaved={readSaved}
          setReaderKey={setReaderKey}
        />
      )}
      <div
        className={`app-shell ${showPlayer ? "has-player" : ""} ${reading ? "is-reading" : ""} ${fullscreen.active ? "focus-reading" : ""}`}
      >
        {drawer && (
          <Modal
            title="Your library"
            className="library-drawer"
            closeLabel="Close library menu"
            onClose={() => setDrawer(false)}
          >
            {sidebar}
          </Modal>
        )}
        <div className="main-shell">
          <LibraryTopbar
            reading={reading}
            showLibrary={showLibrary}
            drawer={drawer}
            setDrawer={setDrawer}
            p={p}
            openModal={openModal}
            isGuest={isGuest}
            look={look}
            notify={notify}
            theme={theme}
            setTheme={setTheme}
            accountMenu={accountMenu}
            closeAccountMenu={closeAccountMenu}
            requestAccount={requestAccount}
            logout={logout}
            account={account}
          />
          <SyncChoice className="sync-banner" />
          <AnimatePresence mode="wait" initial={false}>
            {reading && p.book ? (
              <ReadingView
                key="reader"
                look={look}
                wide={wide}
                fullscreen={fullscreen}
                p={p}
                writeSaved={writeSaved}
                setReaderKey={setReaderKey}
                readerKey={readerKey}
                narrow={narrow}
                libraryMenu={libraryMenu}
                voiceChoices={voiceChoices}
                openModal={openModal}
                reportReadingPosition={reportReadingPosition}
                addMark={addMark}
                notes={notes}
                theme={theme}
                setTheme={setTheme}
                isGuest={isGuest}
                setNoteDraft={setNoteDraft}
                setEditingNote={setEditingNote}
                setNoteText={setNoteText}
                notify={notify}
                setNotes={setNotes}
                offline={offline}
                offlineBusy={offlineBusy}
                offlineIds={offlineIds}
              />
            ) : (
              <ShelfView
                key="library"
                headline={headline}
                shelfBooks={shelfBooks}
                attachFailures={attachFailures}
                attaching={attaching}
                loadBooks={loadBooks}
                setJobError={setJobError}
                setJobRefresh={setJobRefresh}
                openModal={openModal}
                isGuest={isGuest}
                boot={boot}
                restored={restored}
                error={error}
                readSaved={readSaved}
                jobsOwner={jobsOwner}
                account={account}
                jobs={jobs}
                versions={versions}
                open={open}
                switchVersion={switchVersion}
                deleteVersion={deleteVersion}
                removeBook={removeBook}
                openAudioDialog={openAudioDialog}
                refusedBooks={refusedBooks}
                jobError={jobError}
                sharedNext={sharedNext}
                moreSharedBooks={moreSharedBooks}
                sharedBusy={sharedBusy}
              />
            )}
          </AnimatePresence>
        </div>
        {showPlayer && <Player p={p} reading={reading} onOpen={showReader} />}
        {reading &&
          p.book &&
          !p.book.chapters.some((c) => !!c.audio) &&
          jobs.some((j) => j.bookId === p.book!.id && activeJob(j)) && (
            <div className="audio-status" role="status">
              Generating audio…
            </div>
          )}
        <AnimatePresence>
          {notice && (
            <motion.div
              role="status"
              aria-live="polite"
              className="toast"
              initial={{ opacity: 0, y: 12, x: "-50%" }}
              animate={{ opacity: 1, y: 0, x: "-50%" }}
              exit={{ opacity: 0, y: 8, x: "-50%" }}
            >
              <Check size={17} />
              {notice}
            </motion.div>
          )}
        </AnimatePresence>
        {modal === "import" && !isGuest && (
          <ImportDialog
            setModal={setModal}
            objects={objects}
            setBooks={setBooks}
            setJobRefresh={setJobRefresh}
            showLibrary={showLibrary}
            open={open}
            notify={notify}
          />
        )}
        {audioDialog && !isGuest && (
          <CreateAudioDialog
            key={audioDialog.bookId}
            title={audioDialog.title}
            source={audioDialog.source}
            initial={audioDialog.initial}
            note={
              capacity?.free === 0
                ? "All resources are currently in use. You can keep reading and create audio later."
                : undefined
            }
            onCreate={(request) =>
              createAudio(audioDialog.bookId, audioDialog.source, request)
            }
            onClose={() => setAudioDialog(null)}
          />
        )}
        {modal === "publish" && account?.role === "admin" && (
          <SharedBookUpload
            onClose={() => setModal("")}
            onPublished={(book) => {
              setBooks((bs) => [
                ...bs.filter((b) => b.id !== book.id),
                validateBook(book),
              ]);
              setModal("");
              notify("Your book is published to the shared library.");
            }}
          />
        )}
        {modal === "search" && (
          <SearchModal
            books={books}
            onClose={() => setModal("")}
            onSelect={(b, i, t) => {
              showReader();
              p.open(b);
              writeSaved("follow." + b.id, true);
              p.load(i, t, false, b);
              setReaderKey((k) => k + 1);
              setModal("");
            }}
          />
        )}
        {modal === "help" && (
          <HelpDialog setModal={setModal} isGuest={isGuest} />
        )}
        {modal === "install" && <InstallDialog setModal={setModal} />}
      </div>
    </MotionConfig>
  );
}
