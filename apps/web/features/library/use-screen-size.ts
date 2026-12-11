// Tracks narrow and wide screens, and closes the drawer when the screen grows.
import { useEffect } from "react";
import type { Dispatch, SetStateAction } from "react";

export function useScreenSize({
  setNarrow,
  setDrawer,
  setWide,
}: {
  setNarrow: Dispatch<SetStateAction<boolean>>;
  setDrawer: Dispatch<SetStateAction<boolean>>;
  setWide: Dispatch<SetStateAction<boolean>>;
}) {
  useEffect(() => {
    const query = matchMedia("(max-width: 767px)");
    const changed = () => {
      setNarrow(query.matches);
      if (!query.matches) setDrawer(false);
    };
    changed();
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    const query = matchMedia("(min-width: 1280px)");
    const changed = () => setWide(query.matches);
    changed();
    query.addEventListener("change", changed);
    return () => query.removeEventListener("change", changed);
  }, []);
}
