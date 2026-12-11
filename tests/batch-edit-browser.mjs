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
try {
  await page.goto('http://127.0.0.1:8124/');await page.waitForFunction(()=>window.BUICWorkspaceAuth?.isAuthenticated());await page.locator('#emptyState').waitFor();
  await page.evaluate(()=>VisaDB.setState('workspace_v02',{cases:[],drafts:[],batches:[],settings:{signatory:'somyot'}}));
  const originalState=await page.evaluate(()=>VisaDB.getState('workspace_v02'));
  await open();
  assert.equal(await page.locator('#addStudentBtn').isVisible(),false);assert.equal(await page.locator('#draftsBtn').isVisible(),false);
  assert.equal(await page.locator('#batchEditDownload').isDisabled(),true);
  await page.locator('#batchEditInput').setInputFiles(['test-results/batch-edit-original.docx','test-results/batch-edit-second.docx']);
  await page.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===2&&!document.getElementById('batchEditPrepare').disabled);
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
  await page.locator('#batchEditPrepare').click();await page.locator('#batchEditReview').waitFor();
  assert.equal(await page.locator('#batchEditError').innerText(),'');
  assert.match(await page.locator('#batchEditReviewSummary').innerText(),/3 field changes in 2 letters/);
  assert.match(await page.locator('#batchEditReviewBody').innerText(),/NEW-PASSPORT/);
  const dl=page.waitForEvent('download');await page.locator('#batchEditDownload').click();assert.equal((await dl).suggestedFilename(),'Batch_Edited_2_Letters_'+await page.evaluate(()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Bangkok',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()))+'.docx');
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
  await page.screenshot({path:'test-results/batch-edit-review-desktop.png',fullPage:true});
  await page.locator('#batchEditShared_issueDate').fill('2027-02-03');
  assert.equal(await page.locator('#batchEditReview').isVisible(),false);assert.equal(await page.locator('#batchEditDownload').isDisabled(),true);
  await page.locator('#batchEditInput').setInputFiles({name:'old-file.doc',mimeType:'application/msword',buffer:Buffer.from('Old Word file')});
  await page.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===3);
  assert.match(await page.locator('.be-file-invalid').innerText(),/Save As/);
  assert.equal(await page.locator('.be-file-invalid [data-include]').isDisabled(),true);
  assert.match(await page.locator('#batchEditCount').innerText(),/2 files · 2 letters/);
  await page.locator('[data-remove="3"]').click();
  // Verify a dropped .docx and a second import round preserve the prior choices.
  const bytes=Array.from(await fs.readFile('test-results/batch-edit-original.docx'));
  await page.locator('#batchEditDrop').evaluate((drop,bytes)=>{
    const transfer=new DataTransfer();transfer.items.add(new File([new Uint8Array(bytes)],'Dropped.docx',{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));
    drop.dispatchEvent(new DragEvent('drop',{dataTransfer:transfer,bubbles:true,cancelable:true}));
  },bytes);
  await page.waitForFunction(()=>document.querySelectorAll('[data-file-card]').length===3&&!document.getElementById('batchEditPrepare').disabled);
  await page.locator('[data-include="4"]').uncheck();assert.match(await page.locator('#batchEditCount').innerText(),/2 files/);
  await page.setViewportSize({width:390,height:844});
  await page.waitForFunction(()=>document.getElementById('sidebar').getBoundingClientRect().right<=0);
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/batch-edit-files-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.locator('[data-file-card="1"] summary').click();
  assert.equal(await passport.isChecked(),true);
  await page.locator('[data-file-card="1"] summary').click();
  await page.locator('#batchEditPrepare').click();await page.locator('#batchEditReview').waitFor();
  await page.evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await page.screenshot({path:'test-results/batch-edit-review-mobile.png',fullPage:true});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
  await page.locator('#batchEditClear').click();assert.equal(await page.locator('[data-file-card]').count(),0);
  assert.equal(await page.locator('#batchEditDownload').isDisabled(),true);
  await open();assert.equal(await page.locator('#batchEditView.active').count(),1);
  assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
  console.log('Batch edit browser checks passed: import/drop, opt-in fields, overrides, ordering, review, valid DOCX download, unchanged state and mobile layout.');
} finally {await context.close();await browser.close();}
