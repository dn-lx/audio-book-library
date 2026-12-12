// The reading appearance panel: text size, surface and spacing.
import { Modal, Pressable, Text, View } from "react-native";
import { type ReadingAppearance } from "@audio-book-library/core";
import { s } from "./book-text-styles";
import type { Dispatch, SetStateAction } from "react";
import type { ReaderColors } from "../../look";
import type { Type } from "../../theme";

import type { IconButton } from "./icon-button";

export function AppearanceModal({
  settings,
  setSettings,
  c,
  type,
  button,
  setAppearance,
  appearance,
  onTheme,
}: {
  settings: boolean;
  setSettings: Dispatch<SetStateAction<boolean>>;
  c: ReaderColors;
  type: Type;
  button: IconButton;
  setAppearance: Dispatch<SetStateAction<ReadingAppearance>>;
  appearance: ReadingAppearance;
  onTheme: (v: string) => void;
}) {
  return (
    <Modal
      visible={settings}
      transparent
      animationType="fade"
      onRequestClose={() => setSettings(false)}
    >
      <View style={s.scrim}>
        <View style={[s.panel, { backgroundColor: c.paper }]}>
          <View style={s.panelHead}>
            <Text style={[s.panelTitle, type.display, { color: c.ink }]}>
              Make yourself comfortable.
            </Text>
            {button("Close reading appearance", "x", () => setSettings(false))}
          </View>
          <View style={s.optionRow}>
            <Text style={[type.body, { color: c.ink }]}>Text size</Text>
            {button(
              "Smaller reading text",
              "minus",
              () =>
                setAppearance((a) => ({
                  ...a,
                  size: Math.max(17, a.size - 1),
                })),
              appearance.size <= 17,
            )}
            <Text style={[type.body, { color: c.ink }]}>{appearance.size}</Text>
            {button(
              "Larger reading text",
              "plus",
              () =>
                setAppearance((a) => ({
                  ...a,
                  size: Math.min(32, a.size + 1),
                })),
              appearance.size >= 32,
            )}
          </View>
          {(
            [
              {
                label: "Typeface",
                key: "font",
                values: ["serif", "sans"],
                labels: ["Book serif", "Clean sans"],
              },
              {
                label: "Line spacing",
                key: "leading",
                values: [1.5, 1.75, 2],
                labels: ["Compact", "Comfort", "Airy"],
              },
              {
                label: "Page width",
                key: "width",
                values: ["comfortable", "wide"],
                labels: ["Comfortable", "Wide"],
              },
              {
                label: "Page colour",
                key: "surface",
                values: ["paper", "sepia", "night"],
                labels: ["Paper", "Sepia", "Night"],
              },
            ] as const
          ).map((option) => (
            <View key={option.key} style={{ marginTop: 20 }}>
              <Text style={[type.body, s.optionLabel, { color: c.muted }]}>
                {option.label}
              </Text>
              <View style={s.optionRow}>
                {option.values.map((value, i) => (
                  <Pressable
                    key={String(value)}
                    accessibilityRole="button"
                    accessibilityState={{
                      selected: appearance[option.key] === value,
                    }}
                    style={[
                      s.option,
                      {
                        borderColor:
                          appearance[option.key] === value ? c.accent : c.line,
                        backgroundColor:
                          appearance[option.key] === value ? c.soft : undefined,
                      },
                    ]}
                    onPress={() => {
                      setAppearance(
                        (a) =>
                          ({
                            ...a,
                            [option.key]: value,
                          }) as ReadingAppearance,
                      );
                      if (option.key === "surface")
                        onTheme(value === "night" ? "night" : "paper");
                    }}
                  >
                    <Text style={[type.body, { color: c.ink, fontSize: 12 }]}>
                      {option.labels[i]}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
          <Pressable
            accessibilityRole="button"
            onPress={() => setSettings(false)}
            style={[s.done, { backgroundColor: c.accent }]}
          >
            <Text style={[type.bold, { color: c.onAccent }]}>
              Back to my book
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
