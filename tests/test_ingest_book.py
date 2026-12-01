import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REFERENCE = Path(r'C:\Users\donal\.gemini\antigravity\scratch\always-improving-ref\meditations-by-marcus-aurelius\index.md')

class IngestTest(unittest.TestCase):
    def test_github_local_meditations(self):
        source = REFERENCE if REFERENCE.is_file() else ROOT / 'tests/fixtures/meditations-ingest.md'
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / 'source.json'
            result = subprocess.run([sys.executable, str(ROOT / 'scripts/ingest_book.py'), '--github', str(source), '--output', str(output), '--engine', 'kokoro'], capture_output=True, text=True)
            self.assertEqual(result.returncode, 0, result.stderr)
            book = json.loads(output.read_text(encoding='utf-8'))
            self.assertEqual((book['schemaVersion'], book['title'], book['author'], book['sourceType']), (1, 'Meditations', 'Marcus Aurelius', 'github'))
            self.assertEqual(len(book['chapters']), 5)
            self.assertEqual(book['voicePreference'], {'engine': 'kokoro'})
            for chapter in book['chapters']:
                self.assertEqual(chapter['text'], '\n\n'.join(chapter['paragraphs']))
                self.assertNotIn('[post]', chapter['text'])
                self.assertTrue(chapter['text'])

    def test_epub_and_docx_without_optional_dependencies(self):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            epub = folder / 'book.epub'
            with zipfile.ZipFile(epub, 'w') as archive:
                archive.writestr('META-INF/container.xml', '<container><rootfiles><rootfile full-path="OEBPS/package.opf"/></rootfiles></container>')
                archive.writestr('OEBPS/package.opf', '<package xmlns:dc="http://purl.org/dc/elements/1.1/"><metadata><dc:title>Example</dc:title><dc:creator>Author</dc:creator></metadata><manifest><item id="one" href="../text/chapter.xhtml"/></manifest><spine><itemref idref="one"/></spine></package>')
                archive.writestr('text/chapter.xhtml', '<html><body><p>First paragraph.</p></body></html>')
            docx = folder / 'book.docx'
            with zipfile.ZipFile(docx, 'w') as archive:
                archive.writestr('word/document.xml', '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Word paragraph.</w:t></w:r></w:p></w:body></w:document>')
            for flag, source, expected in [('--epub', epub, 'First paragraph.'), ('--text', docx, 'Word paragraph.')]:
                output = folder / 'source.json'
                result = subprocess.run([sys.executable, str(ROOT / 'scripts/ingest_book.py'), flag, str(source), '--output', str(output)], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn(expected, json.loads(output.read_text(encoding='utf-8'))['chapters'][0]['text'])

if __name__ == '__main__':
    unittest.main()
