"""Extract bounded text from a private project upload. Receives JSON over stdin."""
import base64, io, json, os, subprocess, sys, tempfile, zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

MAX_BYTES = 20_000_000
MAX_XML = 100_000_000
MAX_TEXT = 20_000_000

def extract(name, data):
    ext = Path(name).suffix.lower()
    if ext in ('.txt', '.md', '.csv', '.json'):
        return data.decode('utf-8-sig', errors='strict')
    if ext == '.pdf':
        with tempfile.TemporaryDirectory(prefix='2ep-project-') as directory:
            path = Path(directory) / 'source.pdf'
            path.write_bytes(data)
            result = subprocess.run(['pdftotext', '-layout', str(path), '-'], capture_output=True, timeout=90, check=True)
            if len(result.stdout) > MAX_TEXT * 4: raise ValueError('Extracted text too large')
            return result.stdout.decode('utf-8', errors='replace')
    if ext not in ('.docx', '.xlsx'): raise ValueError('Unsupported document type')
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 5000 or sum(x.file_size for x in entries) > MAX_XML: raise ValueError('Document is too large to index')
        def xml(path):
            info = archive.getinfo(path)
            if info.file_size > MAX_XML: raise ValueError('Document is too large to index')
            raw = archive.read(info)
            if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper(): raise ValueError('Unsupported XML')
            return ET.fromstring(raw)
        ns = {'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main','s':'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        if ext == '.docx':
            doc = xml('word/document.xml')
            return '\n'.join(''.join(t.text or '' for t in p.findall('.//w:t',ns)) for p in doc.findall('.//w:p',ns))
        names = set(archive.namelist())
        shared = []
        if 'xl/sharedStrings.xml' in names:
            shared = [''.join(t.text or '' for t in item.findall('.//s:t',ns)) for item in xml('xl/sharedStrings.xml').findall('s:si',ns)]
        sheet_names={}
        if 'xl/workbook.xml' in names and 'xl/_rels/workbook.xml.rels' in names:
            relationship_ns='{http://schemas.openxmlformats.org/officeDocument/2006/relationships}'
            rel_root=xml('xl/_rels/workbook.xml.rels')
            targets={r.get('Id'):r.get('Target','') for r in rel_root}
            for sheet_node in xml('xl/workbook.xml').findall('.//s:sheet',ns):
                target=targets.get(sheet_node.get(relationship_ns+'id'),'').lstrip('/')
                if target and not target.startswith('xl/'): target='xl/'+target
                sheet_names[target]=sheet_node.get('name','')
        lines=[]
        for sheet in sorted(n for n in names if n.startswith('xl/worksheets/sheet') and n.endswith('.xml')):
            lines.append('Worksheet: '+(sheet_names.get(sheet) or sheet.rsplit('/',1)[-1]))
            for row in xml(sheet).findall('.//s:row',ns):
                cells=[]
                for cell in row.findall('s:c',ns):
                    v=cell.find('s:v',ns); inline=cell.find('s:is',ns)
                    value=(v.text or '') if v is not None else ''.join(t.text or '' for t in inline.findall('.//s:t',ns)) if inline is not None else ''
                    if cell.get('t')=='s' and value.isdigit():
                        index=int(value); value=shared[index] if index<len(shared) else ''
                    formula=cell.find('s:f',ns)
                    if formula is not None:
                        value='formula: '+(formula.text or '')+'; cached value: '+(value if value else '[not available]')
                    if value: cells.append((cell.get('r') or '')+': '+value)
                if cells: lines.append(' | '.join(cells))
        return '\n'.join(lines)

def main():
    body=json.load(sys.stdin); name=body['name']; data=base64.b64decode(body['content'],validate=True)
    if len(data)>MAX_BYTES: raise ValueError('File too large')
    text=extract(name,data).strip()
    if not text or len(text)>MAX_TEXT: raise ValueError('No indexable text or extracted text too large')
    print(json.dumps({'text':text}))

if __name__=='__main__':
    try: main()
    except Exception as exc:
        print(json.dumps({'error':str(exc)[:200]}),file=sys.stderr);sys.exit(1)
