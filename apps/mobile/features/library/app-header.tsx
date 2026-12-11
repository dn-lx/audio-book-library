// The top bar with the logo and the main buttons.
import {
  Pressable,
  Text,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { Button } from "../../components/button";
import type { Dispatch, SetStateAction } from "react";
import type { Colors } from "../../look";
import type { Styles } from "../../styles";

export function AppHeader({
  s,
  save,
  setReading,
  width,
  colors,
  reading,
  setSheet,
  studio,
  theme,
  setTheme,
  store,
  themesInHeader,
  isGuest,
}: {
  s: Styles;
  save: () => Promise<void>;
  setReading: Dispatch<SetStateAction<boolean>>;
  width: number;
  colors: Colors;
  reading: boolean;
  setSheet: Dispatch<SetStateAction<string>>;
  studio: boolean;
  theme: string;
  setTheme: Dispatch<SetStateAction<string>>;
  store: (key: string, value: unknown) => Promise<boolean>;
  themesInHeader: boolean;
  isGuest: boolean;
}) {
  return (
    <View style={s.header}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="My library"
        onPress={() => {
          save();
          setReading(false);
        }}
        style={s.brand}
      >
        {width >= 500 && (
          <Feather name="feather" size={25} color={colors.accent} />
        )}
        <Text
          style={s.logo}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          Pagechime<Text style={{ color: colors.accent }}>.</Text>
        </Text>
      </Pressable>
      <View style={s.row}>
        {reading && (
          <Button
            icon="list"
            label="Book contents"
            styles={s}
            onPress={() => setSheet("chapters")}
          />
        )}
        {!studio && (
          <Button
            icon={theme === "night" ? "sun" : "moon"}
            label="Change reading theme"
            styles={s}
            onPress={() => {
              const t = theme === "night" ? "paper" : "night";
              setTheme(t);
              store("theme", t);
            }}
          />
        )}
        {themesInHeader && (
          <Button
            icon="droplet"
            label="Themes"
            styles={s}
            onPress={() => setSheet("themes")}
          />
        )}
        <Button
          icon="user"
          label="My account"
          styles={s}
          onPress={() => setSheet("account")}
        />
        <Button
          icon="plus"
          label="Add a book"
          styles={s}
          onPress={() => setSheet(isGuest ? "join" : "import")}
        />
      </View>
    </View>
  );
}
