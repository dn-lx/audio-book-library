"use client";

// The Highlight and Add note buttons for selected text.
import { Highlighter, NotePencil, X } from "@phosphor-icons/react";
import type { AnnotationDraft } from "./types";
import type { Dispatch, SetStateAction } from "react";

export function QuotationActions({
  selection,
  onAnnotate,
  setSelection,
}: {
  selection: AnnotationDraft;
  onAnnotate: (draft: AnnotationDraft, kind: "note" | "highlight") => void;
  setSelection: Dispatch<SetStateAction<AnnotationDraft | null>>;
}) {
  return (
    <div
      className="quotation-actions"
      role="region"
      aria-label="Selected quotation"
    >
      <p>“{selection.quote}”</p>
      <div>
        <button
          onClick={() => {
            onAnnotate(selection, "highlight");
            setSelection(null);
            window.getSelection()?.removeAllRanges();
          }}
        >
          <Highlighter size={18} />
          Highlight
        </button>
        <button
          onClick={() => {
            onAnnotate(selection, "note");
            setSelection(null);
          }}
        >
          <NotePencil size={18} />
          Add note
        </button>
        <button
          className="icon-button"
          aria-label="Dismiss selection"
          onClick={() => {
            setSelection(null);
            window.getSelection()?.removeAllRanges();
          }}
        >
          <X size={17} />
        </button>
      </div>
    </div>
  );
}
