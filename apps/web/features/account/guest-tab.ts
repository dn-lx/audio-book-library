// Remembers that this browser tab is reading as a guest.

/** Marks a tab that is reading as a guest, so a reload does not return to sign-in. */
export const guestTab = "pagechime.guest";

export function markGuest(on: boolean) {
  try {
    if (on) sessionStorage.setItem(guestTab, "1");
    else sessionStorage.removeItem(guestTab);
  } catch {}
}

export function wasGuest() {
  try {
    return sessionStorage.getItem(guestTab) === "1";
  } catch {
    return false;
  }
}
