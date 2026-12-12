// The bar under the text with the chapter and the narration controls.
import { Pressable, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { type ReadingSelection } from "@audio-book-library/core";
import { s } from "./book-text-styles";
import type { ReaderColors } from "../../look";
import type { Type } from "../../theme";
import type { Dispatch, SetStateAction } from "react";

import type { IconButton } from "./icon-button";

export function ReadingBottomBar({
  follow,
  onFollow,
  c,
  type,
  selection,
  button,
  onAnnotate,
  setSelection,
}: {
  follow: boolean;
  onFollow: (v: boolean) => void;
  c: ReaderColors;
  type: Type;
  selection: ReadingSelection | null;
  button: IconButton;
  onAnnotate: (draft: ReadingSelection, kind: "note" | "highlight") => void;
  setSelection: Dispatch<SetStateAction<ReadingSelection | null>>;
}) {
  return (
    <View style={s.bottom}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: follow }}
        onPress={() => onFollow(!follow)}
        style={s.follow}
      >
        <Feather name="headphones" size={15} color={c.accent} />
        <Text style={[type.medium, { color: c.accent, fontSize: 11 }]}>
          {follow ? "Following audio" : "Follow audio"}
        </Text>
      </Pressable>
      {selection ? (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {button("Highlight selected quotation", "edit-2", () => {
            onAnnotate(selection, "highlight");
            setSelection(null);
          })}
          {button("Add note to selected quotation", "edit-3", () => {
            onAnnotate(selection, "note");
            setSelection(null);
          })}
          {button("Dismiss selected quotation", "x", () => setSelection(null))}
        </View>
      ) : (
        <Text style={[type.body, { color: c.muted, fontSize: 10 }]}>
          Select text to keep it.
        </Text>
      )}
    </View>
  );
}
