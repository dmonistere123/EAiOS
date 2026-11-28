// @vitest-environment node
import {expect,it} from 'vitest';import {extractProjectDocument} from '../../server/projectExtraction';
it('extracts text and refuses unsupported or empty documents',async()=>{expect(await extractProjectDocument('minutes.txt',Buffer.from('Board meeting notes'))).toBe('Board meeting notes');await expect(extractProjectDocument('photo.png',Buffer.from('not a document'))).rejects.toThrow();await expect(extractProjectDocument('empty.txt',Buffer.alloc(0))).rejects.toThrow();});
it('extracts Word paragraphs and workbook cells rather than indexing binary bytes',async()=>{
 const {spawnSync}=await import('node:child_process');
 const py=`import io,zipfile,sys,base64,json\ndef make(parts):\n b=io.BytesIO()\n with zipfile.ZipFile(b,'w') as z:\n  for n,v in parts.items():z.writestr(n,v)\n return base64.b64encode(b.getvalue()).decode()\nprint(json.dumps([make({'word/document.xml':'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Board approved budget</w:t></w:r></w:p></w:body></w:document>'}),make({'xl/sharedStrings.xml':'<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Revenue</t></si></sst>','xl/worksheets/sheet1.xml':'<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1"><f>SUM(B2:B3)</f><v>250000</v></c></row></sheetData></worksheet>'})]))`;
 const result=spawnSync('python3',['-c',py],{encoding:'utf8'});expect(result.status).toBe(0);const [doc,xlsx]=JSON.parse(result.stdout) as string[];
 expect(await extractProjectDocument('minutes.docx',Buffer.from(doc,'base64'))).toContain('Board approved budget');
 expect(await extractProjectDocument('financials.xlsx',Buffer.from(xlsx,'base64'))).toContain('A1: Revenue | B1: formula: SUM(B2:B3); cached value: 250000');
});
it('extracts a real PDF and worksheet names with saved formulas',async()=>{
 const pdf='%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F1 4 0 R>>>>/Contents 5 0 R>>endobj\n4 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\n5 0 obj<</Length 66>>stream\nBT /F1 12 Tf 72 720 Td (Board approved the annual budget) Tj ET\nendstream\nendobj\ntrailer<</Root 1 0 R>>\n%%EOF';
 expect(await extractProjectDocument('board-minutes.pdf',Buffer.from(pdf))).toContain('Board approved the annual budget');
 const {spawnSync}=await import('node:child_process');
 const result=spawnSync('python3',['-c',`import io,zipfile,base64\nb=io.BytesIO()\nwith zipfile.ZipFile(b,'w') as z:\n z.writestr('xl/workbook.xml','<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="2026 Budget" r:id="rId1"/></sheets></workbook>')\n z.writestr('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>')\n z.writestr('xl/worksheets/sheet1.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row><c r="B2"><f>SUM(B3:B4)</f><v>250000</v></c><c r="C2"><f>SUM(C3:C4)</f></c></row></sheetData></worksheet>')\nprint(base64.b64encode(b.getvalue()).decode())`],{encoding:'utf8'});
 const text=await extractProjectDocument('financials.xlsx',Buffer.from(result.stdout.trim(),'base64'));
 expect(text).toContain('Worksheet: 2026 Budget');expect(text).toContain('cached value: 250000');expect(text).toContain('cached value: [not available]');
});

it('indexes larger expanded workbook XML without changing cached cell values',async()=>{
 const {spawnSync}=await import('node:child_process');
 const result=spawnSync('python3',['-c',`import io,zipfile,base64
b=io.BytesIO()
with zipfile.ZipFile(b,'w',compression=zipfile.ZIP_DEFLATED) as z:
 z.writestr('xl/worksheets/sheet1.xml','<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'+(' '*20_000_000)+'<sheetData><row><c r="A1" t="inlineStr"><is><t>Large workbook revenue</t></is></c><c r="B1"><v>125000</v></c></row></sheetData></worksheet>')
print(base64.b64encode(b.getvalue()).decode())`],{encoding:'utf8'});
 expect(result.status).toBe(0);
 expect(await extractProjectDocument('large-financials.xlsx',Buffer.from(result.stdout.trim(),'base64'))).toContain('A1: Large workbook revenue | B1: 125000');
 await expect(extractProjectDocument('too-big.txt',Buffer.alloc(20_000_001))).rejects.toThrow();
});
