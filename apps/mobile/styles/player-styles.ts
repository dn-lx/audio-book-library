// Phone app styles: the audio player bar and toast messages.
import { StyleSheet } from "react-native";
import { type Type } from "../theme";
import { type Colors } from "../look";

export function playerStyles({
  c,
  f,
  studio,
  room,
  shelf,
}: {
  c: Colors;
  f: Type;
  studio: boolean;
  room: boolean;
  shelf: boolean;
}) {
  return StyleSheet.create({
    player: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      backgroundColor: c.paper,
      borderTopWidth: 1,
      borderColor: c.line,
      paddingTop: 10,
      paddingHorizontal: 21,
    },
    playerTop: { flexDirection: "row", alignItems: "center", gap: 8 },
    playerTitle: {
      ...f.display,
      fontSize: 17,
      color: c.ink,
    },
    rateButton: { padding: 11 },
    rateText: { fontSize: 12, ...f.medium, color: c.ink },
    playerControls: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      marginTop: 4,
    },
    bigPlay: {
      width: studio ? 56 : 52,
      height: 52,
      backgroundColor: c.accent,
      borderRadius: room ? 26 : shelf ? 12 : 22,
      alignItems: "center",
      justifyContent: "center",
    },
    skip: {
      width: 48,
      height: 48,
      gap: 2,
      alignItems: "center",
      justifyContent: "center",
    },
    skipNumber: {
      fontSize: 11,
      ...f.medium,
      color: c.muted,
    },
    seekRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 3,
    },
    time: {
      ...f.body,
      fontSize: 9,
      color: c.muted,
      fontVariant: ["tabular-nums"],
    },
    errorText: {
      ...f.body,
      fontSize: 11,
      lineHeight: 18,
      color: c.error,
      paddingVertical: 8,
    },
    toast: {
      position: "absolute",
      left: 20,
      right: 20,
      backgroundColor: c.ink,
      borderRadius: 8,
      padding: 13,
      flexDirection: "row",
      gap: 10,
      alignItems: "center",
    },
    toastText: {
      ...f.body,
      fontSize: 12,
      lineHeight: 18,
      color: c.paper,
      flex: 1,
    },
  });
}
