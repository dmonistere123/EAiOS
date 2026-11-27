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
