import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unpackZip } from '../apps/web/lib/zip';
import { validateBook } from '../packages/core/src/index';

function storedZip(entries: Record<string, string>): ArrayBuffer {
  const local: Buffer[] = [], central: Buffer[] = []; let offset = 0;
  for (const [name, content] of Object.entries(entries)) {
    const n = Buffer.from(name), data = Buffer.from(content), l = Buffer.alloc(30), c = Buffer.alloc(46);
    l.writeUInt32LE(0x04034b50); l.writeUInt16LE(20, 4); l.writeUInt32LE(data.length, 18); l.writeUInt32LE(data.length, 22); l.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    local.push(l,n,data); central.push(c,n); offset += l.length+n.length+data.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(central.length/2, 8); end.writeUInt16LE(central.length/2, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...local,directory,end]); return zip.buffer.slice(zip.byteOffset,zip.byteOffset+zip.byteLength) as ArrayBuffer;
}
test('unpacks a stored Colab bundle', async () => {
  const result = await unpackZip(storedZip({ 'book.json': '{"title":"Book"}', 'audio/01.mp3': 'audio' }));
  assert.deepEqual(result.bookJson, { title: 'Book' }); assert.equal(await result.files.get('audio/01.mp3')?.text(), 'audio');
  await assert.rejects(() => unpackZip(storedZip({ 'book.json': '{}', '../escape': 'x' })));
});
test('validates a text-only book and rejects missing text or audio', () => {
  const book = { id:'text', title:'Text', author:'', pageCount:1, duration:0, chapters:[{ title:'One', audio:'', duration:0, segments:[{ start:0,end:0,page:1,text:'Hello' }] }] };
  assert.equal(validateBook(book).pdf, '');
  assert.throws(() => validateBook({ ...book, chapters:[{ ...book.chapters[0], segments:[] }] }));
  assert.throws(() => validateBook({ ...book, chapters:[{ ...book.chapters[0], audio:'chapter.mp3' }] }));
});
