"use client";

// How to use the reader, with the keyboard shortcuts.
import Modal from "../../components/modal";
import type { Dispatch, SetStateAction } from "react";

export function HelpDialog({
  setModal,
  isGuest,
}: {
  setModal: Dispatch<SetStateAction<string>>;
  isGuest: boolean;
}) {
  return (
    <Modal title="A little reading room" onClose={() => setModal("")}>
      <div className="help-copy">
        <p>
          Read the clean text or switch to the original PDF. Turn on Follow
          audio in the Voice menu to keep your passage and page with the
          narrator. Books with word timings also highlight the spoken word.
        </p>
        <p>
          Books fill the browser window on phones. Tap Exit to return to the
          regular view. The player’s 10s buttons move back or forward ten
          seconds. Normal listening skips sections marked Reference. You can
          open them from Contents at any time.
        </p>
        <p>
          Use a passage’s play button to listen from there. Select text to
          highlight or make a note. Add bookmarks for thoughts you want to
          return to.
        </p>
        <div className="shortcut-list">
          <span>
            Play / pause<kbd>Space</kbd>
          </span>
          <span>
            Previous / next reading page<kbd>← / →</kbd>
          </span>
          <span>
            Bookmark this moment<kbd>B</kbd>
          </span>
          <span>
            Find a passage<kbd>⌘ / Ctrl K</kbd>
          </span>
        </div>
        <p className="muted">
          {isGuest
            ? "You’re reading as a guest. Sign in or create an account to save bookmarks, notes, your reading place and offline books."
            : "Your bookmarks, notes and reading place are private to your account. Imported book files stay on this device."}
        </p>
      </div>
    </Modal>
  );
}
