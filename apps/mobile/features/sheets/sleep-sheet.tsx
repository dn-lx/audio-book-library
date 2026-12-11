// Choosing the sleep timer.
import {
  Pressable,
  Text,
  View,
  FilterFunction,
  DimensionValue,
  CursorValue,
  BoxShadowValue,
} from "react-native";
import { Colors } from "../../look";
import type { Styles } from "../../styles";

export function SleepSheet({
  s,
  setSleepTimer,
}: {
  s: Styles;
  setSleepTimer: (minutes: number) => void;
}) {
  return (
    <View>
      <Text style={s.description}>
        Pause after a little listening. Keep Pagechime open for the timer to
        pause on time.
      </Text>
      {[0, 5, 15, 30, 60].map((m) => (
        <Pressable
          key={m}
          style={s.rateOption}
          onPress={() => setSleepTimer(m)}
        >
          <Text style={s.chapterText}>
            {m ? `${m} minutes` : "Turn off timer"}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
