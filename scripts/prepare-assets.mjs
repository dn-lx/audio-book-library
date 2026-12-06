import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdirSync, existsSync, copyFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const root = dirname(dirname(fileURLToPath(import.meta.url))),
  req = createRequire(join(root, "apps/web/package.json")),
  pub = join(root, "apps/web/public");
mkdirSync(pub, { recursive: true });
const { fetchPrivateLibrary } = await import("./fetch-private-library.mjs");
const restored = await fetchPrivateLibrary(pub);
if (restored) console.log("Private library verified:", restored.count, "files; version", restored.version.slice(0,12));
if (!existsSync(join(pub, "library.json")))
  writeFileSync(join(pub, "library.json"), '{"books":[]}');
try {
  copyFileSync(
    req.resolve("pdfjs-dist/legacy/build/pdf.worker.min.mjs"),
    join(pub, "pdf.worker.min.mjs"),
  );
} catch {}
const { guestLibraryPaths } = await import("./guest-library.mjs");
mkdirSync(join(root, ".generated"), { recursive: true });
writeFileSync(
  join(root, ".generated/guest-media.json"),
  JSON.stringify(await guestLibraryPaths(pub)),
);
if (!process.argv.includes("--web-only")) {
  await import("./bundle-mobile-book.mjs");
  await import("./build-pdf-viewer.mjs");
}
