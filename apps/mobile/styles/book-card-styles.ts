// Phone app styles: book covers and book detail cards.
import { StyleSheet } from "react-native";
import { type Type } from "../theme";
import { type Colors } from "../look";

export function bookCardStyles({
  shelf,
  f,
  room,
  c,
  studio,
}: {
  shelf: boolean;
  f: Type;
  room: boolean;
  c: Colors;
  studio: boolean;
}) {
  return StyleSheet.create({
    toneCover: {
      flex: 1,
      borderRadius: 14,
      padding: shelf ? 22 : 8,
      justifyContent: shelf ? "space-between" : "flex-end",
      overflow: "hidden",
    },
    toneName: {
      ...f.display,
      fontSize: shelf ? 40 : 12,
      lineHeight: shelf ? 42 : 15,
    },
    toneAuthor: { ...f.body, fontSize: 13 },
    bookCover: {
      height: 224,
      width: 158,
      backgroundColor: "#b46d48",
      borderRadius: 3,
      padding: 18,
      alignItems: "center",
      transform: [{ rotate: "-5deg" }],
      boxShadow: "8px 12px 23px rgba(75,51,30,0.2)",
    },
    coverAuthor: {
      ...f.body,
      fontSize: 7,
      letterSpacing: 1.2,
      color: "#f8eedc",
      textAlign: "center",
    },
    coverTitle: {
      fontSize: 25,
      fontWeight: "600",
      letterSpacing: -1,
      color: "#f8eedc",
      textAlign: "center",
      lineHeight: 27,
      marginTop: 27,
    },
    coverLine: {
      height: 1,
      width: 35,
      backgroundColor: "#f8eedc",
      marginTop: 17,
      marginBottom: 12,
    },
    coverSubtitle: {
      ...f.body,
      fontSize: 8,
      lineHeight: 13,
      textAlign: "center",
      color: "#f8eedc",
    },
    coverFoot: {
      ...f.body,
      fontSize: 6,
      letterSpacing: 1.2,
      color: "#f8eedc",
      marginTop: "auto",
    },
    bookInfo: {
      paddingTop: room ? 24 : shelf ? 14 : 0,
      flex: shelf ? undefined : 1,
      alignItems: "flex-start",
    },
    bookTitle: {
      ...f.display,
      fontSize: room ? 32 : shelf ? 22 : 20,
      letterSpacing: -0.8,
      color: c.ink,
      marginTop: room ? 12 : 0,
    },
    author: { ...f.body, fontSize: 12, color: c.muted, marginTop: 8 },
    description: {
      ...f.body,
      fontSize: 12,
      lineHeight: 22,
      color: c.muted,
      marginTop: 14,
      marginBottom: 17,
    },
    facts: {
      flexDirection: "row",
      flexWrap: "wrap",
      columnGap: studio ? 12 : 19,
    },
    primary: {
      minHeight: 46,
      borderRadius: room ? 6 : 10,
      backgroundColor: c.accent,
      paddingHorizontal: studio ? 14 : 20,
      paddingVertical: 13,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: room ? 25 : 8,
      marginTop: room ? 21 : studio ? 12 : 16,
    },
    primaryText: { color: c.onAccent, fontSize: 12, ...f.bold },
    voice: { ...f.body, fontSize: 9, color: c.muted, marginTop: 13 },
    progressBlock: { alignSelf: "stretch", marginTop: 18 },
    spaceBetween: { flexDirection: "row", justifyContent: "space-between" },
    progressTrack: {
      height: shelf ? 5 : 3,
      backgroundColor: c.line,
      borderRadius: 3,
      marginTop: 6,
    },
    progressFill: {
      height: shelf ? 5 : 3,
      backgroundColor: c.accent,
      borderRadius: 3,
    },
    footer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
      paddingTop: 24,
    },
    footerText: {
      ...f.display,
      fontSize: 15,
      fontStyle: "italic",
      lineHeight: 21,
      color: c.muted,
    },
  });
}
