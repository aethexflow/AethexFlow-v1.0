#!/usr/bin/env python3
"""Import owner-downloaded PDF pages as private, source-attributed text.
No OCR is silently claimed. No network or AI provider is called.
"""
import argparse, hashlib, json, os, re, shutil, subprocess, sys, tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT / 'knowledge' / 'ahlesunnat' / 'catalog.json'
DATA = ROOT / 'data'
DOCS = DATA / 'documents.json'
MAX_PDF_BYTES = 60 * 1024 * 1024
MAX_INDEX_CHARS = 12_000_000


def pdf_pages(pdf):
    try:
        import fitz
        with fitz.open(pdf) as doc:
            if doc.needs_pass:
                raise ValueError('Password-protected PDF not supported')
            for n, page in enumerate(doc, 1):
                yield n, page.get_text(sort=True)
        return
    except ImportError:
        pass
    try:
        from pypdf import PdfReader
        reader = PdfReader(str(pdf))
        if reader.is_encrypted:
            raise ValueError('Password-protected PDF not supported')
        for n, page in enumerate(reader.pages, 1):
            yield n, page.extract_text() or ''
        return
    except ImportError:
        pass
    if shutil.which('pdftotext'):
        raw = subprocess.check_output(['pdftotext', '-layout', str(pdf), '-'], timeout=90)
        for n, page in enumerate(raw.decode('utf-8', 'replace').split('\f'), 1):
            if page.strip():
                yield n, page
        return
    raise RuntimeError('No PDF parser installed. Install Python package: python -m pip install pymupdf (or pypdf).')


def paper_for_filename(filename, catalog):
    # Explicit prefix like 5-b_urdu.pdf or paper-20-hindi.pdf is required.
    match = re.match(r'^(?:paper[_-])?(\d+(?:-[a-d])?)(?:[_\-.]|$)', filename, re.I)
    if not match:
        return None
    return next((p for p in catalog['papers'] if p['id'] == match.group(1).lower()), None)


def import_folder(folder, docs_file=DOCS):
    cat = json.loads(CATALOG_PATH.read_text('utf-8'))
    folder = Path(folder).resolve()
    if not folder.is_dir():
        raise ValueError(f'Missing folder: {folder}')
    old = json.loads(docs_file.read_text('utf-8')) if docs_file.exists() else []
    if not isinstance(old, list):
        raise ValueError('Existing documents.json must contain an array; preserving it unchanged')
    observed = {(x.get('hash'),x.get('page')) for x in old}
    pending=[]; stats={'pdfs_found':0,'papers_imported':0,'pages_imported':0,'scanned_or_empty_pages':0,'duplicates':0,'errors':[]}
    for pdf in sorted(folder.glob('*.pdf')):
        stats['pdfs_found']+=1
        try:
            if pdf.stat().st_size>MAX_PDF_BYTES or pdf.stat().st_size<8 or not pdf.open('rb').read(5)==b'%PDF-':
                raise ValueError('Not a valid PDF header or PDF exceeds 60 MB')
            paper = paper_for_filename(pdf.name,cat)
            if not paper:
                raise ValueError('Filename must start with catalog ID, e.g. 5-b_urdu.pdf or paper-20-hindi.pdf; no invented document attribution')
            digest=hashlib.sha256(pdf.read_bytes()).hexdigest()
            total_before=len(pending)
            for number,text in pdf_pages(pdf):
                if not text.strip():
                    stats['scanned_or_empty_pages']+=1
                    continue
                if (digest,number) in observed:
                    stats['duplicates']+=1
                    continue
                pending.append({'name':pdf.name,'hash':digest,'text':text[:MAX_INDEX_CHARS],
                    'createdAt':datetime.now(timezone.utc).isoformat(),'sourceKind':'ahlesunnat-paper',
                    'paperId':paper['id'],'title':paper['title_ur'],'author':'Engineer Muhammad Ali Mirza',
                    'sourceUrl':paper.get('detail_url',cat['source_url']),'page':number,'contentVerified':'PDF_TEXT_EXTRACTED_NOT_FACT_CHECKED'})
                observed.add((digest,number));stats['pages_imported']+=1
            if len(pending)>total_before:stats['papers_imported']+=1
        except Exception as ex:
            stats['errors'].append({'file':pdf.name,'error':str(ex)[:160]})
    if pending:
        DATA.mkdir(parents=True,exist_ok=True)
        fd,tmp=tempfile.mkstemp(prefix='.documents-',suffix='.tmp',dir=docs_file.parent)
        try:
            if os.name!='nt':os.fchmod(fd,0o600)
            with os.fdopen(fd,'w',encoding='utf-8') as f:
                json.dump(old+pending,f,ensure_ascii=False,indent=2)
            os.replace(tmp,docs_file)
        finally:
            if os.path.exists(tmp):os.remove(tmp)
    return stats

if __name__=='__main__':
    ap=argparse.ArgumentParser(description='Locally index previously downloaded research PDFs; does not upload anything.')
    ap.add_argument('--folder',default=str(ROOT/'knowledge'/'ahlesunnat'/'pdfs'))
    args=ap.parse_args()
    try:
        print(json.dumps(import_folder(args.folder),ensure_ascii=False,indent=2))
    except Exception as e:
        print(f'Import error: {e}',file=sys.stderr)
        sys.exit(1)
