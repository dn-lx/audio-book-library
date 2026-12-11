/**
 * Used by reader-app.tsx to open the ZIP of a finished audiobook. The file comes
 * from outside, so it is checked carefully before anything in it is used.
 */
/** Read ordinary single-disk ZIP bundles without extracting paths to the filesystem. */
export async function unpackZip(input: Blob | ArrayBuffer): Promise<{ bookJson: unknown; files: Map<string, Blob> }> {
  const bytes = new Uint8Array(input instanceof Blob ? await input.arrayBuffer() : input);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (n: number) => view.getUint16(n, true);
  const u32 = (n: number) => view.getUint32(n, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && u32(end) !== 0x06054b50) end--;
  if (end < 0 || end + 22 + u16(end + 20) !== bytes.length || u16(end + 4) || u16(end + 6) || u16(end + 8) !== u16(end + 10)) throw Error("Invalid or unsupported ZIP archive.");
  const count = u16(end + 10), offset = u32(end + 16), size = u32(end + 12);
  if (count > 10000 || offset + size > end) throw Error("Invalid ZIP directory.");
  const files = new Map<string, Blob>();
  let pos = offset, total = 0;
  for (let i = 0; i < count; i++) {
    if (pos + 46 > offset + size || u32(pos) !== 0x02014b50) throw Error("Invalid ZIP entry.");
    const flags = u16(pos + 8), method = u16(pos + 10), compressed = u32(pos + 20), length = u32(pos + 24);
    const nameLength = u16(pos + 28), extra = u16(pos + 30), comment = u16(pos + 32), local = u32(pos + 42);
    if (pos + 46 + nameLength + extra + comment > offset + size || flags & 1 || ![0, 8].includes(method) || local + 30 > offset || u32(local) !== 0x04034b50) throw Error("Unsupported ZIP entry.");
    const name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nameLength));
    if (!name || name.startsWith('/') || name.includes('\\') || name.split('/').includes('..') || files.has(name)) throw Error("Unsafe or duplicate ZIP path.");
    const start = local + 30 + u16(local + 26) + u16(local + 28);
    if (start + compressed > offset || (total += length) > 1024 * 1024 * 1024) throw Error("ZIP entry is too large or incomplete.");
    let blob = new Blob([bytes.slice(start, start + compressed)]);
    if (method === 8) blob = await new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    if (blob.size !== length) throw Error("ZIP entry has an invalid size.");
    if (!name.endsWith('/')) files.set(name, blob);
    pos += 46 + nameLength + extra + comment;
  }
  const manifest = files.get('book.json');
  if (!manifest || manifest.size > 10 * 1024 * 1024) throw Error("Bundle needs a valid book.json.");
  return { bookJson: JSON.parse(await manifest.text()), files };
}
