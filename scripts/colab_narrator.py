import argparse
import gc
import hashlib
import json
import math
import re
import subprocess
import sys
import tempfile
import wave
import zipfile
from pathlib import Path

VOICE_PRESETS = {
    'stoic-calm': {'description': 'Calm, measured and reflective narration.'},
    'warm-storyteller': {'description': 'Warm, expressive storytelling.'},
    'modern-conversational': {'description': 'Natural, conversational narration.'},
    'academic-crisp': {'description': 'Clear, precise academic narration.'},
    'british-editorial': {'description': 'Measured British English editorial narration.'},
}


def chunk_text_for_tts(text: str, max_chars: int = 280) -> list[str]:
    if max_chars < 1:
        raise ValueError('max_chars must be positive')
    units = re.split(r'(?<=[.!?])\s+|\n\s*\n', text.strip())
    chunks, current = [], ''
    for unit in filter(None, units):
        while len(unit) > max_chars:
            if current:
                chunks.append(current); current = ''
            cut = unit.rfind(' ', 0, max_chars + 1)
            cut = cut if cut > 0 else max_chars
            chunks.append(unit[:cut]); unit = unit[cut:].lstrip()
        if current and len(current) + 1 + len(unit) > max_chars:
            chunks.append(current); current = ''
        current = (current + ' ' + unit).strip()
    if current: chunks.append(current)
    return chunks


def utf16len(text):
    return len(text.encode('utf-16-le')) // 2


def map_aligned_tokens_to_segments(chapter_text: str, aligned_words: list[dict], duration: float) -> list[dict]:
    if not math.isfinite(duration) or duration <= 0:
        raise ValueError('Duration must be positive and finite')
    paragraphs = list(re.finditer(r'\S(?:.*?\S)?(?=\n\s*\n|\Z)', chapter_text, re.S))
    matches = [[] for _ in paragraphs]
    cursor, last_end = 0, 0.0
    for item in aligned_words:
        token = str(item.get('word', '')).strip()
        # Alignment punctuation can differ; never invent a text location.
        token = token.strip('.,!?;:"“”‘’()[]{}')
        if not token: continue
        match = re.search(re.escape(token), chapter_text[cursor:], re.I)
        if not match: continue
        start_pos, end_pos = cursor + match.start(), cursor + match.end()
        start, end = float(item['start']), float(item['end'])
        if not all(map(math.isfinite, (start, end))):
            continue
        start = max(last_end, max(0.0, start))
        end = min(duration, end)
        if end <= start:
            continue
        index = next((i for i, p in enumerate(paragraphs) if p.start() <= start_pos and end_pos <= p.end()), None)
        if index is None: continue
        p = paragraphs[index]
        matches[index].append({'start': start, 'end': end, 'from': utf16len(chapter_text[p.start():start_pos]), 'to': utf16len(chapter_text[p.start():end_pos])})
        cursor, last_end = end_pos, end
    if not paragraphs or not any(matches):
        raise ValueError('Alignment did not match any words in chapter; review the transcript before exporting.')
    segments = []
    last_time = 0.0
    for i, (p, words) in enumerate(zip(paragraphs, matches)):
        if words:
            seg_start, seg_end = words[0]['start'], words[-1]['end']
            last_time = seg_end
        else:
            next_start = next((m[0]['start'] for m in matches[i + 1:] if m), duration)
            seg_start = last_time
            seg_end = max(seg_start + 0.01, next_start)
            last_time = seg_end
        segments.append({'start': seg_start, 'end': seg_end, 'page': 1, 'text': p.group(), 'words': words})
    return segments


_MODEL_CACHE: dict[str, object] = {}


def clear_model_cache() -> None:
    _MODEL_CACHE.clear()
    gc.collect()
    try:
        import torch
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except ImportError:
        pass


def align_audio_to_text(audio_path, chapter_text, model_size='base.en') -> list[dict]:
    try:
        import stable_whisper
        key = f'align:stable:{model_size}'
        model = _MODEL_CACHE.get(key)
        if model is None:
            model = stable_whisper.load_faster_whisper(model_size)
            _MODEL_CACHE[key] = model
        result = model.align(str(audio_path), chapter_text, language='en')
        if result is None:
            raise RuntimeError('Forced alignment returned no result')
        return [{'word': w.word, 'start': w.start, 'end': w.end} for s in result.segments for w in s.words if w.start is not None and w.end is not None]
    except ImportError:
        from faster_whisper import WhisperModel
        import torch
        use_cuda = torch.cuda.is_available()
        key = f'align:fw:{model_size}:{"cuda" if use_cuda else "cpu"}'
        model = _MODEL_CACHE.get(key)
        if model is None:
            model = WhisperModel(model_size, device='cuda' if use_cuda else 'cpu', compute_type='float16' if use_cuda else 'int8')
            _MODEL_CACHE[key] = model
        segments, _ = model.transcribe(str(audio_path), language='en', word_timestamps=True)
        return [
            {'word': w.word, 'start': float(w.start), 'end': float(w.end)}
            for s in segments
            for w in (s.words or [])
            if w.start is not None and w.end is not None
        ]


