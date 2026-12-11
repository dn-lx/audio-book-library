// The signed-in account: notes, voice, sync and sign out.
import {
  Pressable,
  ScrollView,
  Text,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import { Colors } from "../../look";
import type { ReaderSession } from "@audio-book-library/core";
import type { Dispatch, SetStateAction } from "react";
import type { Styles } from "../../styles";

export function AccountSheet({
  s,
  session,
  setSheet,
  isGuest,
  syncMessage,
  keepLocalChanges,
  setToast,
  logout,
}: {
  s: Styles;
  session: ReaderSession;
  setSheet: Dispatch<SetStateAction<string>>;
  isGuest: boolean;
  syncMessage: string;
  keepLocalChanges: () => Promise<void>;
  setToast: Dispatch<SetStateAction<string>>;
  logout: () => Promise<void>;
}) {
  return (
    <ScrollView>
      <Text style={s.sheetTitle}>{session.account.displayName}</Text>
      <Pressable onPress={() => setSheet(isGuest ? "join" : "notes")}>
        <Text style={[s.muted, { paddingVertical: 15 }]}>My notes →</Text>
      </Pressable>
      <Pressable onPress={() => setSheet("voices")}>
        <Text style={[s.muted, { paddingVertical: 15 }]}>
          Narration voice →
        </Text>
      </Pressable>
      <Text style={s.muted}>@{session.account.username}</Text>
      <Text style={[s.muted, { marginVertical: 18 }]}>
        Your bookmarks, notes and reading place belong to your account. Imported
        files stay on this device.
      </Text>
      {!!syncMessage && <Text style={s.muted}>{syncMessage}</Text>}
      {syncMessage.includes("another device") && (
        <Pressable
          onPress={() => {
            void keepLocalChanges().catch((e) => setToast(e.message));
          }}
        >
          <Text style={[s.muted, { paddingVertical: 15 }]}>
            Keep changes from this device
          </Text>
        </Pressable>
      )}
      {session.account.role === "admin" && (
        <Text style={s.muted}>
          Manage invitations and library access on the website.
        </Text>
      )}
      <Pressable
        style={s.primary}
        onPress={() => {
          void logout();
        }}
      >
        <Text style={s.primaryText}>Sign out</Text>
      </Pressable>
    </ScrollView>
  );
}
