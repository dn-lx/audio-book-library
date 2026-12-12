// Phone app styles: page frame, header and the library intro.
import { StyleSheet } from "react-native";
import { type Type } from "../theme";
import { type Colors } from "../look";

export function shellStyles({
  c,
  f,
  shelf,
  room,
}: {
  c: Colors;
  f: Type;
  shelf: boolean;
  room: boolean;
}) {
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    header: {
      height: 64,
      paddingHorizontal: 16,
      borderBottomWidth: 1,
      borderColor: c.line,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    brand: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      flexShrink: 1,
      marginRight: 8,
    },
    logo: {
      ...f.display,
      fontSize: 26,
      letterSpacing: -1,
      flexShrink: 1,
      color: c.ink,
    },
    row: { flexDirection: "row", alignItems: "center" },
    iconButton: {
      height: 44,
      width: 44,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 22,
    },
    iconActive: { backgroundColor: c.soft },
    pressed: { opacity: 0.7, transform: [{ scale: 0.98 }] },
    library: {
      padding: 25,
      maxWidth: 1100,
      width: "100%",
      alignSelf: "center",
    },
    eyebrow: {
      fontSize: 9,
      letterSpacing: 1.5,
      ...f.medium,
      color: c.accent,
    },
    hero: {
      ...f.display,
      lineHeight: 59,
      letterSpacing: -2,
      color: c.ink,
      marginTop: 23,
    },
    heroAccent: { fontStyle: "italic", color: c.accent },
    intro: {
      ...f.body,
      fontSize: 12,
      lineHeight: 21,
      color: c.muted,
      marginTop: 18,
      marginBottom: 38,
    },
    sectionHead: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      paddingBottom: 15,
      borderBottomWidth: 1,
      borderColor: c.line,
    },
    sectionTitle: {
      ...f.display,
      fontSize: 25,
      color: c.ink,
    },
    small: { ...f.body, fontSize: 10, color: c.muted, lineHeight: 17 },
    muted: { ...f.body, fontSize: 13, color: c.muted },
    headline: {
      ...f.display,
      fontSize: 36,
      lineHeight: 39,
      letterSpacing: -0.8,
      color: c.ink,
      marginTop: 4,
      marginBottom: 24,
    },
    shelfGrid: shelf
      ? { flexDirection: "row", flexWrap: "wrap", columnGap: 24 }
      : {},
    feature: room
      ? {
          marginTop: 23,
          paddingBottom: 30,
          borderBottomWidth: 1,
          borderColor: c.line,
        }
      : shelf
        ? { marginTop: 23, width: "100%" }
        : {
            marginTop: 14,
            flexDirection: "row",
            alignItems: "flex-start",
            gap: 14,
            padding: 12,
            borderRadius: 18,
            backgroundColor: c.paper,
          },
    coverStage: room
      ? {
          height: 289,
          backgroundColor: c.bg === "#f5f3ec" ? "#e9e6dc" : "#363b2e",
          borderRadius: 9,
          alignItems: "center",
          justifyContent: "center",
        }
      : shelf
        ? { height: 260 }
        : { width: 84, height: 112 },
  });
}
