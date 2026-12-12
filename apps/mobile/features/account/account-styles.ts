// Phone sign-in screen: colours and spacing.
import { StyleSheet } from "react-native";
import { type Colors, type LookId } from "../../look";
import { lookType } from "../../theme";

export function makeStyles(c: Colors, look: LookId) {
  const f = lookType[look],
    room = look === "room",
    radius = room ? 10 : 12;
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: c.bg },
    content: {
      flexGrow: 1,
      justifyContent: "center",
      padding: 30,
      maxWidth: 500,
      width: "100%",
      alignSelf: "center",
    },
    emblem: {
      width: 70,
      height: 70,
      borderRadius: 35,
      backgroundColor: c.soft,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 20,
    },
    wordmark: {
      ...f.display,
      fontSize: 30,
      color: c.ink,
      marginBottom: 30,
    },
    leaf: { fontSize: 48, color: c.accent },
    eyebrow: {
      fontSize: 10,
      ...f.body,
      letterSpacing: 2,
      color: c.muted,
      marginBottom: 15,
    },
    title: {
      ...f.display,
      fontSize: 43,
      color: c.ink,
      letterSpacing: -1.4,
      marginBottom: 16,
    },
    intro: {
      ...f.body,
      fontSize: 15,
      lineHeight: 24,
      color: c.muted,
      marginBottom: 30,
    },
    label: {
      ...f.body,
      fontSize: 13,
      color: c.ink,
      marginBottom: 9,
      marginTop: 15,
    },
    input: {
      ...f.body,
      backgroundColor: c.paper,
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: radius,
      padding: 15,
      fontSize: 16,
      color: c.ink,
    },
    hint: {
      ...f.body,
      fontSize: 12,
      lineHeight: 19,
      color: c.muted,
      marginTop: 15,
    },
    error: { ...f.body, fontSize: 13, color: c.error, paddingVertical: 12 },
    primary: {
      backgroundColor: c.accent,
      padding: 18,
      borderRadius: radius,
      marginTop: 24,
      alignItems: "center",
    },
    primaryText: { ...(room ? {} : f.bold), color: c.onAccent, fontSize: 15 },
    link: {
      ...f.body,
      color: c.accent,
      textAlign: "center",
      padding: 20,
      fontSize: 13,
    },
  });
}

export type AccountStyles = ReturnType<typeof makeStyles>;
