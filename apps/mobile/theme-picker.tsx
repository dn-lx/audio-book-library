import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { looks, type Colors } from "./look";
import { lookType, useLook } from "./theme";

export default function ThemePicker({ colors: c }: { colors: Colors }) {
  const { look, setLook } = useLook();
  const type = lookType[look];
  return (
    <ScrollView accessibilityRole="radiogroup" accessibilityLabel="Theme">
      {looks.map((l) => {
        const selected = look === l.id;
        const mark = { borderColor: selected ? c.accent : c.muted };
        return (
          <Pressable
            key={l.id}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${l.name}. ${l.detail}`}
            onPress={() => setLook(l.id)}
            style={[
              s.choice,
              {
                borderColor: selected ? c.accent : c.line,
                backgroundColor: selected ? c.soft : "transparent",
              },
            ]}
          >
            <View style={[s.radio, mark]}>
              {selected && (
                <View style={[s.dot, { backgroundColor: c.accent }]} />
              )}
            </View>
            <View style={[s.swatch, { borderColor: c.line }]}>
              {l.swatch.map((color) => (
                <View
                  key={color}
                  style={[s.chip, { backgroundColor: color }]}
                />
              ))}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[type.bold, { color: c.ink, fontSize: 15 }]}>
                {l.name}
              </Text>
              <Text style={[type.body, { color: c.muted, fontSize: 13 }]}>
                {l.detail}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
const s = StyleSheet.create({
  choice: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 2,
    borderRadius: 12,
  },
  radio: {
    width: 18,
    height: 18,
    borderRadius: 9,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  swatch: {
    flexDirection: "row",
    borderWidth: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  chip: { width: 18, height: 36 },
});
