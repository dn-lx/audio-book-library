"""Normalize common book sources to the Pagechime source JSON format."""
import argparse
import json
import posixpath
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
import zipfile
from html.parser import HTMLParser
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree as ET


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Pagechime-ingest", "Accept": "application/vnd.github+json"})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def slug(text):
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-') or 'book'


def clean(text):
    return re.sub(r'[*_`]', '', re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', text)).strip()


def markdown(text, source_type='text', title=None, author=None):
    lines = text.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    heading = ''
    for i, line in enumerate(lines):
        if re.match(r'^#\s+\S', line):
            heading = clean(re.sub(r'^#\s+', '', line))
            del lines[i]
            break
    match = re.match(r'^(.*?)\s+by\s+(.+)$', heading, re.I)
    title = title or (match.group(1) if match else heading) or 'Untitled'
    author = author or (match.group(2) if match else '')
    sections, current_title, current = [], title, []
    for line in lines:
        chapter = re.match(r'^##\s+(.+?)\s*#*\s*$', line)
        if chapter:
            if any(s.strip() for s in current):
                sections.append((current_title, current))
            current_title, current = clean(chapter.group(1)), []
        elif not re.match(r'^\s*\[[^\]]+\]\([^)]*\)\s*$', line):
            current.append(line)
    if any(s.strip() for s in current) or not sections:
        sections.append((current_title, current))
    chapters = []
    for name, body in sections:
        paragraphs = [clean(p.replace('\n', ' ')) for p in re.split(r'\n\s*\n', '\n'.join(body))]
        paragraphs = [p for p in paragraphs if p]
        chapters.append(dict(id=f'chapter-{len(chapters)+1}', title=name, text='\n\n'.join(paragraphs), paragraphs=paragraphs))
    return dict(schemaVersion=1, id=slug(title), title=title, author=author, sourceType=source_type, chapters=chapters)


def github_parts(url):
    parsed = urllib.parse.urlparse(url)
    parts = parsed.path.strip('/').split('/')
    if parsed.hostname not in ('github.com', 'www.github.com') or len(parts) < 2:
        raise ValueError('Expected a GitHub repository URL.')
    owner, repo = parts[:2]
    repo = repo.removesuffix('.git')
    branch, path = None, ''
    if len(parts) > 2:
        if len(parts) < 4 or parts[2] not in ('tree', 'blob'):
            raise ValueError('Expected a GitHub tree or blob URL.')
        branch, path = parts[3], '/'.join(parts[4:])
    return owner, repo, branch, path


def github_contents(url):
    owner, repo, branch, path = github_parts(url)
    api = f'https://api.github.com/repos/{urllib.parse.quote(owner)}/{urllib.parse.quote(repo)}/contents/{urllib.parse.quote(path)}'
    if branch:
        api += '?ref=' + urllib.parse.quote(branch, safe='')
    return json.loads(fetch(api))


def github_text(value):
    path = Path(value)
    if not value.startswith(('http://', 'https://')):
        return path.read_text(encoding='utf-8-sig')
    parsed = urllib.parse.urlparse(value)
    if parsed.hostname not in ('github.com', 'www.github.com'):
        return fetch(value).decode('utf-8-sig')
    data = github_contents(value)
    if isinstance(data, list):
        files = [x for x in data if x.get('type') == 'file' and x['name'].lower().endswith(('.md', '.txt'))]
        files.sort(key=lambda x: (x['name'].lower() not in ('index.md', 'readme.md'), x['name'].lower()))
        if not files:
            raise ValueError('No Markdown or text file found in this GitHub folder.')
        data = files[0]
    if not data.get('download_url'):
        raise ValueError('GitHub file has no download URL.')
    return fetch(data['download_url']).decode('utf-8-sig')


class ReadableHTML(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.parts, self.title, self.ignore, self.in_title = [], [], 0, False
    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style', 'nav', 'footer', 'header', 'aside'):
            self.ignore += 1
        if tag == 'title': self.in_title = True
        if not self.ignore and tag in ('p', 'div', 'section', 'article', 'br', 'h1', 'h2', 'h3', 'li'):
            self.parts.append('\n\n' if tag != 'h2' else '\n\n## ')
    def handle_endtag(self, tag):
        if tag in ('script', 'style', 'nav', 'footer', 'header', 'aside') and self.ignore:
            self.ignore -= 1
        if tag == 'title': self.in_title = False
        if not self.ignore and tag in ('p', 'div', 'section', 'article', 'h1', 'h2', 'h3', 'li'):
            self.parts.append('\n\n')
    def handle_data(self, data):
        if self.in_title: self.title.append(data)
        elif not self.ignore: self.parts.append(data)


def html_text(data):
    parser = ReadableHTML()
    parser.feed(data.decode('utf-8', errors='replace'))
    return ''.join(parser.parts), ''.join(parser.title).strip()


def epub_text(path):
    with zipfile.ZipFile(path) as book:
        container = ET.fromstring(book.read('META-INF/container.xml'))
        rootfile = next(x.attrib['full-path'] for x in container.iter() if x.tag.endswith('rootfile'))
        opf = ET.fromstring(book.read(rootfile))
        manifest = {x.attrib['id']: x.attrib['href'] for x in opf.iter() if x.tag.endswith('item') and 'id' in x.attrib and 'href' in x.attrib}
        spine = [x.attrib['idref'] for x in opf.iter() if x.tag.endswith('itemref') and x.attrib.get('linear') != 'no']
        title = next((x.text for x in opf.iter() if x.tag.endswith('}title') and x.text), '')
        author = next((x.text for x in opf.iter() if x.tag.endswith('}creator') and x.text), '')
        chunks = []
        for item in spine:
            href = urllib.parse.unquote(urllib.parse.urlsplit(manifest[item]).path)
            name = posixpath.normpath(str(PurePosixPath(rootfile).parent / href))
            content, _ = html_text(book.read(name))
            if content.strip(): chunks.append(content)
        if not chunks: raise ValueError('EPUB spine contains no readable chapters.')
        return chunks, title, author


def text_file(path):
    path = Path(path)
    if path.suffix.lower() != '.docx':
        return path.read_text(encoding='utf-8-sig')
    with zipfile.ZipFile(path) as document:
        root = ET.fromstring(document.read('word/document.xml'))
        paragraphs = []
        for paragraph in root.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}p'):
            text = ''.join(node.text or '' for node in paragraph.iter('{http://schemas.openxmlformats.org/wordprocessingml/2006/main}t'))
            if text.strip(): paragraphs.append(text)
        return '\n\n'.join(paragraphs)


def ocr(image):
    try:
        import pytesseract
        from PIL import Image, ImageOps
    except ImportError as exc:
        raise ValueError('OCR requires Pillow and pytesseract: pip install Pillow pytesseract; also install the Tesseract executable.') from exc
    try:
        if isinstance(image, (str, Path)):
            with Image.open(image) as opened:
                return pytesseract.image_to_string(ImageOps.exif_transpose(opened))
        return pytesseract.image_to_string(image)
    except pytesseract.TesseractNotFoundError as exc:
        raise ValueError('Install the Tesseract OCR executable and make it available on PATH.') from exc


def pdf_text(path):
    try:
        import fitz
    except ImportError as exc:
        raise ValueError('PDF ingestion requires PyMuPDF: pip install PyMuPDF') from exc
    with fitz.open(path) as doc:
        pages = []
        for page in doc:
            text = page.get_text()
            if not text.strip():
                try:
                    from PIL import Image
                except ImportError as exc:
                    raise ValueError('Image-only PDF pages require Pillow and pytesseract: pip install Pillow pytesseract; also install Tesseract.') from exc
                pix = page.get_pixmap(matrix=fitz.Matrix(2, 2), alpha=False)
                text = ocr(Image.frombytes('RGB', [pix.width, pix.height], pix.samples))
            pages.append(re.sub(r'^\s*\d+\s*$', '', text, flags=re.M))
        toc = [row for row in doc.get_toc() if row[0] == 1 and 1 <= row[2] <= len(pages)]
        if toc:
            chunks = []
            if toc[0][2] > 1: chunks.append(('Introduction', '\n\n'.join(pages[:toc[0][2]-1])))
            for i, (_, name, page) in enumerate(toc):
                end = toc[i+1][2]-1 if i+1 < len(toc) else len(pages)
                chunks.append((name, '\n\n'.join(pages[page-1:end])))
            return '\n\n'.join('## ' + name + '\n\n' + body for name, body in chunks)
        text = '\n\n'.join(pages)
        return re.sub(r'^(Chapter\s+(?:\d+|[IVXLCDM]+)\b[^\n]*)$', r'## \1', text, flags=re.M | re.I)


def natural(path):
    return [int(x) if x.isdigit() else x.lower() for x in re.split(r'(\d+)', str(path))]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    group = parser.add_mutually_exclusive_group(required=True)
    for name in ('github', 'pdf', 'epub', 'url', 'text', 'list-github'):
        group.add_argument('--' + name)
    group.add_argument('--photos', nargs='+')
    parser.add_argument('--output', default='source.json')
    parser.add_argument('--title')
    parser.add_argument('--author')
    parser.add_argument('--engine', choices=('chatterbox', 'qwen', 'kokoro'))
    parser.add_argument('--voice-preset')
    parser.add_argument('--voice-sample')
    args = parser.parse_args(argv)
    try:
        if args.list_github:
            items = github_contents(args.list_github)
            if not isinstance(items, list): items = [items]
            for item in items:
                if item.get('type') == 'dir' or item.get('name', '').lower().endswith(('.md', '.txt')):
                    print(item['path'] + ('/' if item.get('type') == 'dir' else ''))
            return 0
        title, author = args.title, args.author
        if args.github:
            kind, text = 'github', github_text(args.github)
        elif args.text:
            kind, text = 'text', text_file(args.text)
        elif args.pdf:
            kind, text = 'pdf', pdf_text(args.pdf)
        elif args.photos:
            kind = 'photos'
            images = []
            for value in args.photos:
                p = Path(value)
                images.extend(x for x in p.iterdir() if x.suffix.lower() in ('.jpg', '.jpeg', '.png', '.tif', '.tiff', '.webp', '.bmp')) if p.is_dir() else images.append(p)
            if not images: raise ValueError('No image files found.')
            text = '\n\n'.join(ocr(p) for p in sorted(images, key=natural))
            text = re.sub(r'^(Chapter\s+(?:\d+|[IVXLCDM]+)\b[^\n]*)$', r'## \1', text, flags=re.M | re.I)
        elif args.epub:
            kind = 'epub'
            chunks, book_title, book_author = epub_text(args.epub)
            title, author = title or book_title, author or book_author
            text = '\n\n'.join('## Chapter ' + str(i+1) + '\n\n' + chunk for i, chunk in enumerate(chunks))
        else:
            kind = 'url'
            parsed = urllib.parse.urlparse(args.url)
            if parsed.scheme not in ('http', 'https') or not parsed.netloc: raise ValueError('URL must be HTTP or HTTPS.')
            text, page_title = html_text(fetch(args.url))
            title = title or page_title
        result = markdown(text, kind, title, author)
        if args.voice_preset or args.voice_sample:
            if not args.engine: raise ValueError('--voice-preset and --voice-sample require --engine.')
        if args.engine:
            result['voicePreference'] = {'engine': args.engine}
            if args.voice_preset: result['voicePreference']['presetId'] = args.voice_preset
            if args.voice_sample: result['voicePreference']['sampleFile'] = args.voice_sample
        Path(args.output).write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        return 0
    except (OSError, ValueError, KeyError, zipfile.BadZipFile, ET.ParseError, urllib.error.URLError) as exc:
        print(f'Ingestion failed: {exc}', file=sys.stderr)
        return 1


if __name__ == '__main__':
    sys.exit(main())
