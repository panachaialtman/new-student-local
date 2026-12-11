import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {chromium} from 'playwright';

await fs.mkdir('test-results',{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:{width:1440,height:1000},acceptDownloads:true,serviceWorkers:'block'});
const errors=[],writes=[];
await context.addInitScript(()=>{
  sessionStorage.setItem('buic-student-memory-staff-token-v1','isolated-batch-edit-token');
  const native=URL.createObjectURL.bind(URL);window.__qaDownloads=[];
  URL.createObjectURL=blob=>{window.__qaDownloads.push(blob);return native(blob);};
});
await context.route('https://buic-central-hub.vercel.app/**',route=>{
  const request=route.request(),path=new URL(request.url()).pathname;
  if(!['GET','HEAD','OPTIONS'].includes(request.method()))writes.push(path);
  return route.fulfill(path==='/api/staff/session'?{json:{ok:true,staff:{id:'batch-edit-qa',username:'batch-edit-qa'}}}:{status:503,json:{error:'Isolated local test'}});
});
const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
async function open(){
  if(await page.locator('#menuToggle').isVisible())await page.locator('#menuToggle').click();
  await page.locator('[data-view="batch_edit"]').click();await page.locator('#batchEditView.active').waitFor();
}
const fileBytes=Array.from(await fs.readFile('test-results/batch-edit-original.docx'));
async function dropFiles(target,name='Dropped.docx',type='drop'){
  return target.evaluate((node,{bytes,name,type})=>{
    const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array(bytes)],name,{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
    const event=new DragEvent(type,{dataTransfer:transfer,bubbles:true,cancelable:true});node.dispatchEvent(event);return event.defaultPrevented;
  },{bytes:fileBytes,name,type});
}
try {
  await page.goto('http://127.0.0.1:8124/');await page.waitForFunction(()=>window.BUICWorkspaceAuth?.isAuthenticated());await page.locator('#emptyState').waitFor();
  await page.evaluate(()=>VisaDB.setState('workspace_v02',{cases:[],drafts:[],batches:[],settings:{signatory:'somyot'}}));
  const originalState=await page.evaluate(()=>VisaDB.getState('workspace_v02'));
  await open();
  assert.equal(await page.locator('#addStudentBtn').isVisible(),false);assert.equal(await page.locator('#draftsBtn').isVisible(),false);
  assert.equal(await page.locator('#batchEditDownload').isDisabled(),true);
  assert.equal(await page.locator('#batchEditPrepare, #batchEditReview').count(),0);
  await page.locator('#batchEditInput').setInputFiles(['test-results/batch-edit-original.docx','test-results/batch-edit-second.docx']);
  await page.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===2&&!document.getElementById('batchEditDownload').disabled);
  assert.equal(await page.locator('[data-shared-toggle="issueDate"]').isChecked(),false);
  assert.equal(await page.locator('[data-shared-toggle="signatory"]').isChecked(),false);
  await page.locator('[data-shared-toggle="issueDate"]').check();await page.locator('#batchEditShared_issueDate').fill('2027-01-02');
  await page.locator('[data-shared-toggle="signatory"]').check();await page.locator('#batchEditShared_signatory').selectOption('duangthida');
  await page.locator('[data-file-card="1"] details summary').click();
  const passport=page.locator('[data-edit-toggle][data-file="1"][data-field="passportNo"]');await passport.check();
  await page.locator('[data-edit-value][data-file="1"][data-field="passportNo"]').fill('NEW-PASSPORT');
  await page.locator('[data-edit-toggle][data-file="1"][data-field="issueDate"]').uncheck();
  await page.locator('[data-file-card="1"] details summary').click();
  await page.locator('[data-move="2"][data-direction="-1"]').click();
  assert.equal(await page.locator('[data-file-card]').first().getAttribute('data-file-card'),'2');
  const dl=page.waitForEvent('download');await page.locator('#batchEditDownload').click();assert.equal((await dl).suggestedFilename(),'Batch_Edited_2_Letters_'+await page.evaluate(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()))+'.docx');
  await page.waitForFunction(()=>document.getElementById('batchEditRoot').getAttribute('aria-busy')==='false');
  assert.equal(await page.locator('#batchEditError').innerText(),'');
  const verified=await page.evaluate(async()=>{
    const blob=window.__qaDownloads.at(-1),doc=await BUICBatchEditEngine.read(await blob.arrayBuffer(),'Downloaded.docx');
    const values=doc.letters.map(letter=>Object.fromEntries(Object.entries(letter.fields).map(([k,v])=>[k,v.value])));
    const parts=await ZipLite.readZip(await blob.arrayBuffer());
    return {values,hasImage:[...parts.keys()].some(p=>p.endsWith('word/media/qa.png'))};
  });
  assert.match(verified.values[0].fullName,/SAMPLE TWO/);assert.match(verified.values[1].fullName,/SAMPLE ONE/);
  assert.equal(verified.values[0].issueDate,'2  มกราคม  2570');assert.equal(verified.values[1].issueDate,'11  ธันวาคม  2569');
  assert.equal(verified.values[1].passportNo,'NEW-PASSPORT');
  for(const item of verified.values){assert.match(item.signatory,/ดวงธิดา/);assert.equal(item.passportExpiry,'8  กันยายน  2573');assert.equal(item.currentStayUntil,'31  มกราคม  2570');}
  assert(verified.hasImage);
  assert.deepEqual(await page.evaluate(()=>VisaDB.getState('workspace_v02')),originalState);assert.deepEqual(writes,[]);
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/batch-edit-direct-download-desktop.png',fullPage:true});
  await page.locator('#batchEditShared_issueDate').fill('2027-02-03');
  assert.equal(await page.locator('#batchEditDownload').isEnabled(),true);
  const updated=page.waitForEvent('download');await page.locator('#batchEditDownload').click();await updated;
  const latestDate=await page.evaluate(async()=>{
    const doc=await BUICBatchEditEngine.read(await window.__qaDownloads.at(-1).arrayBuffer(),'Updated.docx');return doc.letters[0].fields.issueDate.value;
  });
  assert.equal(latestDate,'3  กุมภาพันธ์  2570','direct download uses the latest edits without a cached review');
  await page.locator('[data-file-card="1"] summary').click();
  await page.locator('[data-edit-value][data-file="1"][data-field="passportNo"]').fill('');
  const downloadsBefore=await page.evaluate(()=>window.__qaDownloads.length);
  await page.locator('#batchEditDownload').click();
  await page.locator('#batchEditError').filter({hasText:'Passport number'}).waitFor();
  assert.equal(await page.evaluate(()=>window.__qaDownloads.length),downloadsBefore,'invalid selected fields cannot produce a partial download');
  assert.equal(await page.locator('#batchEditDownload').isEnabled(),true);
  await page.locator('[data-edit-value][data-file="1"][data-field="passportNo"]').fill('NEW-PASSPORT');
  await page.locator('[data-file-card="1"] summary').click();
  await page.locator('#batchEditInput').setInputFiles({name:'old-file.doc',mimeType:'application/msword',buffer:Buffer.from('Old Word file')});
  await page.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===3);
  assert.match(await page.locator('.be-file-invalid').innerText(),/Save As/);
  assert.equal(await page.locator('.be-file-invalid [data-include]').isDisabled(),true);
  assert.match(await page.locator('#batchEditCount').innerText(),/2 files · 2 letters/);
  await page.locator('[data-remove="3"]').click();
  // File drops work on the sidebar and header, outside the former drop zone.
  assert.equal(await dropFiles(page.locator('[data-view="batch_edit"]'),'Dropped.docx','dragover'),true);
  assert.equal(await page.locator('.be-page-drop').isVisible(),true);
  await page.evaluate(()=>document.dispatchEvent(new Event('dragend',{bubbles:true})));
  assert.equal(await page.locator('.be-page-drop').isVisible(),false);
  assert.equal(await dropFiles(page.locator('#pageTitle')),true);
  await page.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===3&&!document.getElementById('batchEditDownload').disabled);
  await page.locator('[data-include="4"]').uncheck();assert.match(await page.locator('#batchEditCount').innerText(),/2 files/);
  const textDrag=await page.locator('#pageTitle').evaluate(node=>{
    const transfer=new DataTransfer();transfer.setData('text/plain','Ordinary text');
    const event=new DragEvent('dragover',{dataTransfer:transfer,bubbles:true,cancelable:true});node.dispatchEvent(event);return event.defaultPrevented;
  });assert.equal(textDrag,false,'ordinary text dragging is unaffected');
  await page.locator('[data-case-category="normal"]').click();
  assert.equal(await dropFiles(page.locator('#pageTitle'),'Inactive.docx'),false);
  await open();assert.equal(await page.locator('[data-file-card]').count(),3,'other case pages do not import files into Batch edit');
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.getElementById('sidebar').getBoundingClientRect().right<=0);
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/batch-edit-files-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.locator('[data-file-card="1"] summary').click();
  assert.equal(await passport.isChecked(),true);
  await page.locator('[data-file-card="1"] summary').click();
  const mobileDownload=page.waitForEvent('download');await page.locator('#batchEditDownload').click();await mobileDownload;
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/batch-edit-direct-download-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.locator('#batchEditClear').click();assert.equal(await page.locator('[data-file-card]').count(),0);
  assert.equal(await page.locator('#batchEditDownload').isDisabled(),true);
  await open();assert.equal(await page.locator('#batchEditView.active').count(),1);
  // Drops arriving during an import are queued rather than lost.
  await page.evaluate(()=>{
    const real=BUICBatchEditEngine.read;let once=true;
    BUICBatchEditEngine.read=async(...args)=>{if(once){once=false;await new Promise(resolve=>window.__releaseBatchRead=resolve);}return real(...args);};
  });
  await dropFiles(page.locator('#pageTitle'),'First queued.docx');
  await page.waitForFunction(()=>typeof window.__releaseBatchRead==='function');
  await dropFiles(page.locator('#batchEditCount'),'Second queued.docx');
  await page.evaluate(()=>window.__releaseBatchRead());
  await page.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===2&&!document.getElementById('batchEditDownload').disabled);
  await page.locator('#batchEditClear').click();

  // The real site wraps Current Letter in an iframe. Its outer header also
  // accepts drops, while hidden letter panes leave other tools' drops alone.
  await context.route('http://127.0.0.1:8124/batch-edit-host-qa.html',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html><body style="margin:0"><header id="outerHeader" style="padding:16px"><button id="otherTool">Other tool</button><button id="showLetters">Current Letter</button></header><section id="letterPane" class="workspace-pane active"><iframe name="currentLetters" id="letterFrame" src="/" style="width:100%;height:900px;border:0"></iframe></section><div id="otherPane" hidden>Another workspace</div><script>window.__otherDrops=0;document.addEventListener('drop',event=>{if(!event.defaultPrevented)window.__otherDrops++});otherTool.onclick=()=>{letterPane.hidden=true;letterPane.classList.remove('active');otherPane.hidden=false};showLetters.onclick=()=>{letterPane.hidden=false;letterPane.classList.add('active');otherPane.hidden=true};</script></body></html>`}));
  const host=await context.newPage();await host.goto('http://127.0.0.1:8124/batch-edit-host-qa.html');
  const embedded=host.frame({name:'currentLetters'});assert(embedded);await embedded.locator('#emptyState').waitFor();
  await embedded.locator('[data-view="batch_edit"]').click();
  assert.equal(await dropFiles(host.locator('#outerHeader'),'Outer header.docx','dragover'),true);
  assert.equal(await host.locator('.be-page-drop').isVisible(),true);
  assert.equal(await dropFiles(host.locator('#outerHeader'),'Outer header.docx'),true);
  await embedded.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===1&&!document.getElementById('batchEditDownload').disabled);
  assert.equal(await host.locator('.be-page-drop').isVisible(),false);
  assert.equal(await host.evaluate(()=>window.__otherDrops),0,'a batch drop is not processed by other tools');
  await host.locator('#otherTool').click();
  assert.equal(await dropFiles(host.locator('#outerHeader'),'Other tool.docx'),false);
  assert.equal(await host.evaluate(()=>window.__otherDrops),1);
  await host.locator('#showLetters').click();assert.equal(await embedded.locator('[data-file-card]').count(),1);
  const embeddedDownload=host.waitForEvent('download');await embedded.locator('#batchEditDownload').click();assert((await embeddedDownload).suggestedFilename().includes('_1_Letters_'));
  await host.screenshot({path:'test-results/batch-edit-embedded-page.png',fullPage:true});
  await embedded.goto('http://127.0.0.1:8124/');await embedded.locator('#emptyState').waitFor();
  assert.equal(await host.locator('.be-page-drop').count(),0,'reloading the iframe removes its old parent listeners and overlay');
  await embedded.locator('[data-view="batch_edit"]').click();assert.equal(await host.locator('.be-page-drop').count(),1);
  await dropFiles(host.locator('#outerHeader'),'After reload.docx');
  await embedded.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===1&&!document.getElementById('batchEditDownload').disabled);
  await host.close();
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log('Batch edit browser checks passed: whole-page and outer-header drops, queued imports, direct download, latest edits, validation, topic isolation, iframe cleanup and mobile.');
} finally {await context.close();await browser.close();}
