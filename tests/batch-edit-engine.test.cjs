const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const scope={TextEncoder,TextDecoder,Blob,Response,CompressionStream,DecompressionStream,Uint8Array,Uint32Array,DataView,Map,Date,console,atob,
  VisaDB:{getTemplate:async()=>null},fetch:async file=>({ok:true,text:async()=>fs.readFileSync(path.join(root,file),'utf8')})};
scope.window=scope;vm.createContext(scope);
for(const file of ['zip.js','builtin-templates.js','docx-engine.js','batch-edit-engine.js'])vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),scope,{filename:file});
const engine=scope.BUICBatchEditEngine,enc=new TextEncoder(),dec=new TextDecoder();
const student={documentNo:'QA-1001',title:'Miss',fullName:'SAMPLE ONE',nationalityThai:'เมียนมา',studentId:'1690000001',passportNo:'QA-TEST-ONE',passportExpiry:'2030-09-08',currentStayUntil:'2027-01-31',facultyThai:'วิทยาลัยนานาชาติ',programThai:'สาขาวิชาการบริหารธุรกิจ',totalCredits:129,registeredCredits:21,academicCohortYear:69,requestRuleOverride:'six_months',programType:'undergraduate',currentStudent:true};
const xmlOf=files=>dec.decode(files.get('word/document.xml').data);
const text=xml=>[...xml.matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(m=>m[1]).join('');
const structure=xml=>xml.replace(/(<w:t(?:\s[^>]*)?>)[\s\S]*?<\/w:t>/g,(_,open)=>open.replace(/ xml:space="preserve"/g,'')+'</w:t>');
async function sample(extra={},signer='somyot'){
  const blob=await scope.BrowserDocx.generateIndividual({...student,...extra},'2026-12-11',signer);
  return engine.read(await blob.arrayBuffer(),'Example.docx');
}
function unchangedParts(before,after){
  assert.deepEqual([...before.keys()],[...after.keys()]);
  for(const [p,file] of before)if(p!=='word/document.xml')assert.deepEqual(file.data,after.get(p).data,p);
}
test('all normal-case fields are located in both real bachelor and master templates',async()=>{
  for(const type of ['undergraduate','graduate'])for(const signer of ['somyot','duangthida']){
    const doc=await sample({programType:type,studentId:type==='graduate'?'7690000001':student.studentId},signer);
    assert.equal(doc.letters.length,1);
    assert.deepEqual(Object.keys(doc.letters[0].fields).sort(),Array.from(engine.FIELDS,f=>f.key).sort());
    assert.equal(doc.letters[0].fields.passportExpiry.value,'8  กันยายน  2573');
    assert.equal(doc.letters[0].fields.issueDate.value,'11  ธันวาคม  2569');
    assert.match(doc.letters[0].fields.signatory.value,new RegExp(signer==='somyot'?'สมยศ':'ดวงธิดา'));
  }
});
test('only selected issue-date text changes; all spacing, tabs, properties and other package parts survive',async()=>{
  const doc=await sample(), before=doc.xml;
  const out=engine.editedFiles(doc,{'0':{issueDate:'2027-01-02'}}),after=xmlOf(out.files);
  assert.equal(out.review.length,1);
  assert(text(after).includes('2  มกราคม  2570'));
  assert.equal(structure(before),structure(after));
  const a=before.match(/<w:p\b[\s\S]*?<\/w:p>/g),b=after.match(/<w:p\b[\s\S]*?<\/w:p>/g);
  assert.equal(a.length,b.length);
  assert.equal(a.filter((p,i)=>p!==b[i]).length,1);
  const parsed=await engine.read(await scope.ZipLite.writeZip(out.files),'Edited.docx');
  for(const field of ['documentNo','documentYear','fullName','passportNo','passportExpiry','currentStayUntil','extendUntil','signatory'])assert.equal(parsed.letters[0].fields[field].value,doc.letters[0].fields[field].value,field);
  unchangedParts(doc.files,out.files);assert.equal(doc.xml,before);
});
test('signatory replaces only the printed name and position, including split Word runs',async()=>{
  const doc=await sample(),out=engine.editedFiles(doc,{'0':{signatory:'duangthida'}}),after=xmlOf(out.files);
  assert.equal(out.review.length,1);assert(text(after).includes(engine.SIGNATORIES.duangthida.name));
  assert(text(after).includes(engine.SIGNATORIES.duangthida.role));assert(!text(after).includes(engine.SIGNATORIES.somyot.name));
  assert.equal(structure(doc.xml),structure(after));unchangedParts(doc.files,out.files);
  const ps=doc.xml.match(/<w:p\b[\s\S]*?<\/w:p>/g),changed=after.match(/<w:p\b[\s\S]*?<\/w:p>/g);
  assert.equal(ps.filter((p,i)=>p!==changed[i]).length,1);
});
test('independent normal-case fields can be changed without recalculating other fields',async()=>{
  const doc=await sample(),changes={documentNo:'QA-2000',documentYear:'2570',fullName:'MR. EDITED NAME',nationalityThai:'ไทย',studentId:'1690000099',passportNo:'NEW-PASSPORT',passportExpiry:'2031-08-12',currentStayUntil:'2027-02-12',facultyThai:'คณะบริหารธุรกิจ',programThai:'สาขาวิชาการตลาด',totalCredits:'130',graduationYear:'2574',studyYear:'2',registeredCredits:'18',creditHours:'252',extendUntil:'2027-08-12'};
  const out=engine.editedFiles(doc,{'0':changes}),edited=await engine.read(await (await engine.combine([out.files])).arrayBuffer(),'Edited.docx');
  assert.equal(out.review.length,Object.keys(changes).length);
  for(const [key,value] of Object.entries(changes)){
    const actual=edited.letters[0].fields[key].value;
    assert.equal(engine.FIELDS.find(f=>f.key===key).type==='date'?engine.toIso(actual):actual,value,key);
  }
  assert.equal(edited.letters[0].fields.issueDate.value,doc.letters[0].fields.issueDate.value);
  assert.equal(edited.letters[0].fields.signatory.value,doc.letters[0].fields.signatory.value);
  assert.equal(structure(doc.xml),structure(edited.xml));
});
test('unchanged selections retain exact XML; ambiguity, unknown fields and invalid dates stop export',async()=>{
  const doc=await sample();assert.equal(xmlOf(engine.editedFiles(doc,{}).files),doc.xml);
  assert.equal(xmlOf(engine.editedFiles(doc,{'0':{issueDate:'2026-12-11',signatory:'somyot'}}).files),doc.xml);
  assert.throws(()=>engine.editedFiles(doc,{'0':{issueDate:'2027-02-30'}}),/valid date/);
  assert.throws(()=>engine.editedFiles(doc,{'0':{nonexistent:'wrong'}}),/Unknown field/);
  const duplicate=doc.xml.replace('</w:body>','<w:p><w:r><w:t>11  ธันวาคม  2569</w:t></w:r></w:p></w:body>');
  const files=new Map(doc.files);files.set('word/document.xml',{name:'word/document.xml',data:enc.encode(duplicate.replace('เรื่อง','หัวข้อ'))});
  const ambiguous=await engine.read(await scope.ZipLite.writeZip(files),'Ambiguous.docx');
  assert.throws(()=>engine.editedFiles(ambiguous,{'0':{issueDate:'2027-01-02'}}),/unambiguously/);
  await assert.rejects(engine.read(new ArrayBuffer(0),'old.doc'),/Save As/);
});
test('an imported existing multi-letter batch has separate selectable targets for each student',async()=>{
  const blob=await scope.BrowserDocx.generateBatch([student,{...student,fullName:'SAMPLE TWO',documentNo:'QA-1002'}],'2026-12-11','somyot');
  const doc=await engine.read(await blob.arrayBuffer(),'Existing batch.docx');assert.equal(doc.letters.length,2);
  const out=engine.editedFiles(doc,{'1':{passportNo:'ONLY-SECOND',issueDate:'2027-01-02'}}),after=xmlOf(out.files);
  const parsed=await engine.read(await scope.ZipLite.writeZip(out.files),'Result.docx');
  assert.equal(parsed.letters[0].fields.issueDate.value,doc.letters[0].fields.issueDate.value);
  assert.equal(parsed.letters[0].fields.passportNo.value,doc.letters[0].fields.passportNo.value);
  assert.equal(parsed.letters[1].fields.passportNo.value,'ONLY-SECOND');assert.equal(out.review.length,2);
  assert.equal(structure(doc.xml),structure(after));
});
test('combined output keeps ordered bodies, page settings, images, hyperlinks, headers and style conflicts',async()=>{
  const a=await sample(),b=await sample({fullName:'SAMPLE TWO',documentNo:'QA-1002',programType:'graduate',studentId:'7690000002'},'duangthida');
  a.files.set('word/styles.xml',{name:'word/styles.xml',data:enc.encode(dec.decode(a.files.get('word/styles.xml').data).replace('</w:styles>','<w:style w:type="paragraph" w:styleId="QAStyle"><w:name w:val="QAStyle"/><w:basedOn w:val="Normal"/><w:rPr><w:color w:val="222222"/></w:rPr></w:style></w:styles>'))});
  const files=new Map(b.files), set=(p,t)=>files.set(p,{name:p,data:enc.encode(t)});
  const image=Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aFioAAAAASUVORK5CYII=','base64'));
  files.set('word/media/qa.png',{name:'word/media/qa.png',data:image});
  set('word/header1.xml','<?xml version="1.0"?><w:hdr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:p><w:r><w:t>ONLY SECOND HEADER</w:t></w:r></w:p></w:hdr>');
  set('word/_rels/document.xml.rels',dec.decode(files.get('word/_rels/document.xml.rels').data).replace('</Relationships>',
    '<Relationship Id="rImage" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/qa.png"/>'+
    '<Relationship Id="rHeader" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/header" Target="header1.xml"/>'+
    '<Relationship Id="rLink" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://www.bu.ac.th/" TargetMode="External"/></Relationships>'));
  set('[Content_Types].xml',dec.decode(files.get('[Content_Types].xml').data).replace('</Types>',
    '<Default Extension="png" ContentType="image/png"/><Override PartName="/word/header1.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"/></Types>'));
  set('word/styles.xml',dec.decode(files.get('word/styles.xml').data).replace('</w:styles>','<w:style w:type="paragraph" w:styleId="QAStyle"><w:name w:val="QAStyle"/><w:basedOn w:val="Normal"/></w:style></w:styles>'));
  let bx=xmlOf(files).replace(/(<w:sectPr\b[^>]*>)/,'$1<w:headerReference w:type="default" r:id="rHeader"/>').replace('w:left="1440"','w:left="1200"');
  const extra='<w:p><w:pPr><w:pStyle w:val="QAStyle"/></w:pPr><w:bookmarkStart w:id="0" w:name="QAAnchor"/><w:hyperlink r:id="rLink"><w:r><w:t>University link</w:t></w:r></w:hyperlink><w:bookmarkEnd w:id="0"/><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><wp:extent cx="91440" cy="91440"/><wp:docPr id="1" name="QA image"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="1" name="QA image"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rImage"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="91440" cy="91440"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
  bx=bx.replace(/(<w:sectPr\b[^>]*>[\s\S]*?<\/w:sectPr>\s*<\/w:body>)/,extra+'$1');set('word/document.xml',bx);
  const updated=await engine.read(await scope.ZipLite.writeZip(files),'Second.docx');
  const aOut=engine.editedFiles(a,{'0':{issueDate:'2027-01-02'}}),bOut=engine.editedFiles(updated,{'0':{signatory:'somyot'}});
  const combined=await engine.combine([aOut.files,bOut.files,aOut.files]);
  const result=await scope.ZipLite.readZip(await combined.arrayBuffer()),xml=xmlOf(result);
  const fields=engine.read(await combined.arrayBuffer(),'Combined.docx');assert.equal((await fields).letters.length,3);
  const all=text(xml);assert(all.indexOf('SAMPLE ONE')<all.indexOf('SAMPLE TWO'));assert(all.lastIndexOf('SAMPLE ONE')>all.indexOf('SAMPLE TWO'));
  assert.equal((xml.match(/<w:sectPr\b/g)||[]).length,3);
  assert.equal((xml.match(/w:type="nextPage"|w:val="nextPage"/g)||[]).length,2);
  assert(xml.includes('w:left="1200"'));assert(xml.includes('BE1_QAStyle'));
  const styles=dec.decode(result.get('word/styles.xml').data);assert(styles.includes('w:styleId="QAStyle"'));assert(styles.includes('w:styleId="BE1_QAStyle"'));
  assert(xml.includes('r:embed="BE1_rImage"'));assert(xml.includes('r:id="BE1_rLink"'));assert(xml.includes('BE1_QAAnchor'));
  assert.deepEqual(result.get('batch_edit_1/word/media/qa.png').data,image);
  assert(dec.decode(result.get('batch_edit_1/word/header1.xml').data).includes('ONLY SECOND HEADER'));
  const out=path.join(root,'test-results');fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(path.join(out,'batch-edit-combined.docx'),Buffer.from(await combined.arrayBuffer()));
  fs.writeFileSync(path.join(out,'batch-edit-original.docx'),Buffer.from(await scope.ZipLite.writeZip(a.files)));
  fs.writeFileSync(path.join(out,'batch-edit-date-only.docx'),Buffer.from(await (await engine.combine([aOut.files])).arrayBuffer()));
  fs.writeFileSync(path.join(out,'batch-edit-second.docx'),Buffer.from(await scope.ZipLite.writeZip(updated.files)));
});
test('incompatible defaults are blocked instead of silently changing layout',async()=>{
  const a=await sample(),b=await sample(),files=new Map(b.files);
  const styles=dec.decode(files.get('word/styles.xml').data).replace('<w:docDefaults>','<w:docDefaults><w:pPrDefault><w:pPr><w:spacing w:after="500"/></w:pPr></w:pPrDefault>');
  files.set('word/styles.xml',{name:'word/styles.xml',data:enc.encode(styles)});
  await assert.rejects(engine.combine([a.files,files]),/different default/);
});
test('reviewer boxes survive and an already combined Word file can be edited and combined again',async()=>{
  const blob=await scope.BrowserDocx.generateIndividual(student,'2026-12-11','somyot',{reviewBox:true,columnNames:['QA checker','QA reviewer','QA staff']});
  const doc=await engine.read(await blob.arrayBuffer(),'With reviewer box.docx');
  assert.equal(doc.letters.length,1);
  const out=engine.editedFiles(doc,{'0':{issueDate:'2027-01-02'}});
  assert.equal(structure(xmlOf(out.files)),structure(doc.xml));
  const first=await engine.combine([out.files,out.files]);
  const parsed=await engine.read(await first.arrayBuffer(),'Already combined.docx');assert.equal(parsed.letters.length,2);
  const edited=engine.editedFiles(parsed,{'1':{signatory:'duangthida'}});
  const again=await engine.combine([edited.files,out.files]);
  const result=await engine.read(await again.arrayBuffer(),'Recombined.docx');assert.equal(result.letters.length,3);
  const types=dec.decode(result.files.get('[Content_Types].xml').data),overrides=[...types.matchAll(/PartName="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(overrides).size,overrides.length,'Content type overrides stay unique after another merge');
  const shapeIds=[...result.xml.matchAll(/<v:shape\b[^>]*\bid="([^"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(shapeIds).size,3);assert.equal((text(result.xml).match(/QA checker/g)||[]).length,3);
  assert.equal((result.xml.match(/<w:sectPr\b/g)||[]).length,3);
  assert.match(result.letters[1].fields.signatory.value,/ดวงธิดา/);assert.match(result.letters[0].fields.signatory.value,/สมยศ/);
});
