"use client";
import { useCallback, useEffect, useId, useState } from "react";
import { AUDIO_WORD_LIMIT, sourceWords, formatUsd, quoteUsd, readerClient, ReaderApiError, sourceChars, type NarrationCatalog, type NarrationEngine, type NormalizedBookSource } from "@pagechime/core";
import Modal from "./Modal";

const api = readerClient("/api/reader");
export type VoicePick = { engine?: string; voice?: string };
export type VoiceRequest = { engine: string; voicePreset: string; acceptedUsd: number };
export const destinationNote = (engine: NarrationEngine) => `Creating audio sends your book text to ${engine.textDestination}.`;
/** The sources sent to the server keep "qwen" here: the job's own engine field selects the narrator. */
export const withVoice = (source: NormalizedBookSource, voice: string): NormalizedBookSource =>
  ({ ...source, voicePreference: { ...source.voicePreference, engine: "qwen", presetId: voice } });

function resolve(catalog: NarrationCatalog | null, pick: VoicePick, chars: number) {
  const engine = catalog?.engines.find(e => e.id === pick.engine) ?? catalog?.engines[0];
  const voice = engine?.voices.find(v => v.id === pick.voice) ?? engine?.voices.find(v => v.id === "stoic-calm") ?? engine?.voices[0];
  const price = engine ? quoteUsd(chars, engine.usdPer10kChars) : 0;
  const affordable = !!catalog && (catalog.free || catalog.creditUsd >= price);
  const request: VoiceRequest | null = engine && voice && affordable ? { engine: engine.id, voicePreset: voice.id, acceptedUsd: price } : null;
  return { engine, voice, price, affordable, request };
}

export function useVoiceChoice(enabled: boolean, chars: number, initial: VoicePick = {}) {
  const [catalog, setCatalog] = useState<NarrationCatalog | null>(null);
  const [loading, setLoading] = useState(enabled), [failed, setFailed] = useState(false);
  const [pick, setPick] = useState<VoicePick>(initial);
  const reload = useCallback(async () => {
    setLoading(true);
    try { setCatalog(await api.listNarrationEngines()); setFailed(false); }
    catch { setCatalog(null); setFailed(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (enabled) void reload(); }, [enabled, reload]);
  const resolved = resolve(catalog, pick, chars);
  return {
    ...resolved,
    // Nothing can be confirmed while the shown price is being refreshed.
    request: loading ? null : resolved.request,
    requestFor: (otherChars: number) => (loading ? null : resolve(catalog, pick, otherChars).request),
    catalog, loading, failed, reload, setPick,
  };
}
export type VoiceChoice = ReturnType<typeof useVoiceChoice>;

export default function VoicePicker({ choice }: { choice: VoiceChoice }) {
  const { catalog, engine, voice, price, affordable } = choice;
  const group = useId();
  if (choice.failed) return <p role="alert">Voices could not load. <button type="button" className="source-link" onClick={() => void choice.reload()}>Retry</button></p>;
  if (!catalog) return <p role="status">Loading voices…</p>;
  if (!engine || !voice) return <p role="status">No voices are available right now.</p>;
  return <div className="voice-picker">
    <fieldset className="voice-tiles">
      <legend>Voice</legend>
      <div>{engine.voices.map(x => <label key={x.id}><input type="radio" name={`${group}-voice`} value={x.id} checked={voice.id === x.id} onChange={() => choice.setPick({ engine: engine.id, voice: x.id })} /><span>{x.label}</span></label>)}</div>
    </fieldset>
    <fieldset className="voice-engines">
      <legend>Engine</legend>
      <div>{catalog.engines.map(x => <label key={x.id}><input type="radio" name={`${group}-engine`} value={x.id} checked={engine.id === x.id} onChange={() => choice.setPick({ engine: x.id, voice: voice.id })} /><span><strong>{x.label}</strong><small>{formatUsd(x.usdPer10kChars)} per 10,000 characters</small></span></label>)}</div>
    </fieldset>
    <div className="voice-price">
      <p role="status">Estimated price: {formatUsd(price)}</p>
      <p>{catalog.free ? "Free for you (admin)" : `Your audio credit: ${formatUsd(catalog.creditUsd)}`}</p>
      <p>{destinationNote(engine)}</p>
    </div>
    {!affordable && <p className="account-error" role="alert">You do not have enough audio credit for this book. Your book is saved; ask the administrator to add credit.</p>}
  </div>;
}

/** Why this text cannot become audio, shown before any price or credit. */
export function audioLimitNote(source: NormalizedBookSource) {
  const words = sourceWords(source);
  return words > AUDIO_WORD_LIMIT
    ? `Audio works for books up to ${AUDIO_WORD_LIMIT.toLocaleString("en-US")} words. This one has ${words.toLocaleString("en-US")}. You can still read it.`
    : null;
}

/** Price and voice confirmation for a book that is already on the shelf. */
export function CreateAudioDialog({ title, source, initial, note, onCreate, onClose }: {
  title: string; source: NormalizedBookSource; initial?: VoicePick; note?: string;
  onCreate: (request: VoiceRequest) => Promise<void>; onClose: () => void;
}) {
  const tooLong = audioLimitNote(source);
  const choice = useVoiceChoice(!tooLong, sourceChars(source), initial);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function confirm() {
    if (!choice.request) return;
    setBusy(true); setError("");
    try { await onCreate(choice.request); }
    catch (e) {
      setError(e instanceof ReaderApiError && e.code ? e.message : "Could not start audio. Please try again.");
      // A refusal can mean the price or credit changed. Show fresh values; the user decides again.
      if (e instanceof ReaderApiError) void choice.reload();
      setBusy(false);
    }
  }
  if (tooLong) return <Modal title={`Create audio · ${title}`} onClose={onClose}><div className="import-form">
    <p className="account-error" role="alert">{tooLong}</p>
    <div className="wizard-actions"><button type="button" className="primary-button" onClick={onClose}>Close</button></div>
  </div></Modal>;
  return <Modal title={`Create audio · ${title}`} onClose={busy ? () => {} : onClose}><div className="import-form">
    <VoicePicker choice={choice} />
    {note && <p className="wizard-slots" role="status">{note}</p>}
    <div className="wizard-actions"><button type="button" className="primary-button" disabled={busy || !choice.request} onClick={() => void confirm()}>{busy ? "Starting…" : "Create audio"}</button><button type="button" disabled={busy} onClick={onClose}>Cancel</button></div>
    {error && <p className="error-box" role="alert">{error}</p>}
  </div></Modal>;
}
