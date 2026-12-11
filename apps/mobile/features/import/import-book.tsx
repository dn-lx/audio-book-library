// The form for adding your own PDF, audio and timing files.

import { useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import * as Picker from "expo-document-picker";
import * as FS from "expo-file-system/legacy";
import { type Book, validateTimedBook } from "@audio-book-library/core";
import NativePdf from "../../native-pdf";
import type { makeStyles } from "../../styles";
import type { Entry } from "../../types";
import { duration } from "./audio-duration";

/** The form for adding your own PDF, audio and timing files. */
export function ImportBook({
  accountId,
  styles: s,
  onAdded,
}: {
  styles: ReturnType<typeof makeStyles>;
  onAdded: (e: Entry) => Promise<boolean>;
  accountId: string;
}) {
  const [title, setTitle] = useState(""),
    [author, setAuthor] = useState(""),
    [pdf, setPdf] = useState<Picker.DocumentPickerAsset | null>(null),
    [audio, setAudio] = useState<Picker.DocumentPickerAsset[]>([]),
    [timing, setTiming] = useState<Picker.DocumentPickerAsset | null>(null),
    [pages, setPages] = useState(0),
    [busy, setBusy] = useState(""),
    [error, setError] = useState("");
  async function pick(kind: "pdf" | "audio" | "timing") {
    try {
      const r = await Picker.getDocumentAsync({
        type:
          kind === "pdf"
            ? "application/pdf"
            : kind === "audio"
              ? "audio/*"
              : "application/json",
        multiple: kind === "audio",
        copyToCacheDirectory: true,
      });
      if (r.canceled) return;
      if (kind === "pdf") {
        setPdf(r.assets[0]);
        setPages(0);
        if (!title) setTitle(r.assets[0].name.replace(/\.pdf$/i, ""));
      } else if (kind === "audio")
        setAudio(
          r.assets.sort((a, b) =>
            a.name.localeCompare(b.name, undefined, { numeric: true }),
          ),
        );
      else setTiming(r.assets[0]);
    } catch {
      setError("The file picker could not open. Please try again.");
    }
  }
  async function submit() {
    if (!pdf || !audio.length || !pages) {
      setError("Choose a PDF and narration, and wait for the PDF page count.");
      return;
    }
    setBusy("Saving your book…");
    setError("");
    let createdFolder = "";
    try {
      const id = "local-" + Date.now(),
        folder = FS.documentDirectory + `reader-${accountId}/books/` + id + "/";
      createdFolder = folder;
      await FS.makeDirectoryAsync(folder, { intermediates: true });
      await FS.copyAsync({ from: pdf.uri, to: folder + "book.pdf" });
      let chapters: Book["chapters"] = [];
      if (timing)
        chapters = validateTimedBook(
          JSON.parse(await FS.readAsStringAsync(timing.uri)),
          audio.map((a) => a.name),
          pages,
        );
      else
        for (let i = 0; i < audio.length; i++) {
          setBusy(`Reading audio ${i + 1} of ${audio.length}…`);
          chapters.push({
            title: audio[i].name.replace(/\.[^.]+$/, ""),
            file: audio[i].name,
            audio: audio[i].name,
            duration: await duration(audio[i].uri),
            segments: [],
          });
        }
      const files: string[] = [];
      for (let i = 0; i < chapters.length; i++) {
        const f = audio.find((a) => a.name === chapters[i].file)!;
        const uri =
          folder + String(i + 1) + "." + (f.name.split(".").pop() || "mp3");
        await FS.copyAsync({ from: f.uri, to: uri });
        files.push(uri);
      }
      const book: Book = {
        id,
        title: title.trim() || pdf.name,
        author: author.trim() || "Personal library",
        pdf: folder + "book.pdf",
        pageCount: pages,
        chapters,
        duration: chapters.reduce((n, c) => n + c.duration, 0),
        local: true,
        voice: "Your audio · your pace",
      };
      const saved = await onAdded({ book, pdf: book.pdf, audio: files });
      if (!saved)
        throw Error(
          "Your book could not be saved. Free some storage and try again.",
        );
    } catch (e) {
      if (createdFolder)
        await FS.deleteAsync(createdFolder, { idempotent: true }).catch(
          () => {},
        );
      setError(
        e instanceof Error
          ? e.message
          : "The book could not be saved. Check device storage.",
      );
    } finally {
      setBusy("");
    }
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <Text style={s.description}>
        Bring a PDF and its narration. Your files stay on this device.
      </Text>
      <Text style={s.fieldLabel}>Book title</Text>
      <TextInput
        style={s.input}
        value={title}
        onChangeText={setTitle}
        placeholder="Book title"
        placeholderTextColor={s.colors.muted}
      />
      <Text style={s.fieldLabel}>Author</Text>
      <TextInput
        style={s.input}
        value={author}
        onChangeText={setAuthor}
        placeholder="Optional"
        placeholderTextColor={s.colors.muted}
      />
      <Pressable style={s.fileButton} onPress={() => pick("pdf")}>
        <Feather name="file-text" size={23} color={s.colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={s.chapterText}>Book PDF</Text>
          <Text style={s.small}>
            {pdf
              ? `${pdf.name}${pages ? ` · ${pages} pages` : " · Reading pages…"}`
              : "Choose one PDF"}
          </Text>
        </View>
      </Pressable>
      {pdf && pages === 0 && (
        <View style={{ width: 100, height: 1, opacity: 0 }}>
          <NativePdf
            key={pdf.uri}
            colors={s.colors}
            source={pdf.uri}
            page={1}
            onCount={setPages}
            onError={setError}
          />
        </View>
      )}
      <Pressable style={s.fileButton} onPress={() => pick("audio")}>
        <Feather name="headphones" size={23} color={s.colors.accent} />
        <View>
          <Text style={s.chapterText}>Narration</Text>
          <Text style={s.small}>
            {audio.length
              ? `${audio.length} audio files selected`
              : "Choose a full audiobook or chapter files"}
          </Text>
        </View>
      </Pressable>
      <Pressable style={s.fileButton} onPress={() => pick("timing")}>
        <Feather name="clock" size={23} color={s.colors.accent} />
        <View style={{ flex: 1 }}>
          <Text style={s.chapterText}>Timing JSON · optional</Text>
          <Text style={s.small}>
            {timing?.name || "Enables passage highlighting and automatic pages"}
          </Text>
        </View>
      </Pressable>
      <Text style={s.small}>
        Without timings, turn the original PDF pages manually while listening.
      </Text>
      {error && (
        <Text accessibilityRole="alert" style={s.errorText}>
          {error}
        </Text>
      )}
      <Pressable
        disabled={!!busy}
        style={[s.primary, { marginTop: 20 }, busy && { opacity: 0.5 }]}
        onPress={submit}
      >
        <Text style={s.primaryText}>{busy || "Add to my bookshelf"}</Text>
        <Feather name="plus" size={18} color={s.colors.onAccent} />
      </Pressable>
    </ScrollView>
  );
}
