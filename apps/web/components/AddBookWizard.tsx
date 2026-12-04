"use client";
import { useEffect, useState } from "react";
import { AUDIO_WORD_LIMIT, parseMarkdownToSource, validateBook, validateTimedBook, readerClient, ReaderApiError, sourceChars, type Book, type Chapter, type NormalizedBookSource, type NarrationJob, type NarrationCapacity, narrationFailureMessage } from "@pagechime/core";
import { useAccount } from "../lib/account";
import { materialize, type StoredBook } from "../lib/storage";
import { pdfLibrary } from "../lib/pdf";
import { unpackZip } from "../lib/zip";
import Modal from "./Modal";
import VoicePicker, { audioLimitNote, destinationNote, useVoiceChoice, withVoice, type VoiceRequest } from "./VoicePicker";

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

const GITHUB_HINT = "Enter a GitHub repository address, like https://github.com/owner/repository.";
function githubParts(value: string) {
  let url: URL;
  try { url = new URL(value.trim()); } catch { return null; }
  const parts = url.pathname.split('/').filter(Boolean);
  return url.protocol === "https:" && url.hostname === "github.com" && parts.length >= 2 ? parts : null;
}
async function githubText(value: string) {
  const parts = githubParts(value);
  if (!parts) throw Error(GITHUB_HINT);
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
export const slotsText = (c: NarrationCapacity) => c.free > 0 ? `${c.free} of ${c.limit} audio slots free` : "All audio generators are busy right now";
export default function AddBookWizard({ onClose, onImported }: { onClose: () => void; onImported: (book: Book, generating?: boolean, stay?: boolean) => void }) {
  const { account, storage: { putLocalBook, getLocalBooks } } = useAccount();
  const [step, setStep] = useState(1), [tab, setTab] = useState<'github'|'text'|'zip'|'pdf'>('github');
  const [text, setText] = useState(''), [github, setGithub] = useState('');
  const [zip, setZip] = useState<File | null>(null), [pdf, setPdf] = useState<File | null>(null), [audio, setAudio] = useState<File[]>([]), [timing, setTiming] = useState<File | null>(null);
  const [record, setRecord] = useState<StoredBook | null>(null), [source, setSource] = useState<NormalizedBookSource | null>(null);
  const [title, setTitle] = useState(''), [author, setAuthor] = useState('');
  const choice = useVoiceChoice(!!account, source ? sourceChars(source) : 0);
  const preset = choice.voice?.id ?? 'stoic-calm';
  const [job, setJob] = useState<NarrationJob | null>(null), [savedId, setSavedId] = useState('');
  const [capacity, setCapacity] = useState<NarrationCapacity | undefined>(undefined), [slotsCheck, setSlotsCheck] = useState(0), [refused, setRefused] = useState(false);
  useEffect(() => {
    if (step !== 2 || !account || !source) return;
    let cancelled = false;
    api.listNarrationJobs().then(r => { if (!cancelled) setCapacity(r.capacity); }, () => { if (!cancelled) setCapacity(undefined); });
    return () => { cancelled = true; };
  }, [step, account?.id, source, slotsCheck]);
  useEffect(() => {
    if (!savedId || step !== 3) return;
    let cancelled = false;
    async function poll() {
      try {
        const result = await api.listNarrationJobs();
        const current = result.jobs.filter(j => j.bookId === savedId).sort((a,b) => b.createdAt.localeCompare(a.createdAt))[0];
        if (cancelled) return;
        if (current) setJob(current);
        if (current?.status === 'ready') {
          const saved = (await getLocalBooks()).find(r => r.book.id === savedId);
          if (!cancelled && saved?.audio.length) { setRecord(saved); setStep(4); }
        }
      } catch { if (!cancelled) setError('Could not refresh audio status. Retrying…'); }
    }
    void poll(); const timer = setInterval(() => void poll(), 4000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [savedId, step, getLocalBooks]);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const oneClick = !!account && (tab === 'text' || tab === 'github');
  const [githubError, setGithubError] = useState('');
  async function prepare(generate = false) {
    setError('');
    if (tab === 'github' && !githubParts(github)) { setGithubError(GITHUB_HINT); document.getElementById('github-url')?.focus(); return; }
    setBusy(true);
    try {
      let next: StoredBook, src: NormalizedBookSource | null = null;
      if (tab === 'text' || tab === 'github') {
        const contents = tab === 'github' ? await githubText(github.trim()) : text;
        src = parseMarkdownToSource(contents, { sourceType: tab === 'github' ? 'github' : 'text' });
        if (!src.chapters.length || src.chapters.some(c => !c.text.trim())) throw Error('Add text for each chapter.');
        if (src.title === 'Untitled') {
          const first = src.chapters[0].paragraphs[0].trim().replace(/\s+/g, ' ');
          src = { ...src, title: first.length > 60 ? first.slice(0, 61).replace(/ [^ ]*$/, '').slice(0, 60) : first };
        }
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
      setRecord(next); setSource(src); setTitle(next.book.title); setAuthor(next.book.author); setRefused(false);
      // One click only when it costs nothing and the destination is on screen; otherwise show the price first.
      const request = generate && src && !audioLimitNote(src) && choice.catalog?.free ? choice.requestFor(sourceChars(src)) : null;
      if (request) await save(request, { record: next, source: src, title: next.book.title, author: next.book.author });
      else setStep(2);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not open this source.'); } finally { setBusy(false); }
  }
  function download() {
    if (!source) return;
    const data = withVoice({ ...source, title: title.trim(), author: author.trim() }, preset);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a'); a.href = url; a.download = 'source.json'; a.click(); URL.revokeObjectURL(url);
  }
  async function save(request: VoiceRequest | null = null, draft = { record, source, title, author }) {
    const { record, source, title, author } = draft;
    const generate = !!request;
    if (!record || !title.trim()) { setError('Enter a title.'); return; }
    setBusy(true); setError('');
    try {
      const narrationSource = source ? withVoice({ ...source, title: title.trim(), author: author.trim() }, request?.voicePreset ?? preset) : undefined;
      const updated = { ...record, narrationSource, book: { ...record.book, title: title.trim(), author: author.trim() } };
      await putLocalBook(updated);
      if (request && narrationSource) {
        try { await api.createNarrationJob({ bookId: updated.book.id, source: narrationSource, ...request }); }
        catch (e) {
          // The book is already saved (same id on every attempt): show it in the library and stay on this step.
          setError(e instanceof ReaderApiError && e.code ? e.message : "Book saved. Could not start audio; try again.");
          setRefused(true); setSlotsCheck(n => n + 1); setStep(2);
          // e.g. price_changed: show the current price and wait for a new click.
          if (e instanceof ReaderApiError) void choice.reload();
          onImported(materialize(updated), true, true);
          return;
        }
      }
      if (generate) { setRefused(false); setSavedId(updated.book.id); setStep(3); onImported(materialize(updated), true, true); }
      else onImported(materialize(updated), false);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not save your book.'); if (generate) setStep(2); } finally { setBusy(false); }
  }
  const words = record?.book.chapters.reduce((n,c) => n + c.segments.reduce((m,s) => m + (s.text.trim().match(/\S+/g)?.length || 0), 0), 0) || 0;
  const tooLong = source ? audioLimitNote(source) : null;
  return <Modal title="Add a book" onClose={busy ? () => {} : onClose} wide><div className="import-form">
    <ol className="wizard-stepper" aria-label="Book creation progress">{['Source', 'Book & Voice', 'Generating', 'Ready'].map((label, i) => <li key={label} aria-current={step === i + 1 ? 'step' : undefined}><span>{i + 1}</span>{label}</li>)}</ol>
    {step === 1 && <><div className="source-cards" role="group" aria-label="Source type">{([['github','GitHub URL'],['text','Paste / Markdown'],['zip','Colab Bundle (.zip)'],['pdf','PDF + Audio']] as const).map(([v,label]) => <button key={v} type="button" aria-pressed={tab === v} onClick={() => {setTab(v); setError('');}}>{label}</button>)}</div>
      {tab === 'github' && <><label>GitHub URL<input id="github-url" inputMode="url" value={github} aria-invalid={!!githubError} aria-describedby={githubError ? 'github-error' : undefined} onChange={e => { setGithub(e.target.value); setGithubError(''); }} onBlur={() => { if (github.trim() && !githubParts(github)) setGithubError(GITHUB_HINT); }} placeholder="https://github.com/owner/repository" /></label>{githubError && <p id="github-error" className="field-error" role="alert">{githubError}</p>}</>}
      {tab === 'text' && <><label>Upload text<input type="file" accept=".md,.txt,text/plain,text/markdown" onChange={e => { const f=e.target.files?.[0]; if(f) void f.text().then(setText); }} /></label><label>Paste text<textarea rows={8} value={text} aria-describedby="markdown-hint" onChange={e => setText(e.target.value)} /></label><p id="markdown-hint" className="account-hint">Use one # heading for the book title and ## headings to start each chapter. Audio works for books up to {AUDIO_WORD_LIMIT.toLocaleString("en-US")} words.</p></>}
      {tab === 'zip' && <label className="file-picker">Colab ZIP bundle {zip?.name}<input type="file" accept=".zip,application/zip" onChange={e => setZip(e.target.files?.[0] || null)} /></label>}
      {tab === 'pdf' && <><label>Book PDF<input type="file" accept=".pdf,application/pdf" onChange={e => setPdf(e.target.files?.[0] || null)} /></label><label>Audio files<input type="file" accept="audio/*" multiple onChange={e => setAudio(Array.from(e.target.files || []))} /></label><label>Timing JSON (optional)<input type="file" accept=".json,application/json" onChange={e => setTiming(e.target.files?.[0] || null)} /></label></>}
      {oneClick && choice.catalog?.free && choice.engine && <p className="account-hint">{destinationNote(choice.engine)}</p>}
      {oneClick ? <div className="wizard-actions"><button className="primary-button" disabled={busy || choice.loading} onClick={() => void prepare(true)}>{busy ? 'Opening…' : 'Create audiobook'}</button>{choice.catalog?.free && <button type="button" disabled={busy} onClick={() => void prepare()}>Choose title and voice</button>}</div> : <button className="primary-button" disabled={busy} onClick={() => void prepare()}>{busy ? 'Opening…' : 'Next'}</button>}</>}
    {step === 2 && <><label>Title<input value={title} onChange={e => setTitle(e.target.value)} /></label><label>Author<input value={author} onChange={e => setAuthor(e.target.value)} /></label><p className="wizard-summary">{record?.book.chapters.length} {record?.book.chapters.length === 1 ? 'chapter' : 'chapters'} · {words.toLocaleString()} words</p>{source && account && tooLong && <p className="account-error" role="alert">{tooLong}</p>}{source && account && !tooLong && <VoicePicker choice={choice} />}{source && account && !tooLong && capacity && <p className="wizard-slots" role="status">{slotsText(capacity)}</p>}<div className="wizard-actions"><button onClick={() => setStep(1)}>Back</button>{source && account && !tooLong && <button className="primary-button" disabled={busy || !choice.request} onClick={() => void save(choice.request)}>{refused ? 'Try again' : 'Create Audiobook'}</button>}<button disabled={busy} onClick={() => void save()}>{source ? 'Read without audio' : 'Save & read'}</button></div></>}
    {step === 3 && <><h2>Generating audio</h2><ol className="generation-stages"><li>Text prepared ✓</li><li>Queued{job && job.status !== 'queued' ? ' ✓' : '…'}</li><li>Synthesizing chapters {job?.status === 'synthesizing' ? `${Math.round(job.progressPct)}%` : ''}</li><li>Aligning words</li><li>Packaging</li></ol><p role="status">{job?.status === 'failed' ? narrationFailureMessage(job.error) : job?.status === 'ready' ? 'Attaching audio…' : job ? `${job.status} · ${Math.round(job.progressPct)}%` : 'Waiting for status…'}</p><p>This takes a few minutes. Audio is attached automatically; you can start reading meanwhile.</p><div className="wizard-actions"><button className="primary-button" onClick={() => { if (record) onImported(materialize(record), false); }}>Read while it generates</button><button className="source-link" type="button" onClick={download}>Download source.json</button></div></>}
    {step === 4 && <><h2>Audiobook ready</h2><p>Your book is ready to listen to.</p><button className="primary-button" onClick={() => { if (record) onImported(materialize(record), false); }}>Start Listening</button></>}
    {error && <p className="error-box" role="alert">{error}</p>}
  </div></Modal>;
}
