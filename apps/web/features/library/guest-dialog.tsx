"use client";

// Asks a guest to sign in before saving anything.
import { ArrowRight } from "@phosphor-icons/react";
import Modal from "../../components/modal";
import type { Dispatch, SetStateAction } from "react";

export function GuestDialog({
  setModal,
  requestAccount,
}: {
  setModal: Dispatch<SetStateAction<string>>;
  requestAccount: () => void;
}) {
  return (
    <Modal title="Keep your place" onClose={() => setModal("")}>
      <p>
        Guests can read and listen. Sign in or create an account to save
        bookmarks, notes, reading progress and offline books.
      </p>
      <button className="primary-button" onClick={requestAccount}>
        Sign in or create an account <ArrowRight />
      </button>
      <p className="quiet-note">
        Your guest reading place lasts only for this visit. Sign in to add your
        own books.
      </p>
    </Modal>
  );
}
