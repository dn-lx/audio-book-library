"use client";

// How to install the website as an app.
import Modal from "../../components/modal";
import type { Dispatch, SetStateAction } from "react";

export function InstallDialog({
  setModal,
}: {
  setModal: Dispatch<SetStateAction<string>>;
}) {
  return (
    <Modal
      title="A little closer to your next page"
      onClose={() => setModal("")}
    >
      <div className="help-copy">
        <p>
          Install this website from your browser for a full-screen reading room.
        </p>
        <p>
          <strong>iPhone or iPad:</strong> Open in Safari, tap Share, then Add
          to Home Screen.
        </p>
        <p>
          <strong>Android or desktop:</strong> Choose Install app or Add to Home
          Screen from the browser menu.
        </p>
        <p className="muted">
          Once installed, open Pagechime from your home screen. Sign in to save
          books for offline reading.
        </p>
      </div>
    </Modal>
  );
}
