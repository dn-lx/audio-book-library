// The app's standard button.

import { Pressable } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { IconName } from "../types";
import type { makeStyles } from "../styles";

export function Button({
  icon,
  label,
  onPress,
  styles: s,
  active = false,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  styles: ReturnType<typeof makeStyles>;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        s.iconButton,
        active && s.iconActive,
        pressed && s.pressed,
        disabled && { opacity: 0.35 },
      ]}
    >
      <Feather
        name={icon}
        size={21}
        color={active ? s.colors.accent : s.colors.ink}
      />
    </Pressable>
  );
}
