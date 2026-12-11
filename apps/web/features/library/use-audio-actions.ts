// What the reader can do with audio: create, switch or delete a voice version.
import {
  type Book,
  type NormalizedBookSource,
  type BookEdition,
  activateEdition,
  removeEdition,
  humanizeVoiceLabel,
  NarrationJob,
} from "@audio-book-library/core";
import {
  withVoice,
  type VoicePick,
  type VoiceRequest,
} from "../../components/voice-picker";
import { api, jobErrorText } from "../narration/job-status";
import type { StoredBook } from "../../lib/storage";
import type { Dispatch, SetStateAction } from "react";

export function useAudioActions({
  getLocalBooks,
  setAudioDialog,
  setJobError,
  changeRecord,
  setJobs,
  setRefusedBooks,
  setJobRefresh,
  notify,
}: {
  getLocalBooks: () => Promise<StoredBook[]>;
  setAudioDialog: Dispatch<
    SetStateAction<{
      bookId: string;
      title: string;
      source: NormalizedBookSource;
      initial?: VoicePick | undefined;
    } | null>
  >;
  setJobError: Dispatch<SetStateAction<string>>;
  changeRecord: (
    bookId: string,
    change: (record: StoredBook) => StoredBook,
  ) => Promise<void>;
  setJobs: Dispatch<SetStateAction<NarrationJob[]>>;
  setRefusedBooks: Dispatch<SetStateAction<string[]>>;
  setJobRefresh: Dispatch<SetStateAction<number>>;
  notify: (text: string) => void;
}) {
  async function openAudioDialog(book: Book, initial?: VoicePick) {
    try {
      const record = (await getLocalBooks()).find((r) => r.book.id === book.id);
      if (!record) throw Error("Book unavailable.");
      const source: NormalizedBookSource = record.narrationSource || {
        schemaVersion: 1,
        id: book.id,
        title: book.title,
        author: book.author,
        sourceType: "text",
        chapters: record.book.chapters.map((chapter, i) => {
          const paragraphs = chapter.segments
            .map((segment) => segment.text.trim())
            .filter(Boolean);
          return {
            id: `chapter-${i + 1}`,
            title: chapter.title,
            paragraphs,
            text: paragraphs.join("\n\n"),
          };
        }),
      };
      if (source.chapters.some((chapter) => !chapter.text.trim()))
        throw Error("Text unavailable.");
      setAudioDialog({ bookId: book.id, title: book.title, source, initial });
    } catch {
      setJobError(
        "Could not start audio. Please check the book text and try again.",
      );
    }
  }
  async function createAudio(
    bookId: string,
    source: NormalizedBookSource,
    request: VoiceRequest,
  ) {
    try {
      await changeRecord(bookId, (r) =>
        r.narrationSource ? r : { ...r, narrationSource: source },
      );
      const { job } = await api.createNarrationJob({
        bookId,
        source: withVoice(source, request.voicePreset),
        ...request,
      });
      setJobs((current) => [
        job,
        ...current.filter((existing) => existing.id !== job.id),
      ]);
      setRefusedBooks((ids) => ids.filter((id) => id !== bookId));
      setJobError("");
      setJobRefresh((n) => n + 1);
      setAudioDialog(null);
    } catch (e) {
      setJobError(jobErrorText(e, "Could not start audio. Please try again."));
      setRefusedBooks((ids) => (ids.includes(bookId) ? ids : [...ids, bookId]));
      setJobRefresh((n) => n + 1);
      throw e; // The dialog stays open and explains.
    }
  }
  function switchVersion(bookId: string, editionId: string) {
    void changeRecord(bookId, (r) => activateEdition(r, editionId)).catch(() =>
      notify("The voice could not be changed. Please try again."),
    );
  }
  function deleteVersion(book: Book, edition: BookEdition) {
    if (
      !confirm(
        `Delete the “${humanizeVoiceLabel(edition.label)}” version of “${book.title}” from this device?`,
      )
    )
      return;
    void changeRecord(book.id, (r) => removeEdition(r, edition.id)).catch(() =>
      notify("The version could not be deleted. Please try again."),
    );
  }

  return {
    switchVersion,
    deleteVersion,
    openAudioDialog,
    createAudio,
  };
}