def build_pagechime_bundle(source: dict, chapter_audios: list[dict], output_zip: Path, voice_label: str) -> dict:
    if len(source['chapters']) != len(chapter_audios) or not chapter_audios:
        raise ValueError('Each source chapter requires an audio track')
    chapters = []
    for i, (chapter, audio) in enumerate(zip(source['chapters'], chapter_audios), 1):
        name = f'audio/{i:02d}.mp3'
        segments = audio.get('segments') or map_aligned_tokens_to_segments(chapter['text'], audio['aligned_words'], audio['duration'])
        chapters.append({'id': chapter.get('id', f'chapter-{i}'), 'title': chapter['title'], 'audio': name, 'file': name, 'duration': audio['duration'], 'segments': segments})
    book = {'id': source['id'], 'title': source['title'], 'author': source.get('author', ''), 'voice': voice_label, 'pageCount': 1, 'pdf': '', 'timing': 'word', 'timingProvenance': 'stable-ts forced alignment; review required', 'duration': sum(c['duration'] for c in chapters), 'chapters': chapters}
    cover = source.get('cover')
    if cover and Path(cover).is_file(): book['cover'] = 'cover.webp'
    output_zip = Path(output_zip)
    output_zip.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output_zip, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('book.json', json.dumps(book, ensure_ascii=False, indent=2))
        for chapter, audio in zip(chapters, chapter_audios): z.write(audio['path'], chapter['audio'])
        if 'cover' in book: z.write(cover, 'cover.webp')
    return book


def duration(path):
    value = subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', str(path)], text=True)
    return float(value.strip())


def _get_cached_model(key: str, loader):
    if key not in _MODEL_CACHE:
        _MODEL_CACHE[key] = loader()
    return _MODEL_CACHE[key]


