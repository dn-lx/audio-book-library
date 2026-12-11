import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ActivityIndicator,
  Platform,
  View,
  type TextStyle,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import { Asset } from "expo-asset";
import * as FS from "expo-file-system/legacy";
import { BricolageGrotesque_800ExtraBold } from "@expo-google-fonts/bricolage-grotesque/800ExtraBold";
import { InstrumentSans_400Regular } from "@expo-google-fonts/instrument-sans/400Regular";
import { InstrumentSans_600SemiBold } from "@expo-google-fonts/instrument-sans/600SemiBold";
import { InstrumentSans_700Bold } from "@expo-google-fonts/instrument-sans/700Bold";
import { SpaceGrotesk_400Regular } from "@expo-google-fonts/space-grotesk/400Regular";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { defaultLook, knownLook, lookKey, type LookId } from "./look";

// Bundled with the app; nothing is fetched from a font service.
const files = {
  BricolageGrotesque_800ExtraBold,
  InstrumentSans_400Regular,
  InstrumentSans_600SemiBold,
  InstrumentSans_700Bold,
  SpaceGrotesk_400Regular,
  SpaceGrotesk_700Bold,
  Inter_400Regular,
  Inter_600SemiBold,
  Inter_700Bold,
};

export type Type = {
  display: TextStyle;
  body: TextStyle;
  medium: TextStyle;
  bold: TextStyle;
};
const serif = Platform.OS === "ios" ? "Georgia" : "serif";
// Bundled families carry their own weight, so they never set fontWeight.
export const lookType: Record<LookId, Type> = {
  room: {
    display: { fontFamily: serif },
    body: {},
    medium: { fontWeight: "600" },
    bold: { fontWeight: "600" },
  },
  shelf: {
    display: { fontFamily: "BricolageGrotesque_800ExtraBold" },
    body: { fontFamily: "InstrumentSans_400Regular" },
    medium: { fontFamily: "InstrumentSans_600SemiBold" },
    bold: { fontFamily: "InstrumentSans_700Bold" },
  },
  studio: {
    display: { fontFamily: "SpaceGrotesk_700Bold" },
    body: { fontFamily: "Inter_400Regular" },
    medium: { fontFamily: "Inter_600SemiBold" },
    bold: { fontFamily: "Inter_700Bold" },
  },
};

type Value = { look: LookId; setLook: (id: LookId) => void };
const Context = createContext<Value>({ look: defaultLook, setLook: () => {} });
export const useLook = () => useContext(Context);

export function LookProvider({ children }: { children: ReactNode }) {
  const [look, setValue] = useState<LookId | null>(null);
  const chosen = useRef(false);
  const [fontsLoaded, fontError] = useFonts(files);
  useEffect(() => {
    AsyncStorage.getItem(lookKey)
      .catch(() => null)
      .then((saved) => {
        if (!chosen.current) setValue(knownLook(saved));
      });
  }, []);
  const setLook = useCallback((id: LookId) => {
    chosen.current = true;
    setValue(id);
    // If storage is unavailable the choice lasts until the app closes.
    AsyncStorage.setItem(lookKey, id).catch(() => {});
  }, []);
  // A font that fails to load falls back to the system face.
  if (!look || (!fontsLoaded && !fontError))
    return (
      <View style={{ flex: 1, justifyContent: "center" }}>
        <ActivityIndicator />
      </View>
    );
  return (
    <Context.Provider value={{ look, setLook }}>{children}</Context.Provider>
  );
}

export type PageFonts = {
  face: string;
  reading: string;
  sans: string;
  display: string;
  weight: number;
};
const readerFaces = {
  shelf: {
    reading: InstrumentSans_400Regular,
    sans: InstrumentSans_400Regular,
    display: BricolageGrotesque_800ExtraBold,
    weight: 800,
  },
  studio: {
    reading: SpaceGrotesk_400Regular,
    sans: Inter_400Regular,
    display: SpaceGrotesk_700Bold,
    weight: 700,
  },
};
async function dataUrl(module: number) {
  const asset = Asset.fromModule(module);
  await asset.downloadAsync();
  const data = await FS.readAsStringAsync(asset.localUri || asset.uri, {
    encoding: FS.EncodingType.Base64,
  });
  return `data:font/ttf;base64,${data}`;
}
async function loadPageFonts(look: "shelf" | "studio"): Promise<PageFonts> {
  const f = readerFaces[look];
  const [reading, sans, display] = await Promise.all(
    [f.reading, f.sans, f.display].map(dataUrl),
  );
  const face = (name: string, url: string, weight: number) =>
    `@font-face{font-family:${name};font-weight:${weight};src:url(${url}) format("truetype")}`;
  return {
    face:
      face("pc-reading", reading, 400) +
      face("pc-sans", sans, 400) +
      face("pc-display", display, f.weight),
    reading: "pc-reading,sans-serif",
    sans: "pc-sans,sans-serif",
    display: "pc-display,sans-serif",
    weight: f.weight,
  };
}
const cache = new Map<LookId, Promise<PageFonts>>();
/** The book page is a WebView, which cannot see fonts loaded into the app. */
export function usePageFonts(look: LookId) {
  const [loaded, setLoaded] = useState<{ look: LookId; fonts: PageFonts }>();
  useEffect(() => {
    if (look === "room") return;
    let alive = true;
    let wanted = cache.get(look);
    if (!wanted) cache.set(look, (wanted = loadPageFonts(look)));
    wanted.then(
      (fonts) => alive && setLoaded({ look, fonts }),
      () => cache.delete(look),
    );
    return () => {
      alive = false;
    };
  }, [look]);
  return loaded?.look === look ? loaded.fonts : undefined;
}
