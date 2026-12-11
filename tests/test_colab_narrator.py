import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from scripts.colab_narrator import chunk_text_for_tts, map_aligned_tokens_to_segments, build_audio_book_bundle


class NarratorTests(unittest.TestCase):
    def test_chunks(self):
        text = 'First sentence. Second sentence!\n\nAnother paragraph has words.'
        chunks = chunk_text_for_tts(text, 24)
        self.assertTrue(all(len(c) <= 24 for c in chunks))
        self.assertEqual(' '.join(chunks), 'First sentence. Second sentence! Another paragraph has words.')

    def test_offsets(self):
        text = '😀 From my grandfather I learned good morals.\n\nFrom my mother, piety.'
        words = ['From', 'my', 'grandfather', 'I', 'learned', 'good', 'morals', 'From', 'my', 'mother', 'piety']
        aligned = [{'word': word, 'start': i * .5, 'end': i * .5 + .4} for i, word in enumerate(words)]
        segments = map_aligned_tokens_to_segments(text, aligned, 6)
        self.assertEqual(len(segments), 2)
        found = []
        for segment in segments:
            raw = segment['text'].encode('utf-16-le')
            previous = segment['start']
            for cue in segment['words']:
                self.assertLessEqual(previous, cue['start'])
                self.assertLess(cue['start'], cue['end'])
                self.assertTrue(0 <= cue['from'] < cue['to'] <= len(raw)//2)
                found.append(raw[cue['from']*2:cue['to']*2].decode('utf-16-le'))
                previous = cue['end']
        self.assertEqual(found, words)

    def test_bundle(self):
        source = {'id': 'meditations', 'title': 'Meditations', 'author': 'Marcus Aurelius', 'chapters': [{'title': 'One', 'text': 'Good morning.'}]}
        with tempfile.TemporaryDirectory() as folder:
            audio = Path(folder) / 'track.mp3'
            audio.write_bytes(b'fake mp3 for packaging')
            output = Path(folder) / 'book.zip'
            book = build_audio_book_bundle(source, [{'path': audio, 'duration': 1, 'aligned_words': [{'word': 'Good', 'start': 0, 'end': .4}, {'word': 'morning', 'start': .4, 'end': .9}]}], output, 'Test')
            with zipfile.ZipFile(output) as archive:
                self.assertEqual(set(archive.namelist()), {'book.json', 'audio/01.mp3'})
                self.assertEqual(json.loads(archive.read('book.json')), book)
                self.assertEqual(book['timing'], 'word')
                self.assertEqual(book['pdf'], '')

if __name__ == '__main__': unittest.main()
