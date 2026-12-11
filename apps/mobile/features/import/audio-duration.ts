// Measures how long an audio file is.

import { createAudioPlayer } from "expo-audio";

/** An audio file's length is only known after loading it. */
export async function duration(uri: string) {
  const p = createAudioPlayer({ uri }, { updateInterval: 100 });
  try {
    return await new Promise<number>((resolve, reject) => {
      const t = setTimeout(() => {
        sub.remove();
        reject(Error("This audio file could not be read."));
      }, 12000);
      const sub = p.addListener("playbackStatusUpdate", (s) => {
        if (s.isLoaded && s.duration > 0) {
          clearTimeout(t);
          sub.remove();
          resolve(s.duration);
        }
      });
    });
  } finally {
    p.remove();
  }
}
