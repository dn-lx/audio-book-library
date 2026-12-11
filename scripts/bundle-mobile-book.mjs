import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const assets = join(root, "apps/mobile/assets");
mkdirSync(assets, { recursive: true });
writeFileSync(join(assets, "catalog.generated.ts"), 'import type {Book} from "@audio-book-library/core";\nexport const catalog:{book:Book;audio:number[];pdf:number;cover:number}[]=[];\n');