def synthesize(engine, text, target, sample, preset, work_dir: Path | None = None):
    if engine == 'chatterbox':
        import torch
        from chatterbox.tts import ChatterboxTTS
        import torchaudio
        device = 'cuda' if torch.cuda.is_available() else 'cpu'
        model = _get_cached_model(f'chatterbox:{device}', lambda: ChatterboxTTS.from_pretrained(device=device))
        audio = model.generate(text, **({'audio_prompt_path': str(sample)} if sample else {}))
        torchaudio.save(str(target), audio, model.sr)
    elif engine == 'qwen':
        import torch
        import soundfile as sf
        from qwen_tts import Qwen3TTSModel
        device = 'cuda:0' if torch.cuda.is_available() else 'cpu'
        dtype = torch.bfloat16 if torch.cuda.is_available() else torch.float32
        kwargs = {'device_map': device, 'dtype': dtype, 'attn_implementation': 'sdpa'}
        if sample:
            model = _get_cached_model(f'qwen-base:{device}', lambda: Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', **kwargs))
            wavs, sr = model.generate_voice_clone(text=text, language='English', ref_audio=str(sample), x_vector_only_mode=True)
        else:
            # Generate one VoiceDesign reference clip and reuse it via Base cloning for consistent narration.
            ref_dir = work_dir or Path(tempfile.gettempdir())
            ref_wav = ref_dir / f'qwen-ref-{preset}.wav'
            if not ref_wav.exists():
                design = _get_cached_model(f'qwen-design:{device}', lambda: Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign', **kwargs))
                ref_text = 'In the quiet morning light, a clear and steady voice begins the chapter.'
                rw, rsr = design.generate_voice_design(text=ref_text, language='English', instruct=VOICE_PRESETS[preset]['description'])
                ref_dir.mkdir(parents=True, exist_ok=True)
                sf.write(str(ref_wav), rw[0], rsr)
            model = _get_cached_model(f'qwen-base:{device}', lambda: Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', **kwargs))
            wavs, sr = model.generate_voice_clone(text=text, language='English', ref_audio=str(ref_wav), x_vector_only_mode=True)
        sf.write(str(target), wavs[0], sr)
    elif engine == 'kokoro':
        import soundfile as sf
        import numpy as np
        from kokoro import KPipeline
        pipeline = _get_cached_model('kokoro:a', lambda: KPipeline(lang_code='a'))
        sf.write(str(target), np.concatenate([audio for _, _, audio in pipeline(text, voice='af_heart')]), 24000)
    else:
        import asyncio
        import edge_tts
        with tempfile.TemporaryDirectory() as temp:
            mp3 = Path(temp) / 'speech.mp3'
            asyncio.run(edge_tts.Communicate(text, 'en-US-AriaNeural').save(str(mp3)))
            subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', str(mp3), str(target)], check=True)


def main(argv=None):
    p = argparse.ArgumentParser(description='Generate private narration and forced word alignment')
    p.add_argument('source', type=Path)
    p.add_argument('--engine', choices=['chatterbox', 'qwen', 'kokoro', 'edge'], default='chatterbox')
    p.add_argument('--voice-sample', type=Path)
    p.add_argument('--voice-preset', choices=VOICE_PRESETS, default='stoic-calm')
    p.add_argument('--audition', action='store_true')
    p.add_argument('--work-dir', type=Path, default=Path('narration-work'))
    p.add_argument('--output-zip', type=Path, default=Path('pagechime.zip'))
    args = p.parse_args(argv)
    source = json.loads(args.source.read_text(encoding='utf-8-sig'))
    if args.voice_sample and args.engine not in ('chatterbox', 'qwen'): p.error('Voice samples require chatterbox or qwen')
    if args.engine == 'chatterbox' and not args.voice_sample and args.voice_preset != 'stoic-calm': p.error('Chatterbox does not support descriptive presets; use Qwen or an author sample')
    args.work_dir.mkdir(parents=True, exist_ok=True)
    if args.voice_sample and not 5 <= duration(args.voice_sample) <= 15: p.error('Voice sample must be 5–15 seconds')
    if args.audition:
        text = ' '.join(re.split(r'(?<=[.!?])\s+', source['chapters'][0]['text'].strip())[:2])
        synthesize(args.engine, text, Path('audition.wav'), args.voice_sample, args.voice_preset)
        print('Saved audition.wav'); return
    audios = []
    sample_hash = hashlib.sha256(args.voice_sample.read_bytes()).hexdigest() if args.voice_sample else ''
    for index, chapter in enumerate(source['chapters'], 1):
        paths = []
        for n, chunk in enumerate(chunk_text_for_tts(chapter['text']), 1):
            key = hashlib.sha256(json.dumps([chunk, args.engine, args.voice_preset, sample_hash, 'v1'], ensure_ascii=False).encode()).hexdigest()
            wav = args.work_dir / f'{key}.wav'; digest = wav.with_suffix('.sha256')
            if not wav.exists() or not digest.exists() or hashlib.sha256(wav.read_bytes()).hexdigest() != digest.read_text().strip():
                temporary = wav.with_suffix('.partial.wav')
                synthesize(args.engine, chunk, temporary, args.voice_sample, args.voice_preset)
                with wave.open(str(temporary), 'rb') as f:
                    if not f.getnframes(): raise ValueError('Empty generated audio')
                temporary.replace(wav)
                digest.write_text(hashlib.sha256(wav.read_bytes()).hexdigest())
            paths.append(wav)
        if not paths: raise ValueError('Empty chapter')
        # Decode and concatenate to a uniform format without exposing paths to a concat script.
        mp3 = args.work_dir / f'chapter-{index:02d}.mp3'
        command = ['ffmpeg', '-y', '-v', 'error']
        for path in paths: command += ['-i', str(path)]
        command += ['-filter_complex', ''.join(f'[{i}:a]' for i in range(len(paths))) + f'concat=n={len(paths)}:v=0:a=1[out]', '-map', '[out]', '-af', 'loudnorm=I=-18:TP=-2:LRA=7', '-ac', '1', '-ar', '24000', '-codec:a', 'libmp3lame', '-b:a', '96k', str(mp3)]
        subprocess.run(command, check=True)
        length = duration(mp3)
        words = align_audio_to_text(mp3, chapter['text'])
        audios.append({'path': mp3, 'duration': length, 'aligned_words': words})
    build_pagechime_bundle(source, audios, args.output_zip, args.engine + ' / ' + ('author sample' if args.voice_sample else args.voice_preset))
    print('Saved', args.output_zip)


if __name__ == '__main__':
    try: main()
    except (ValueError, RuntimeError, OSError, ImportError, subprocess.SubprocessError) as exc:
        print(f'Narration failed: {exc}', file=sys.stderr); sys.exit(1)
