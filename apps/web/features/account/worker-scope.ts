// Tells the offline service worker whose books it may serve.

/** Tells the service worker whose offline books it may serve, so one account never sees another's. */
export async function workerScope(
  account: string | null,
  expiresAt?: string,
  valid: () => boolean = () => true,
) {
  if (process.env.NODE_ENV !== "production") return;
  if (!("serviceWorker" in navigator)) return;
  let readyTimer: ReturnType<typeof setTimeout> | undefined;
  try {
    await navigator.serviceWorker.register("/sw.js");
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => {
        readyTimer = setTimeout(
          () => reject(Error("Offline storage is unavailable.")),
          5000,
        );
      }),
    ]);
  } catch (error) {
    if (navigator.serviceWorker.controller) throw error;
    return; // A tab without a controlling worker can read normally over the network.
  } finally {
    if (readyTimer) clearTimeout(readyTimer);
  }
  if (!navigator.serviceWorker.controller)
    await new Promise<void>((resolve) => {
      const done = () => {
        navigator.serviceWorker.removeEventListener("controllerchange", done);
        resolve();
      };
      navigator.serviceWorker.addEventListener("controllerchange", done);
      setTimeout(done, 3000);
    });
  if (!valid()) return;
  const worker = navigator.serviceWorker.controller;
  if (worker)
    await new Promise<void>((resolve, reject) => {
      const channel = new MessageChannel(),
        timer = setTimeout(
          () =>
            reject(
              Error("Offline storage could not be prepared. Please reload."),
            ),
          5000,
        );
      channel.port1.onmessage = () => {
        clearTimeout(timer);
        resolve();
      };
      worker.postMessage({ type: "reader-account", account, expiresAt }, [
        channel.port2,
      ]);
    });
}
