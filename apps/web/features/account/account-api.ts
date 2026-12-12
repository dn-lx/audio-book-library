// The reader account server client and the storage key that remembers the signed-in session.
import { readerClient } from "@audio-book-library/core";

export const api = readerClient("/api/reader");

// Keep the original storage keys so a branding update preserves sessions and pending logout.
export const remembered = "leaf.reader.session";
