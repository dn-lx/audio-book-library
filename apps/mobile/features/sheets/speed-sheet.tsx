// Choosing the playback speed.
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
import type { Colors } from "../../look";
import type { Styles } from "../../styles";

export function SpeedSheet({
  s,
  rate,
  changeRate,
  colors,
}: {
  s: Styles;
  rate: number;
  changeRate: (v: number) => void;
  colors: Colors;
}) {
  return (
    <View style={s.rates}>
      {[0.75, 0.85, 1, 1.15, 1.25, 1.5, 2].map((v) => (
        <Pressable
          key={v}
          style={[s.rateOption, rate === v && s.chapterSelected]}
          onPress={() => changeRate(v)}
        >
          <Text style={s.chapterText}>
            {v}×{v === 1 ? " · Recorded pace" : ""}
          </Text>
          {rate === v && (
            <Feather name="check" size={18} color={colors.accent} />
          )}
        </Pressable>
      ))}
    </View>
  );
}
