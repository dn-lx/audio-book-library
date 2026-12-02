"use client";
import { useState } from "react";
import { parseMarkdownToSource, validateBook, validateTimedBook, readerClient, type Book, type Chapter, type NormalizedBookSource } from "@pagechime/core";
import { useAccount } from "../lib/account";
import { materialize, type StoredBook } from "../lib/storage";
import { pdfLibrary } from "../lib/pdf";
import { unpackZip } from "../lib/zip";
import Modal from "./Modal";

async function audioDuration(file: File) {
  const url = URL.createObjectURL(file);
  try {
    return await new Promise<number>((resolve, reject) => {
      const a = new Audio();
      a.preload = "metadata";
      const timer = setTimeout(() => {
        a.src = "";
        reject(
          new Error(
            `Could not read “${file.name}”. Choose a supported audio file.`,
          ),
        );
      }, 12000);
      a.onloadedmetadata = () => {
        clearTimeout(timer);
        const n = a.duration;
        a.src = "";
        Number.isFinite(n) && n > 0
          ? resolve(n)
          : reject(new Error("The audio duration could not be read."));
      };
      a.onerror = () => {
        clearTimeout(timer);
        a.src = "";
        reject(new Error(`“${file.name}” is not a supported audio file.`));
      };
      a.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function githubText(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.hostname !== "github.com") throw Error("Enter a GitHub repository URL.");
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts.length < 2) throw Error("Enter a GitHub repository URL.");
  const [owner, repo] = parts;
  const branch = parts[2] === 'tree' || parts[2] === 'blob' ? parts[3] : '';
  const path = parts.slice(branch ? 4 : 2).join('/');
  const candidates = /\.(md|txt)$/i.test(path) ? [path] : [path && `${path}/index.md`, path && `${path}/README.md`, 'index.md', 'README.md'].filter(Boolean);
  for (const candidate of candidates) {
    const api = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${candidate.split('/').map(encodeURIComponent).join('/')} ${branch ? `?ref=${encodeURIComponent(branch)}` : ''}`.replace(' ', '');
    const response = await fetch(api, { headers: { Accept: 'application/vnd.github.raw+json' } });
    if (response.ok) return response.text();
  }
  throw Error("Could not find index.md or README.md in that repository.");
}
const api = readerClient("/api/reader");
export default function AddBookWizard({ onClose, onImported }: { onClose: () => void; onImported: (book: Book, generating?: boolean) => void }) {
  const { account, storage: { putLocalBook } } = useAccount();
  const [step, setStep] = useState(1), [tab, setTab] = useState<'text'|'zip'|'pdf'>('text');
  const [text, setText] = useState(''), [github, setGithub] = useState('');
  const [zip, setZip] = useState<File | null>(null), [pdf, setPdf] = useState<File | null>(null), [audio, setAudio] = useState<File[]>([]), [timing, setTiming] = useState<File | null>(null);
  const [record, setRecord] = useState<StoredBook | null>(null), [source, setSource] = useState<NormalizedBookSource | null>(null);
  const [title, setTitle] = useState(''), [author, setAuthor] = useState(''), [engine, setEngine] = useState<'qwen'|'chatterbox'>('qwen'), [preset, setPreset] = useState('stoic-calm');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  async function prepare() {
    setBusy(true); setError('');
    try {
      let next: StoredBook, src: NormalizedBookSource | null = null;
      if (tab === 'text') {
        const contents = github.trim() ? await githubText(github.trim()) : text;
        src = parseMarkdownToSource(contents, { sourceType: github.trim() ? 'github' : 'text' });
        if (!src.chapters.length || src.chapters.some(c => !c.text.trim())) throw Error('Add text for each chapter.');
        const chapters: Chapter[] = src.chapters.map(c => ({ title: c.title, audio: '', duration: 0, segments: c.paragraphs.map(p => ({ text: p, start: 0, end: 0, page: 1 })) }));
        next = { book: validateBook({ id: 'local-' + crypto.randomUUID(), title: src.title, author: src.author, pdf: '', pageCount: 1, duration: 0, chapters }), audio: [] };
      } else if (tab === 'zip') {
        if (!zip) throw Error('Choose a Colab ZIP bundle.');
        const bundle = await unpackZip(zip);
        const raw = bundle.bookJson as Book;
        if (!raw || !Array.isArray(raw.chapters)) throw Error('Bundle book.json needs chapters.');
        const ordered = raw.chapters.map(c => { const name = c.file || c.audio; const blob = bundle.files.get(name); if (!blob) throw Error(`Missing audio file: ${name}`); return { name, blob }; });
        const book = validateBook({ ...raw, id: 'local-' + crypto.randomUUID(), pdf: '', cover: undefined });
        next = { book, audio: ordered, cover: bundle.files.get('cover.webp') || null };
      } else {
        if (!pdf || !audio.length) throw Error('Choose a PDF and at least one audio file.');
        const lib = await pdfLibrary(), doc = await lib.getDocument({ data: new Uint8Array(await pdf.arrayBuffer()), isEvalSupported: false }).promise;
        const pageCount = doc.numPages; await doc.destroy();
        const files = [...audio].sort((a,b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
        let chapters: Chapter[];
        if (timing) { if (timing.size > 3 * 1024 * 1024) throw Error('Timing JSON must be smaller than 3 MB.'); chapters = validateTimedBook(JSON.parse(await timing.text()), files.map(f => f.name), pageCount); }
        else chapters = await Promise.all(files.map(async f => ({ title: f.name.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' '), file: f.name, audio: f.name, duration: await audioDuration(f), segments: [] })));
        next = { book: { id: 'local-' + crypto.randomUUID(), title: pdf.name.replace(/\.pdf$/i, '').replace(/[_-]/g, ' '), author: '', pdf: '', pageCount, chapters, duration: chapters.reduce((n,c) => n+c.duration,0) }, pdf, audio: chapters.map(c => { const f = files.find(x => x.name === c.file)!; return { name: f.name, blob: f }; }) };
      }
      setRecord(next); setSource(src); setTitle(next.book.title); setAuthor(next.book.author); setStep(2);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open this source.'); } finally { setBusy(false); }
  }
  function download() {
    if (!source) return;
    const data = { ...source, title: title.trim(), author: author.trim(), voicePreference: { engine, presetId: preset } };
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'source.json'; a.click(); URL.revokeObjectURL(url);
  }
  async function save(generate = false) {
    if (!record || !title.trim()) { setError('Enter a title.'); return; }
    setBusy(true); setError('');
    try {
      const narrationSource = source ? { ...source, title: title.trim(), author: author.trim(), voicePreference: { engine, presetId: preset } } : undefined;
      const updated = { ...record, narrationSource, book: { ...record.book, title: title.trim(), author: author.trim() } };
      await putLocalBook(updated);
      if (generate && narrationSource) {
        try { await api.createNarrationJob({ bookId: updated.book.id, source: narrationSource, engine, voicePreset: preset }); }
        catch { setError("Book saved. Could not start audio; try again."); return; }
      }
      onImported(materialize(updated), generate);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save your book.'); } finally { setBusy(false); }
  }
  const words = record?.book.chapters.reduce((n,c) => n + c.segments.reduce((m,s) => m + (s.text.trim().match(/\S+/g)?.length || 0), 0), 0) || 0;
  return <Modal title="Add a book" onClose={busy ? () => {} : onClose} wide><div className="import-form">
    <p>Step {step} of 3 · {['Choose source', "Preview & Writer’s Voice", 'Save'][step-1]}</p>
    {step === 1 && <><div role="group" aria-label="Source type">{([['text','GitHub / Markdown / Text'],['zip','Colab Bundle (.zip)'],['pdf','PDF + Audio']] as const).map(([v,label]) => <button key={v} type="button" aria-pressed={tab === v} onClick={() => {setTab(v); setError('');}}>{label}</button>)}</div>
      {tab === 'text' && <><label>GitHub URL<input value={github} onChange={e => setGithub(e.target.value)} placeholder="https://github.com/owner/repository/tree/main/book" /></label><label>Upload text<input type="file" accept=".md,.txt,text/plain,text/markdown" onChange={e => { const f=e.target.files?.[0]; if(f) void f.text().then(setText); }} /></label><label>Paste text<textarea rows={8} value={text} onChange={e => setText(e.target.value)} /></label></>}
      {tab === 'zip' && <label className="file-picker" onDragOver={e => e.preventDefault()} onDrop={e => {e.preventDefault(); setZip(e.dataTransfer.files[0] || null);}}>Colab ZIP bundle {zip?.name}<input type="file" accept=".zip,application/zip" onChange={e => setZip(e.target.files?.[0] || null)} /></label>}
      {tab === 'pdf' && <><label>Book PDF<input type="file" accept=".pdf,application/pdf" onChange={e => setPdf(e.target.files?.[0] || null)} /></label><label>Audio files<input type="file" accept="audio/*" multiple onChange={e => setAudio(Array.from(e.target.files || []))} /></label><label>Timing JSON (optional)<input type="file" accept=".json,application/json" onChange={e => setTiming(e.target.files?.[0] || null)} /></label></>}
      <button className="primary-button" disabled={busy} onClick={() => void prepare()}>{busy ? 'Opening…' : 'Next'}</button></>}
    {step === 2 && <><label>Title<input value={title} onChange={e => setTitle(e.target.value)} /></label><label>Author<input value={author} onChange={e => setAuthor(e.target.value)} /></label><p>{record?.book.chapters.length} chapters · {words.toLocaleString()} words</p><ol>{record?.book.chapters.map((c,i) => <li key={i}>{c.title}</li>)}</ol><label>Engine<select value={engine} onChange={e => setEngine(e.target.value as typeof engine)}><option value="qwen">Qwen</option><option value="chatterbox">Chatterbox</option></select></label><label>Preset voice<select value={preset} onChange={e => setPreset(e.target.value)}>{['stoic-calm','warm-storyteller','modern-conversational','academic-crisp','british-editorial'].map(v => <option key={v}>{v}</option>)}</select></label><button onClick={() => setStep(1)}>Back</button><button className="primary-button" onClick={() => setStep(3)}>Next</button></>}
    {step === 3 && <>{source && <button className="source-link" type="button" onClick={download}>Download source.json</button>}<button onClick={() => setStep(2)}>Back</button>{source && account && <button className="primary-button" disabled={busy} onClick={() => void save(true)}>{busy ? 'Saving...' : 'Save & generate audio'}</button>}<button className={source && account ? "secondary-button" : "primary-button"} disabled={busy} onClick={() => void save()}>{busy ? 'Saving...' : source ? 'Save text only' : 'Save & read'}</button></>}
    {error && <p className="error-box" role="alert">{error}</p>}
  </div></Modal>;
}
