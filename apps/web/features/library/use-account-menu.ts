// The account menu in the top bar closes on outside click and Escape.
import { useEffect, useRef } from "react";

export function useAccountMenu() {
  const accountMenu = useRef<HTMLDetailsElement>(null);
  function closeAccountMenu(refocus = false) {
    const menu = accountMenu.current;
    if (!menu?.open) return;
    menu.open = false;
    // Dialogs return focus to the element that had it, so leave it on the visible button.
    if (refocus) menu.querySelector("summary")?.focus();
  }
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      if (!accountMenu.current?.contains(e.target as Node)) closeAccountMenu();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && accountMenu.current?.open)
        closeAccountMenu(true);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, []);

  return {
    accountMenu,
    closeAccountMenu,
  };
}
